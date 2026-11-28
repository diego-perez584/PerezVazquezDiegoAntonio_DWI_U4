import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Task } from '../tasks/task.entity';
import { Project } from '../projects/project.entity';
import { StatsService } from './stats.service';
import { StatsController } from './stats.controller';
import { TeamsModule } from '../teams/teams.module';

@Module({
  imports: [TypeOrmModule.forFeature([Task, Project]), TeamsModule],
  controllers: [StatsController],
  providers: [StatsService],
})
export class StatsModule {}
