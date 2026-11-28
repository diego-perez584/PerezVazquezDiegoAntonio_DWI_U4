import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Project } from './project.entity';
import { CreateProjectDto } from './dto/create-project.dto';
import { UpdateProjectDto } from './dto/update-project.dto';
import { TeamsService } from '../teams/teams.service';
import { TeamRole } from '../teams/team-role.enum';

@Injectable()
export class ProjectsService {
  constructor(
    @InjectRepository(Project)
    private readonly projectsRepository: Repository<Project>,
    private readonly teamsService: TeamsService,
  ) {}

  async findAllForTeam(userId: string, teamId: string): Promise<Project[]> {
    await this.teamsService.assertMember(userId, teamId);
    return this.projectsRepository.find({ where: { team: { id: teamId } } });
  }

  async create(
    userId: string,
    teamId: string,
    dto: CreateProjectDto,
  ): Promise<Project> {
    await this.teamsService.assertMember(userId, teamId);
    return this.projectsRepository.save(
      this.projectsRepository.create({
        name: dto.name,
        description: dto.description,
        team: { id: teamId },
      }),
    );
  }

  async update(
    userId: string,
    projectId: string,
    dto: UpdateProjectDto,
  ): Promise<Project> {
    const project = await this.findByIdWithRoleCheck(userId, projectId, [
      TeamRole.OWNER,
      TeamRole.ADMIN,
    ]);
    Object.assign(project, dto);
    return this.projectsRepository.save(project);
  }

  async remove(userId: string, projectId: string): Promise<void> {
    const project = await this.findByIdWithRoleCheck(userId, projectId, [
      TeamRole.OWNER,
      TeamRole.ADMIN,
    ]);
    await this.projectsRepository.remove(project);
  }

  async findForMember(userId: string, projectId: string): Promise<Project> {
    const project = await this.findByIdOrFail(projectId);
    await this.teamsService.assertMember(userId, project.team.id);
    return project;
  }

  private async findByIdWithRoleCheck(
    userId: string,
    projectId: string,
    allowedRoles: TeamRole[],
  ): Promise<Project> {
    const project = await this.findByIdOrFail(projectId);
    await this.teamsService.assertRole(userId, project.team.id, allowedRoles);
    return project;
  }

  private async findByIdOrFail(projectId: string): Promise<Project> {
    const project = await this.projectsRepository.findOne({
      where: { id: projectId },
      relations: { team: true },
    });
    if (!project) {
      throw new NotFoundException('Proyecto no encontrado');
    }
    return project;
  }
}
