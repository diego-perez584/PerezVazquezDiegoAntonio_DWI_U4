import { Repository } from 'typeorm';
import { StatsService } from './stats.service';
import { Task } from '../tasks/task.entity';
import { TaskStatus } from '../tasks/task-status.enum';
import { Project } from '../projects/project.entity';
import { TeamsService } from '../teams/teams.service';

describe('StatsService', () => {
  it('cuenta tareas por estado, vencidas y próximas a vencer', async () => {
    const tasks = [
      { status: TaskStatus.DONE, dueDate: '2026-11-01' },
      { status: TaskStatus.PENDING, dueDate: '2026-11-20' },
      { status: TaskStatus.IN_PROGRESS, dueDate: '2026-11-30' },
      { status: TaskStatus.PENDING, dueDate: '2026-12-20' },
      { status: TaskStatus.PENDING, dueDate: null },
    ] as Task[];
    const assertMember = jest.fn().mockResolvedValue({});
    const service = new StatsService(
      {
        find: jest.fn().mockResolvedValue(tasks),
      } as unknown as Repository<Task>,
      {
        count: jest.fn().mockResolvedValue(2),
      } as unknown as Repository<Project>,
      { assertMember } as unknown as TeamsService,
    );

    const stats = await service.getTeamStats(
      'user-1',
      'team-1',
      new Date(2026, 10, 27, 12),
    );

    expect(assertMember).toHaveBeenCalledWith('user-1', 'team-1');
    expect(stats).toEqual({
      projects: 2,
      totalTasks: 5,
      byStatus: { pending: 3, in_progress: 1, done: 1 },
      completionRate: 20,
      overdue: 1,
      dueNext7Days: 1,
    });
  });
});
