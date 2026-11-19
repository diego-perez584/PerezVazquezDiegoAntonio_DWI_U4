import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { TeamsService } from './teams.service';
import { CreateTeamDto } from './dto/create-team.dto';
import { AddMemberDto } from './dto/add-member.dto';
import { CurrentUser } from '../auth/current-user.decorator';
import type { AuthenticatedUser } from '../auth/current-user.decorator';
import { Roles } from './roles.decorator';
import { RolesGuard } from './roles.guard';
import { TeamRole } from './team-role.enum';

@ApiBearerAuth()
@ApiTags('teams')
@Controller('teams')
export class TeamsController {
  constructor(private readonly teamsService: TeamsService) {}

  @Post()
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateTeamDto,
  ) {
    return this.teamsService.create(user.id, dto.name);
  }

  @Get()
  findMine(@CurrentUser() user: AuthenticatedUser) {
    return this.teamsService.findAllForUser(user.id);
  }

  @Roles(TeamRole.OWNER, TeamRole.ADMIN)
  @UseGuards(RolesGuard)
  @Post(':id/members')
  addMember(@Param('id') teamId: string, @Body() dto: AddMemberDto) {
    return this.teamsService.addMember(teamId, dto.email, dto.role);
  }
}
