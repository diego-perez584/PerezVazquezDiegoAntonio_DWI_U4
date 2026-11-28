import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { TasksService } from './tasks.service';
import { Task } from './task.entity';
import { TaskStatus } from './task-status.enum';
import { ProjectsService } from '../projects/projects.service';
import { TeamsService } from '../teams/teams.service';
import { TeamRole } from '../teams/team-role.enum';
import { UsersService } from '../users/users.service';
import { HolidaysService } from '../holidays/holidays.service';
import { DiscordService } from '../notifications/discord.service';
import { Project } from '../projects/project.entity';
import { TeamMember } from '../teams/team-member.entity';
import { User } from '../users/user.entity';

const project = {
  id: 'project-1',
  name: 'Demo',
  team: { id: 'team-1' },
} as Project;

function buildTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 'task-1',
    title: 'Diseñar API',
    status: TaskStatus.PENDING,
    dueDate: null,
    holidayName: null,
    project,
    assignee: null,
    ...overrides,
  } as Task;
}

describe('TasksService', () => {
  let service: TasksService;
  let tasksRepository: Record<
    'create' | 'save' | 'findOne' | 'remove',
    jest.Mock
  >;
  let teamsService: jest.Mocked<
    Pick<TeamsService, 'assertMember' | 'assertRole' | 'findMembership'>
  >;
  let usersService: jest.Mocked<Pick<UsersService, 'findById'>>;
  let holidaysService: jest.Mocked<Pick<HolidaysService, 'findHoliday'>>;
  let discordService: jest.Mocked<Pick<DiscordService, 'notify'>>;

  beforeEach(() => {
    tasksRepository = {
      create: jest.fn((data: Partial<Task>) => data),
      save: jest.fn(async (task: Partial<Task>) =>
        Object.assign({ id: 'task-1' }, task),
      ),
      findOne: jest.fn(),
      remove: jest.fn(),
    };
    teamsService = {
      assertMember: jest.fn().mockResolvedValue({} as TeamMember),
      assertRole: jest.fn().mockResolvedValue({} as TeamMember),
      findMembership: jest.fn(),
    };
    usersService = { findById: jest.fn() };
    holidaysService = { findHoliday: jest.fn().mockResolvedValue(null) };
    discordService = { notify: jest.fn().mockResolvedValue(undefined) };

    service = new TasksService(
      tasksRepository as unknown as Repository<Task>,
      {
        findForMember: jest.fn().mockResolvedValue(project),
      } as unknown as ProjectsService,
      teamsService as unknown as TeamsService,
      usersService as unknown as UsersService,
      holidaysService as unknown as HolidaysService,
      discordService as unknown as DiscordService,
    );
  });

  describe('create', () => {
    it('marca la tarea si la fecha límite cae en festivo', async () => {
      holidaysService.findHoliday.mockResolvedValue('Navidad');

      const task = await service.create('user-1', 'project-1', {
        title: 'Cierre de año',
        dueDate: '2026-12-25',
      });

      expect(task.holidayName).toBe('Navidad');
      expect(task.status).toBe(TaskStatus.PENDING);
    });

    it('rechaza asignar a alguien que no es del equipo', async () => {
      teamsService.findMembership.mockResolvedValue(null);

      await expect(
        service.create('user-1', 'project-1', {
          title: 'Tarea',
          assigneeId: 'stranger',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('avisa a Discord cuando la tarea nace asignada', async () => {
      teamsService.findMembership.mockResolvedValue({} as TeamMember);
      usersService.findById.mockResolvedValue({
        id: 'user-2',
        name: 'Ana',
      } as User);

      await service.create('user-1', 'project-1', {
        title: 'Tarea',
        assigneeId: 'user-2',
      });

      expect(discordService.notify).toHaveBeenCalledWith(
        expect.stringContaining('Ana'),
      );
    });
  });

  describe('update', () => {
    it('avisa a Discord solo cuando la tarea pasa a terminada', async () => {
      tasksRepository.findOne.mockResolvedValue(
        buildTask({ status: TaskStatus.IN_PROGRESS }),
      );

      await service.update('user-1', 'task-1', { status: TaskStatus.DONE });

      expect(discordService.notify).toHaveBeenCalledTimes(1);
      expect(discordService.notify).toHaveBeenCalledWith(
        expect.stringContaining('terminada'),
      );
    });

    it('no avisa al mover entre columnas que no son "terminada"', async () => {
      tasksRepository.findOne.mockResolvedValue(buildTask());

      await service.update('user-1', 'task-1', {
        status: TaskStatus.IN_PROGRESS,
      });

      expect(discordService.notify).not.toHaveBeenCalled();
    });

    it('permite quitar la fecha límite y borra el festivo', async () => {
      tasksRepository.findOne.mockResolvedValue(
        buildTask({ dueDate: '2026-12-25', holidayName: 'Navidad' }),
      );

      const task = await service.update('user-1', 'task-1', { dueDate: null });

      expect(task.dueDate).toBeNull();
      expect(task.holidayName).toBeNull();
    });

    it('bloquea a quien no pertenece al equipo', async () => {
      tasksRepository.findOne.mockResolvedValue(buildTask());
      teamsService.assertMember.mockRejectedValue(
        new ForbiddenException('No perteneces a este equipo'),
      );

      await expect(
        service.update('outsider', 'task-1', { title: 'Hackeado' }),
      ).rejects.toThrow(ForbiddenException);
      expect(tasksRepository.save).not.toHaveBeenCalled();
    });
  });

  describe('remove', () => {
    it('exige rol owner o admin', async () => {
      tasksRepository.findOne.mockResolvedValue(buildTask());

      await service.remove('user-1', 'task-1');

      expect(teamsService.assertRole).toHaveBeenCalledWith('user-1', 'team-1', [
        TeamRole.OWNER,
        TeamRole.ADMIN,
      ]);
      expect(tasksRepository.remove).toHaveBeenCalled();
    });
  });
});
