import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsDateString, IsEnum, IsOptional } from 'class-validator';
import { TaskStatus } from '../task-status.enum';

export class QueryTasksDto {
  @ApiPropertyOptional({ enum: TaskStatus, description: 'Columna del Kanban' })
  @IsOptional()
  @IsEnum(TaskStatus)
  status?: TaskStatus;

  @ApiPropertyOptional({
    example: '2026-12-01',
    description: 'Calendario: fecha límite desde',
  })
  @IsOptional()
  @IsDateString({ strict: true })
  from?: string;

  @ApiPropertyOptional({
    example: '2026-12-31',
    description: 'Calendario: fecha límite hasta',
  })
  @IsOptional()
  @IsDateString({ strict: true })
  to?: string;
}
