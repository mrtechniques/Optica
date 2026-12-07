import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { PrismaService } from '../../database/prisma.service';
import {
  CreatePlatformAdminInviteDto,
  SuspendPlatformAdminDto,
  UpdatePlatformAdminRoleDto,
} from './dto/platform.dto';
import { PlatformAuditService } from './platform-audit.service';
import { PlatformAuthService } from './platform-auth.service';
import { PlatformRequestUser } from './decorators/platform-security.decorators';

@Injectable()
export class PlatformAdminsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: PlatformAuditService,
    private readonly authService: PlatformAuthService,
  ) {}

  async list() {
    const [administrators, pendingInvitations] = await Promise.all([
      this.prisma.platformAdministrator.findMany({
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          email: true,
          fullName: true,
          phone: true,
          role: true,
          status: true,
          customPermissions: true,
          mfaEnabled: true,
          lastLoginAt: true,
          lastLoginIp: true,
          suspendedAt: true,
          suspendedReason: true,
          createdAt: true,
          _count: {
            select: {
              sessions: { where: { revokedAt: null } },
            },
          },
        },
      }),
      this.prisma.platformInvitation.findMany({
        where: { acceptedAt: null, revokedAt: null },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          email: true,
          fullName: true,
          role: true,
          expiresAt: true,
          createdAt: true,
          invitedBy: {
            select: { id: true, email: true, fullName: true },
          },
        },
      }),
    ]);

    return { administrators, pendingInvitations };
  }

  async getById(id: string) {
    const admin = await this.prisma.platformAdministrator.findUnique({
      where: { id },
      select: {
        id: true,
        email: true,
        fullName: true,
        phone: true,
        role: true,
        status: true,
        customPermissions: true,
        mfaEnabled: true,
        lastLoginAt: true,
        lastLoginIp: true,
        suspendedAt: true,
        suspendedReason: true,
        createdAt: true,
        updatedAt: true,
        sessions: {
          orderBy: { createdAt: 'desc' },
          take: 15,
          select: {
            id: true,
            ipAddress: true,
            userAgent: true,
            expiresAt: true,
            revokedAt: true,
            createdAt: true,
          },
        },
      },
    });
    if (!admin) {
      throw new NotFoundException(`Platform administrator ${id} not found`);
    }
    return admin;
  }

  async invite(
    dto: CreatePlatformAdminInviteDto,
    actor: PlatformRequestUser,
    meta?: { ipAddress?: string; userAgent?: string },
  ) {
    const email = dto.email.trim().toLowerCase();
    const existing = await this.prisma.platformAdministrator.findUnique({
      where: { email },
    });
    if (existing) {
      throw new ConflictException(
        `Platform administrator with email ${email} already exists`,
      );
    }

    const rawToken = randomBytes(32).toString('hex');
    const tokenHash = this.authService.hashOpaqueToken(rawToken);
    const expiresAt = new Date(Date.now() + 72 * 60 * 60 * 1000);

    const invitation = await this.prisma.platformInvitation.create({
      data: {
        email,
        fullName: dto.fullName.trim(),
        role: dto.role,
        customPermissions: dto.customPermissions ?? undefined,
        tokenHash,
        invitedById: actor.id,
        expiresAt,
      },
    });

    await this.auditService.record({
      actorAdminId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'PLATFORM_ADMIN_INVITED',
      resourceType: 'PlatformInvitation',
      resourceId: invitation.id,
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
      metadata: { email, role: dto.role },
    });

    return {
      invitation: {
        id: invitation.id,
        email: invitation.email,
        fullName: invitation.fullName,
        role: invitation.role,
        expiresAt: invitation.expiresAt,
      },
      inviteToken: rawToken,
    };
  }

  async updateRole(
    id: string,
    dto: UpdatePlatformAdminRoleDto,
    actor: PlatformRequestUser,
    meta?: { ipAddress?: string; userAgent?: string },
  ) {
    const target = await this.prisma.platformAdministrator.findUnique({
      where: { id },
    });
    if (!target) {
      throw new NotFoundException(`Platform administrator ${id} not found`);
    }

    if (target.role === 'SUPER_ADMIN' && dto.role !== 'SUPER_ADMIN') {
      const activeSuperAdmins = await this.prisma.platformAdministrator.count({
        where: { role: 'SUPER_ADMIN', status: 'ACTIVE' },
      });
      if (activeSuperAdmins <= 1 && target.status === 'ACTIVE') {
        throw new BadRequestException(
          'Cannot demote the final active SUPER_ADMIN',
        );
      }
    }

    const updated = await this.prisma.platformAdministrator.update({
      where: { id },
      data: {
        role: dto.role,
        ...(dto.customPermissions !== undefined
          ? { customPermissions: dto.customPermissions }
          : {}),
      },
      select: {
        id: true,
        email: true,
        fullName: true,
        role: true,
        status: true,
        customPermissions: true,
      },
    });

    await this.auditService.record({
      actorAdminId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'PLATFORM_ADMIN_ROLE_UPDATED',
      resourceType: 'PlatformAdministrator',
      resourceId: id,
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
      metadata: {
        previousRole: target.role,
        newRole: dto.role,
      },
    });

    return updated;
  }

  async suspend(
    id: string,
    dto: SuspendPlatformAdminDto,
    actor: PlatformRequestUser,
    meta?: { ipAddress?: string; userAgent?: string },
  ) {
    const target = await this.prisma.platformAdministrator.findUnique({
      where: { id },
    });
    if (!target) {
      throw new NotFoundException(`Platform administrator ${id} not found`);
    }
    if (target.id === actor.id) {
      throw new BadRequestException(
        'A platform administrator cannot suspend their own account',
      );
    }
    if (target.role === 'SUPER_ADMIN' && target.status === 'ACTIVE') {
      const activeSuperAdmins = await this.prisma.platformAdministrator.count({
        where: { role: 'SUPER_ADMIN', status: 'ACTIVE' },
      });
      if (activeSuperAdmins <= 1) {
        throw new BadRequestException(
          'Cannot suspend the final active SUPER_ADMIN',
        );
      }
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.platformAdministrator.update({
        where: { id },
        data: {
          status: 'SUSPENDED',
          suspendedAt: new Date(),
          suspendedReason: dto.reason.trim(),
        },
        select: {
          id: true,
          email: true,
          fullName: true,
          role: true,
          status: true,
          suspendedAt: true,
          suspendedReason: true,
        },
      });

      await tx.platformSession.updateMany({
        where: { adminId: id, revokedAt: null },
        data: { revokedAt: new Date() },
      });

      return saved;
    });

    await this.auditService.record({
      actorAdminId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'PLATFORM_ADMIN_SUSPENDED',
      resourceType: 'PlatformAdministrator',
      resourceId: id,
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
      metadata: { reason: dto.reason.trim() },
    });

    return updated;
  }

  async reactivate(
    id: string,
    actor: PlatformRequestUser,
    meta?: { ipAddress?: string; userAgent?: string },
  ) {
    const target = await this.prisma.platformAdministrator.findUnique({
      where: { id },
    });
    if (!target) {
      throw new NotFoundException(`Platform administrator ${id} not found`);
    }

    const updated = await this.prisma.platformAdministrator.update({
      where: { id },
      data: {
        status: 'ACTIVE',
        suspendedAt: null,
        suspendedReason: null,
      },
      select: {
        id: true,
        email: true,
        fullName: true,
        role: true,
        status: true,
      },
    });

    await this.auditService.record({
      actorAdminId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'PLATFORM_ADMIN_REACTIVATED',
      resourceType: 'PlatformAdministrator',
      resourceId: id,
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
    });

    return updated;
  }

  async revokeAllSessions(
    id: string,
    actor: PlatformRequestUser,
    meta?: { ipAddress?: string; userAgent?: string },
  ) {
    const target = await this.prisma.platformAdministrator.findUnique({
      where: { id },
      select: { id: true, email: true },
    });
    if (!target) {
      throw new NotFoundException(`Platform administrator ${id} not found`);
    }

    const result = await this.prisma.platformSession.updateMany({
      where: { adminId: id, revokedAt: null },
      data: { revokedAt: new Date() },
    });

    await this.auditService.record({
      actorAdminId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'PLATFORM_ADMIN_SESSIONS_REVOKED',
      resourceType: 'PlatformAdministrator',
      resourceId: id,
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
      metadata: { revokedCount: result.count },
    });

    return { adminId: id, revokedCount: result.count };
  }
}
