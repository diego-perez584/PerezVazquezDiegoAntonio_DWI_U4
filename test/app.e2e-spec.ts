import { Test, TestingModule } from '@nestjs/testing';
import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { AppModule } from './../src/app.module';
import { setupApp } from './../src/setup-app';
import { HolidaysService } from './../src/holidays/holidays.service';
import { DiscordService } from './../src/notifications/discord.service';

describe('TaskFlow (e2e)', () => {
  let app: NestExpressApplication;
  const suffix = Date.now();
  const owner = {
    name: 'Diego',
    email: `owner-${suffix}@taskflow.test`,
    password: 'password123',
  };
  const member = {
    name: 'Ana',
    email: `member-${suffix}@taskflow.test`,
    password: 'password123',
  };
  let ownerToken: string;
  let memberToken: string;
  let teamId: string;
  let projectId: string;
  let taskId: string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(HolidaysService)
      .useValue({
        findHoliday: async (date: string) =>
          date === '2026-12-25' ? 'Navidad' : null,
        findByYear: async () => [],
      })
      .overrideProvider(DiscordService)
      .useValue({ notify: jest.fn() })
      .compile();

    app = moduleFixture.createNestApplication<NestExpressApplication>();
    setupApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  const api = () => request(app.getHttpServer());
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

  it('GET /api/health responde con la instancia y la BD arriba', async () => {
    const res = await api().get('/api/health').expect(200);

    expect(res.body).toMatchObject({ status: 'ok', database: 'up' });
    expect(res.headers['x-instance']).toBeDefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  it('rechaza rutas protegidas sin token (401)', async () => {
    await api().get('/api/teams').expect(401);
  });

  it('registra usuarios e inicia sesión', async () => {
    await api().post('/api/auth/register').send(owner).expect(201);
    const memberRes = await api()
      .post('/api/auth/register')
      .send(member)
      .expect(201);
    memberToken = memberRes.body.accessToken;

    const login = await api()
      .post('/api/auth/login')
      .send({ email: owner.email, password: owner.password })
      .expect(201);
    ownerToken = login.body.accessToken;

    const me = await api()
      .get('/api/auth/me')
      .set(auth(ownerToken))
      .expect(200);
    expect(me.body.email).toBe(owner.email);
  });

  it('crea equipo, agrega miembro y crea proyecto', async () => {
    const team = await api()
      .post('/api/teams')
      .set(auth(ownerToken))
      .send({ name: 'Equipo DWI' })
      .expect(201);
    teamId = team.body.id;

    await api()
      .post(`/api/teams/${teamId}/members`)
      .set(auth(ownerToken))
      .send({ email: member.email, role: 'member' })
      .expect(201);

    const project = await api()
      .post(`/api/teams/${teamId}/projects`)
      .set(auth(ownerToken))
      .send({ name: 'Publicar TaskFlow' })
      .expect(201);
    projectId = project.body.id;
  });

  it('crea una tarea asignada y avisa si la fecha es festivo', async () => {
    const me = await api().get('/api/auth/me').set(auth(memberToken));
    const task = await api()
      .post(`/api/projects/${projectId}/tasks`)
      .set(auth(ownerToken))
      .send({
        title: 'Configurar nginx',
        dueDate: '2026-12-25',
        assigneeId: me.body.id,
      })
      .expect(201);

    taskId = task.body.id;
    expect(task.body.status).toBe('pending');
    expect(task.body.holidayName).toBe('Navidad');
  });

  it('mueve la tarea en el Kanban y la encuentra en el calendario', async () => {
    await api()
      .patch(`/api/tasks/${taskId}`)
      .set(auth(memberToken))
      .send({ status: 'in_progress' })
      .expect(200);

    const column = await api()
      .get(`/api/projects/${projectId}/tasks?status=in_progress`)
      .set(auth(ownerToken))
      .expect(200);
    expect(column.body).toHaveLength(1);

    const calendar = await api()
      .get(`/api/projects/${projectId}/tasks?from=2026-12-01&to=2026-12-31`)
      .set(auth(ownerToken))
      .expect(200);
    expect(calendar.body[0].id).toBe(taskId);
  });

  it('comenta la tarea', async () => {
    const comment = await api()
      .post(`/api/tasks/${taskId}/comments`)
      .set(auth(memberToken))
      .send({ body: 'Ya quedó el upstream' })
      .expect(201);
    expect(comment.body.author.name).toBe('Ana');
    expect(comment.body.author.passwordHash).toBeUndefined();

    const list = await api()
      .get(`/api/tasks/${taskId}/comments`)
      .set(auth(ownerToken))
      .expect(200);
    expect(list.body).toHaveLength(1);
  });

  it('solo owner/admin pueden borrar tareas (403)', async () => {
    await api()
      .delete(`/api/tasks/${taskId}`)
      .set(auth(memberToken))
      .expect(403);
  });

  it('muestra estadísticas del equipo', async () => {
    const stats = await api()
      .get(`/api/teams/${teamId}/stats`)
      .set(auth(ownerToken))
      .expect(200);
    expect(stats.body).toMatchObject({
      projects: 1,
      totalTasks: 1,
      byStatus: { pending: 0, in_progress: 1, done: 0 },
    });
  });

  it('exporta las tareas a calendario .ics', async () => {
    const res = await api()
      .get(`/api/projects/${projectId}/tasks/export.ics`)
      .set(auth(ownerToken))
      .expect(200);
    expect(res.headers['content-type']).toContain('text/calendar');
    expect(res.text).toContain('DTSTART;VALUE=DATE:20261225');
  });

  it('limita los intentos de login (429)', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) {
      const res = await api()
        .post('/api/auth/login')
        .send({ email: owner.email, password: 'incorrecta123' });
      statuses.push(res.status);
    }
    expect(statuses[0]).toBe(401);
    expect(statuses).toContain(429);
  });
});
