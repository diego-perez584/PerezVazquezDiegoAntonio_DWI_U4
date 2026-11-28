import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Comment } from './comment.entity';
import { TasksService } from '../tasks/tasks.service';

@Injectable()
export class CommentsService {
  constructor(
    @InjectRepository(Comment)
    private readonly commentsRepository: Repository<Comment>,
    private readonly tasksService: TasksService,
  ) {}

  async findAllForTask(userId: string, taskId: string): Promise<Comment[]> {
    await this.tasksService.findForMember(userId, taskId);
    return this.commentsRepository.find({
      where: { task: { id: taskId } },
      relations: { author: true },
      order: { createdAt: 'ASC' },
    });
  }

  async create(userId: string, taskId: string, body: string): Promise<Comment> {
    await this.tasksService.findForMember(userId, taskId);
    const comment = await this.commentsRepository.save(
      this.commentsRepository.create({
        body,
        task: { id: taskId },
        author: { id: userId },
      }),
    );
    return this.commentsRepository.findOneOrFail({
      where: { id: comment.id },
      relations: { author: true },
    });
  }
}
