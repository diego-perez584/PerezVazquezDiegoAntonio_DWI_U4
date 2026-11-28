import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  Between,
  FindOptionsWhere,
  IsNull,
  LessThanOrEqual,
  MoreThanOrEqual,
  Not,
  Repository,
} from 'typeorm';
import { Task } from './task.entity';
import { TaskStatus } from './task-status.enum';
import { CreateTaskDto } from './dto/create-task.dto';
import { UpdateTaskDto } from './dto/update-task.dto';
import { QueryTasksDto } from './dto/query-tasks.dto';
import { buildIcsCalendar } from './ics.util';
import { ProjectsService } from '../projects/projects.service';
import { TeamsService } from '../teams/teams.service';
import { TeamRole } from '../teams/team-role.enum';
import { UsersService } from '../users/users.service';
import { User } from '../users/user.entity';
import { HolidaysService } from '../holidays/holidays.service';
import { DiscordService } from '../notifications/discord.service';

@Injectable()
export class TasksService {
  constructor(
    @InjectRepository(Task)
    private readonly tasksRepository: Repository<Task>,
    private readonly projectsService: ProjectsService,
    private readonly teamsService: TeamsService,
    private readonly usersService: UsersService,
    private readonly holidaysService: HolidaysService,
    private readonly discordService: DiscordService,
  ) {}

  async findAllForProject(
    userId: string,
    projectId: string,
    query: QueryTasksDto,
  ): Promise<Task[]> {
    await this.projectsService.findForMember(userId, projectId);

    const where: FindOptionsWhere<Task> = { project: { id: projectId } };
    if (query.status) {
      where.status = query.status;
    }
    if (query.from && query.to) {
      where.dueDate = Between(query.from, query.to);
    } else if (query.from) {
      where.dueDate = MoreThanOrEqual(query.from);
    } else if (query.to) {
      where.dueDate = LessThanOrEqual(query.to);
    }

    return this.tasksRepository.find({
      where,
      relations: { assignee: true },
      order: { dueDate: 'ASC', createdAt: 'ASC' },
    });
  }

  async create(
    userId: string,
    projectId: string,
    dto: CreateTaskDto,
  ): Promise<Task> {
    const project = await this.projectsService.findForMember(userId, projectId);
    const assignee = dto.assigneeId
      ? await this.resolveAssignee(dto.assigneeId, project.team.id)
      : null;

    const task = await this.tasksRepository.save(
      this.tasksRepository.create({
        title: dto.title,
        description: dto.description ?? null,
        status: dto.status ?? TaskStatus.PENDING,
        dueDate: dto.dueDate ?? null,
        holidayName: dto.dueDate
          ? await this.holidaysService.findHoliday(dto.dueDate)
          : null,
        project: { id: project.id },
        assignee,
      }),
    );

    if (assignee) {
      void this.discordService.notify(
        `📌 Nueva tarea para ${assignee.name}: "${task.title}" (${project.name})`,
      );
    }
    return task;
  }

  async findOne(userId: string, taskId: string): Promise<Task> {
    return this.findForMember(userId, taskId);
  }

  async update(
    userId: string,
    taskId: string,
    dto: UpdateTaskDto,
  ): Promise<Task> {
    const task = await this.findForMember(userId, taskId);
    const previousStatus = task.status;
    const previousAssigneeId = task.assignee?.id ?? null;

    // Campo por campo: el DTO trae assigneeId y la entidad la relación assignee
    if (dto.title !== undefined) task.title = dto.title;
    if (dto.description !== undefined) task.description = dto.description;
    if (dto.status !== undefined) task.status = dto.status;
    if (dto.dueDate !== undefined) {
      task.dueDate = dto.dueDate;
      task.holidayName = dto.dueDate
        ? await this.holidaysService.findHoliday(dto.dueDate)
        : null;
    }
    if (dto.assigneeId !== undefined) {
      task.assignee = dto.assigneeId
        ? await this.resolveAssignee(dto.assigneeId, task.project.team.id)
        : null;
    }

    const saved = await this.tasksRepository.save(task);

    if (saved.assignee && saved.assignee.id !== previousAssigneeId) {
      void this.discordService.notify(
        `📌 Tarea asignada a ${saved.assignee.name}: "${saved.title}" (${task.project.name})`,
      );
    }
    if (
      saved.status === TaskStatus.DONE &&
      previousStatus !== TaskStatus.DONE
    ) {
      void this.discordService.notify(
        `✅ Tarea terminada: "${saved.title}" (${task.project.name})`,
      );
    }
    return saved;
  }

  async remove(userId: string, taskId: string): Promise<void> {
    const task = await this.findByIdOrFail(taskId);
    await this.teamsService.assertRole(userId, task.project.team.id, [
      TeamRole.OWNER,
      TeamRole.ADMIN,
    ]);
    await this.tasksRepository.remove(task);
  }

  async exportProjectCalendar(
    userId: string,
    projectId: string,
  ): Promise<string> {
    const project = await this.projectsService.findForMember(userId, projectId);
    const tasks = await this.tasksRepository.find({
      where: { project: { id: projectId }, dueDate: Not(IsNull()) },
      order: { dueDate: 'ASC' },
    });
    return buildIcsCalendar(
      `TaskFlow - ${project.name}`,
      tasks.map((task) => ({
        uid: task.id,
        title: task.title,
        description: task.description,
        date: task.dueDate as string,
      })),
    );
  }

  async findForMember(userId: string, taskId: string): Promise<Task> {
    const task = await this.findByIdOrFail(taskId);
    await this.teamsService.assertMember(userId, task.project.team.id);
    return task;
  }

  private async findByIdOrFail(taskId: string): Promise<Task> {
    const task = await this.tasksRepository.findOne({
      where: { id: taskId },
      relations: { project: { team: true }, assignee: true },
    });
    if (!task) {
      throw new NotFoundException('Tarea no encontrada');
    }
    return task;
  }

  private async resolveAssignee(
    assigneeId: string,
    teamId: string,
  ): Promise<User> {
    const membership = await this.teamsService.findMembership(
      assigneeId,
      teamId,
    );
    const user = membership
      ? await this.usersService.findById(assigneeId)
      : null;
    if (!user) {
      throw new BadRequestException(
        'El usuario asignado no es miembro de este equipo',
      );
    }
    return user;
  }
}
