import { Controller, Get, Param, ParseUUIDPipe } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { StatsService } from './stats.service';
import { CurrentUser } from '../auth/current-user.decorator';
import type { AuthenticatedUser } from '../auth/current-user.decorator';

@ApiBearerAuth()
@ApiTags('stats')
@Controller('teams/:teamId/stats')
export class StatsController {
  constructor(private readonly statsService: StatsService) {}

  @Get()
  getTeamStats(
    @CurrentUser() user: AuthenticatedUser,
    @Param('teamId', ParseUUIDPipe) teamId: string,
  ) {
    return this.statsService.getTeamStats(user.id, teamId);
  }
}
