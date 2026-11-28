import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Task } from '../tasks/task.entity';
import { TaskStatus } from '../tasks/task-status.enum';
import { Project } from '../projects/project.entity';
import { TeamsService } from '../teams/teams.service';

export interface TeamStats {
  projects: number;
  totalTasks: number;
  byStatus: Record<TaskStatus, number>;
  completionRate: number;
  overdue: number;
  dueNext7Days: number;
}

// 'en-CA' da YYYY-MM-DD en la zona horaria del proceso (TZ)
function localIsoDate(date: Date): string {
  return date.toLocaleDateString('en-CA');
}

@Injectable()
export class StatsService {
  constructor(
    @InjectRepository(Task)
    private readonly tasksRepository: Repository<Task>,
    @InjectRepository(Project)
    private readonly projectsRepository: Repository<Project>,
    private readonly teamsService: TeamsService,
  ) {}

  async getTeamStats(
    userId: string,
    teamId: string,
    now: Date = new Date(),
  ): Promise<TeamStats> {
    await this.teamsService.assertMember(userId, teamId);

    const [projects, tasks] = await Promise.all([
      this.projectsRepository.count({ where: { team: { id: teamId } } }),
      this.tasksRepository.find({
        where: { project: { team: { id: teamId } } },
      }),
    ]);

    const today = localIsoDate(now);
    const inAWeek = localIsoDate(
      new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000),
    );

    const byStatus: Record<TaskStatus, number> = {
      [TaskStatus.PENDING]: 0,
      [TaskStatus.IN_PROGRESS]: 0,
      [TaskStatus.DONE]: 0,
    };
    let overdue = 0;
    let dueNext7Days = 0;

    for (const task of tasks) {
      byStatus[task.status]++;
      if (!task.dueDate || task.status === TaskStatus.DONE) {
        continue;
      }
      if (task.dueDate < today) {
        overdue++;
      } else if (task.dueDate <= inAWeek) {
        dueNext7Days++;
      }
    }

    return {
      projects,
      totalTasks: tasks.length,
      byStatus,
      completionRate: tasks.length
        ? Math.round((byStatus[TaskStatus.DONE] / tasks.length) * 100)
        : 0,
      overdue,
      dueNext7Days,
    };
  }
}
