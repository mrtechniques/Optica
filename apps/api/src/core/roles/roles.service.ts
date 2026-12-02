import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { FullTenantContext } from '../../common/decorators/security.decorators';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { PermissionsService } from '../permissions/permissions.service';
import { CreateRoleDto, DuplicateRoleDto, UpdateRoleDto } from './dto/role.dto';

@Injectable()
export class RolesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly permissionsService: PermissionsService,
    private readonly auditService: AuditService,
  ) {}

  async listRoles(context: FullTenantContext) {
    const roles = await this.prisma.role.findMany({
      where: {
        organizationId: context.organizationId,
        deletedAt: null,
      },
      orderBy: [{ isSystem: 'desc' }, { createdAt: 'asc' }],
      include: {
        createdBy: {
          select: { id: true, firstName: true, lastName: true },
        },
        permissions: {
          select: { permissionKey: true },
        },
        _count: {
          select: { userRoles: true },
        },
      },
    });

    return roles.map((role) => ({
      id: role.id,
      organizationId: role.organizationId,
      code: role.code,
      name: role.name,
      description: role.description,
      scope: role.scope,
      isSystem: role.isSystem,
      isActive: role.isActive,
      createdBy: role.createdBy,
      createdAt: role.createdAt,
      updatedAt: role.updatedAt,
      permissions: role.permissions.map((p) => p.permissionKey),
      permissionCount: role.permissions.length,
      assignedCount: role._count.userRoles,
    }));
  }

  async getRoleDetails(context: FullTenantContext, roleId: string) {
    const role = await this.prisma.role.findFirst({
      where: {
        id: roleId,
        organizationId: context.organizationId,
        deletedAt: null,
      },
      include: {
        createdBy: {
          select: { id: true, firstName: true, lastName: true, email: true },
        },
        permissions: {
          orderBy: { permissionKey: 'asc' },
          select: { permissionKey: true },
        },
        userRoles: {
          include: {
            user: {
              select: {
                id: true,
                email: true,
                firstName: true,
                lastName: true,
                status: true,
              },
            },
            branch: {
              select: { id: true, code: true, name: true },
            },
          },
        },
      },
    });

    if (!role) {
      throw new NotFoundException('Role not found in active organization');
    }

    return {
      id: role.id,
      organizationId: role.organizationId,
      code: role.code,
      name: role.name,
      description: role.description,
      scope: role.scope,
      isSystem: role.isSystem,
      isActive: role.isActive,
      createdBy: role.createdBy,
      createdAt: role.createdAt,
      updatedAt: role.updatedAt,
      permissions: role.permissions.map((p) => p.permissionKey),
      assignments: role.userRoles.map((ur) => ({
        userRoleId: ur.id,
        userId: ur.user.id,
        email: ur.user.email,
        firstName: ur.user.firstName,
        lastName: ur.user.lastName,
        userStatus: ur.user.status,
        branch: ur.branch,
        assignedAt: ur.createdAt,
      })),
    };
  }

  async createRole(context: FullTenantContext, dto: CreateRoleDto) {
    const code = dto.code.trim().toUpperCase();
    const scope = dto.scope ?? 'BRANCH';

    if (
      scope === 'ORGANIZATION' &&
      !context.isOwner &&
      !context.isSuperAdmin &&
      context.scopeMode !== 'all_branches'
    ) {
      throw new ForbiddenException(
        'Only organization owners or org-wide administrators can create organization-scoped roles',
      );
    }

    const permissionKeys = this.permissionsService.validatePermissionKeys(
      dto.permissionKeys,
    );
    this.permissionsService.assertWithinDelegationScope(
      context,
      permissionKeys,
    );

    const existing = await this.prisma.role.findUnique({
      where: {
        organizationId_code: {
          organizationId: context.organizationId,
          code,
        },
      },
      select: { id: true },
    });

    if (existing) {
      throw new ConflictException(
        `Role code "${code}" already exists in this organization`,
      );
    }

    const role = await this.prisma.role.create({
      data: {
        organizationId: context.organizationId,
        code,
        name: dto.name.trim(),
        description: dto.description?.trim() || null,
        scope,
        isSystem: false,
        isActive: true,
        createdById: context.userId,
        permissions: {
          create: permissionKeys.map((permissionKey) => ({ permissionKey })),
        },
      },
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: context.activeBranchId,
      actorUserId: context.userId,
      action: 'ROLE_CREATED',
      entityType: 'Role',
      entityId: role.id,
      metadata: {
        code: role.code,
        scope: role.scope,
        permissionCount: permissionKeys.length,
      },
    });

    return this.getRoleDetails(context, role.id);
  }

  async updateRole(
    context: FullTenantContext,
    roleId: string,
    dto: UpdateRoleDto,
  ) {
    const existing = await this.findRoleInOrgOrThrow(
      context.organizationId,
      roleId,
    );

    this.assertCanModifyRole(context, existing);

    if (existing.isSystem && dto.scope && dto.scope !== existing.scope) {
      throw new BadRequestException('Cannot change scope of a system role');
    }

    const existingPerms = existing.permissions.map((p) => p.permissionKey);
    let nextPerms: string[] | undefined;
    let addedPerms: string[] = [];
    let removedPerms: string[] = [];

    if (dto.permissionKeys !== undefined) {
      nextPerms = this.permissionsService.validatePermissionKeys(
        dto.permissionKeys,
      );
      this.permissionsService.assertWithinDelegationScope(context, nextPerms);
      // Also prevent non-owners from stripping permissions they don't hold
      this.permissionsService.assertWithinDelegationScope(
        context,
        existingPerms,
      );

      const existingSet = new Set(existingPerms);
      const nextSet = new Set(nextPerms);
      addedPerms = nextPerms.filter((p) => !existingSet.has(p));
      removedPerms = existingPerms.filter((p) => !nextSet.has(p));
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.role.update({
        where: { id: roleId },
        data: {
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.description !== undefined
            ? { description: dto.description?.trim() || null }
            : {}),
          ...(dto.scope !== undefined && !existing.isSystem
            ? { scope: dto.scope }
            : {}),
        },
      });

      if (nextPerms) {
        await tx.rolePermission.deleteMany({
          where: { roleId },
        });
        await tx.rolePermission.createMany({
          data: nextPerms.map((permissionKey) => ({
            roleId,
            permissionKey,
          })),
        });
      }
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: context.activeBranchId,
      actorUserId: context.userId,
      action: 'ROLE_UPDATED',
      entityType: 'Role',
      entityId: roleId,
      metadata: {
        code: existing.code,
        addedPermissions: addedPerms,
        removedPermissions: removedPerms,
      },
    });

    return this.getRoleDetails(context, roleId);
  }

  async assignPermissions(
    context: FullTenantContext,
    roleId: string,
    permissionKeys: string[],
  ) {
    return this.updateRole(context, roleId, { permissionKeys });
  }

  async duplicateRole(
    context: FullTenantContext,
    sourceRoleId: string,
    dto: DuplicateRoleDto,
  ) {
    const source = await this.findRoleInOrgOrThrow(
      context.organizationId,
      sourceRoleId,
    );

    const permissionKeys = source.permissions.map((p) => p.permissionKey);

    return this.createRole(context, {
      code: dto.code,
      name: dto.name,
      description: dto.description ?? source.description ?? undefined,
      scope: source.scope,
      permissionKeys,
    });
  }

  async updateRoleStatus(
    context: FullTenantContext,
    roleId: string,
    isActive: boolean,
  ) {
    const existing = await this.findRoleInOrgOrThrow(
      context.organizationId,
      roleId,
    );

    this.assertCanModifyRole(context, existing);

    if (existing.isSystem && !isActive) {
      throw new BadRequestException('System roles cannot be deactivated');
    }

    await this.prisma.role.update({
      where: { id: roleId },
      data: { isActive },
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: context.activeBranchId,
      actorUserId: context.userId,
      action: isActive ? 'ROLE_ACTIVATED' : 'ROLE_DEACTIVATED',
      entityType: 'Role',
      entityId: roleId,
      metadata: { code: existing.code, isActive },
    });

    return this.getRoleDetails(context, roleId);
  }

  async deleteRole(context: FullTenantContext, roleId: string) {
    const existing = await this.findRoleInOrgOrThrow(
      context.organizationId,
      roleId,
    );

    if (existing.isSystem) {
      throw new BadRequestException('System roles cannot be deleted');
    }

    this.assertCanModifyRole(context, existing);

    const [assignedCount, pendingInviteCount] = await Promise.all([
      this.prisma.userRole.count({ where: { roleId } }),
      this.prisma.organizationInvitation.count({
        where: { roleId, status: 'PENDING' },
      }),
    ]);

    if (assignedCount > 0 || pendingInviteCount > 0) {
      throw new ConflictException(
        'Cannot delete role while active user assignments or pending invitations depend on it',
      );
    }

    await this.prisma.role.delete({
      where: { id: roleId },
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: context.activeBranchId,
      actorUserId: context.userId,
      action: 'ROLE_DELETED',
      entityType: 'Role',
      entityId: roleId,
      metadata: { code: existing.code, name: existing.name },
    });

    return { deleted: true, id: roleId };
  }

  private async findRoleInOrgOrThrow(organizationId: string, roleId: string) {
    const role = await this.prisma.role.findFirst({
      where: {
        id: roleId,
        organizationId,
        deletedAt: null,
      },
      include: {
        permissions: { select: { permissionKey: true } },
      },
    });

    if (!role) {
      throw new NotFoundException('Role not found in active organization');
    }

    return role;
  }

  private assertCanModifyRole(
    context: FullTenantContext,
    role: { isSystem: boolean; code: string; scope: 'ORGANIZATION' | 'BRANCH' },
  ) {
    if (role.isSystem && role.code === 'OWNER') {
      throw new ForbiddenException(
        'System OWNER role is protected and cannot be modified',
      );
    }

    if (role.isSystem && !context.isOwner && !context.isSuperAdmin) {
      throw new ForbiddenException(
        'Only organization owners may modify system roles',
      );
    }

    if (
      role.scope === 'ORGANIZATION' &&
      !context.isOwner &&
      !context.isSuperAdmin &&
      context.scopeMode !== 'all_branches'
    ) {
      throw new ForbiddenException(
        'Branch-scoped users cannot modify organization-wide roles',
      );
    }
  }
}
