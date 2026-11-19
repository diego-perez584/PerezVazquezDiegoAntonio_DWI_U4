import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Team } from './team.entity';
import { TeamMember } from './team-member.entity';
import { TeamRole } from './team-role.enum';
import { UsersService } from '../users/users.service';

@Injectable()
export class TeamsService {
  constructor(
    @InjectRepository(Team)
    private readonly teamsRepository: Repository<Team>,
    @InjectRepository(TeamMember)
    private readonly membersRepository: Repository<TeamMember>,
    private readonly usersService: UsersService,
  ) {}

  async create(userId: string, name: string): Promise<Team> {
    const team = await this.teamsRepository.save(
      this.teamsRepository.create({ name }),
    );
    await this.membersRepository.save(
      this.membersRepository.create({
        team,
        user: { id: userId },
        role: TeamRole.OWNER,
      }),
    );
    return team;
  }

  async findAllForUser(userId: string): Promise<Team[]> {
    const memberships = await this.membersRepository.find({
      where: { user: { id: userId } },
      relations: { team: true },
    });
    return memberships.map((membership) => membership.team);
  }

  async findMembership(
    userId: string,
    teamId: string,
  ): Promise<TeamMember | null> {
    return this.membersRepository.findOne({
      where: { team: { id: teamId }, user: { id: userId } },
    });
  }

  async assertMember(userId: string, teamId: string): Promise<TeamMember> {
    const membership = await this.findMembership(userId, teamId);
    if (!membership) {
      throw new ForbiddenException('No perteneces a este equipo');
    }
    return membership;
  }

  async assertRole(
    userId: string,
    teamId: string,
    allowedRoles: TeamRole[],
  ): Promise<TeamMember> {
    const membership = await this.assertMember(userId, teamId);
    if (!allowedRoles.includes(membership.role)) {
      throw new ForbiddenException(
        'No tienes permiso para realizar esta acción',
      );
    }
    return membership;
  }

  async addMember(
    teamId: string,
    email: string,
    role: TeamRole,
  ): Promise<TeamMember> {
    const team = await this.teamsRepository.findOne({
      where: { id: teamId },
    });
    if (!team) {
      throw new NotFoundException('Equipo no encontrado');
    }

    const user = await this.usersService.findPublicByEmail(email);
    if (!user) {
      throw new NotFoundException('Usuario no encontrado');
    }

    const existing = await this.findMembership(user.id, teamId);
    if (existing) {
      throw new ConflictException('El usuario ya es miembro del equipo');
    }

    return this.membersRepository.save(
      this.membersRepository.create({ team, user, role }),
    );
  }
}
