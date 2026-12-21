import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import {
  CreateSupportAccessRequestDto,
  SupportRequestDecisionDto,
} from './dto/platform.dto';
import { PlatformAuditService } from './platform-audit.service';
import { PlatformRequestUser } from './decorators/platform-security.decorators';

@Injectable()
export class PlatformSupportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: PlatformAuditService,
  ) {}

  private async expireStaleSessions() {
    await this.prisma.platformSupportRequest.updateMany({
      where: {
        status: 'APPROVED',
        expiresAt: { lte: new Date() },
      },
      data: {
        status: 'EXPIRED',
      },
    });
  }

  async list(status?: string) {
    await this.expireStaleSessions();

    return this.prisma.platformSupportRequest.findMany({
      where: status ? { status: status as never } : undefined,
      orderBy: { createdAt: 'desc' },
      include: {
        organization: {
          select: { id: true, name: true, status: true },
        },
        requestedBy: {
          select: { id: true, email: true, fullName: true, role: true },
        },
        approvedBy: {
          select: { id: true, email: true, fullName: true, role: true },
        },
      },
    });
  }

  async createRequest(
    dto: CreateSupportAccessRequestDto,
    actor: PlatformRequestUser,
    meta?: { ipAddress?: string; userAgent?: string },
  ) {
    const org = await this.prisma.organization.findUnique({
      where: { id: dto.organizationId },
      select: { id: true, name: true },
    });
    if (!org) {
      throw new NotFoundException(
        `Organization ${dto.organizationId} not found`,
      );
    }

    const request = await this.prisma.platformSupportRequest.create({
      data: {
        organizationId: dto.organizationId,
        requestedById: actor.id,
        mode: dto.mode,
        status: 'PENDING',
        reason: dto.reason.trim(),
        durationMinutes: dto.durationMinutes,
        ticketReference: dto.ticketReference?.trim() ?? null,
      },
      include: {
        organization: { select: { id: true, name: true } },
      },
    });

    await this.auditService.record({
      actorAdminId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'PLATFORM_SUPPORT_ACCESS_REQUESTED',
      resourceType: 'PlatformSupportRequest',
      resourceId: request.id,
      organizationId: dto.organizationId,
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
      metadata: {
        mode: dto.mode,
        durationMinutes: dto.durationMinutes,
        ticketReference: dto.ticketReference ?? null,
      },
    });

    return request;
  }

  async approve(
    id: string,
    dto: SupportRequestDecisionDto,
    actor: PlatformRequestUser,
    meta?: { ipAddress?: string; userAgent?: string },
  ) {
    const request = await this.prisma.platformSupportRequest.findUnique({
      where: { id },
    });
    if (!request) {
      throw new NotFoundException(`Support request ${id} not found`);
    }
    if (request.status !== 'PENDING') {
      throw new BadRequestException(
        `Support request is ${request.status}, expected PENDING`,
      );
    }

    const approvedAt = new Date();
    const expiresAt = new Date(
      approvedAt.getTime() + request.durationMinutes * 60 * 1000,
    );

    const updated = await this.prisma.platformSupportRequest.update({
      where: { id },
      data: {
        status: 'APPROVED',
        approvedById: actor.id,
        approvedAt,
        expiresAt,
      },
    });

    await this.auditService.record({
      actorAdminId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'PLATFORM_SUPPORT_ACCESS_APPROVED',
      resourceType: 'PlatformSupportRequest',
      resourceId: id,
      organizationId: request.organizationId,
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
      metadata: {
        mode: request.mode,
        expiresAt: expiresAt.toISOString(),
        note: dto.reason ?? null,
      },
    });

    return updated;
  }

  async reject(
    id: string,
    dto: SupportRequestDecisionDto,
    actor: PlatformRequestUser,
    meta?: { ipAddress?: string; userAgent?: string },
  ) {
    const request = await this.prisma.platformSupportRequest.findUnique({
      where: { id },
    });
    if (!request) {
      throw new NotFoundException(`Support request ${id} not found`);
    }
    if (request.status !== 'PENDING') {
      throw new BadRequestException(
        `Support request is ${request.status}, expected PENDING`,
      );
    }

    const updated = await this.prisma.platformSupportRequest.update({
      where: { id },
      data: {
        status: 'REJECTED',
        approvedById: actor.id,
        terminationReason: dto.reason?.trim() || 'Rejected by reviewer',
      },
    });

    await this.auditService.record({
      actorAdminId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'PLATFORM_SUPPORT_ACCESS_REJECTED',
      resourceType: 'PlatformSupportRequest',
      resourceId: id,
      organizationId: request.organizationId,
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
      metadata: { reason: dto.reason ?? null },
    });

    return updated;
  }

  async terminate(
    id: string,
    dto: SupportRequestDecisionDto,
    actor: PlatformRequestUser,
    meta?: { ipAddress?: string; userAgent?: string },
  ) {
    const request = await this.prisma.platformSupportRequest.findUnique({
      where: { id },
    });
    if (!request) {
      throw new NotFoundException(`Support request ${id} not found`);
    }
    if (request.status !== 'APPROVED') {
      throw new BadRequestException(
        'Only APPROVED support sessions can be terminated',
      );
    }

    const updated = await this.prisma.platformSupportRequest.update({
      where: { id },
      data: {
        status: 'TERMINATED',
        terminatedAt: new Date(),
        terminationReason: dto.reason?.trim() || 'Terminated manually',
      },
    });

    await this.auditService.record({
      actorAdminId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'PLATFORM_SUPPORT_ACCESS_TERMINATED',
      resourceType: 'PlatformSupportRequest',
      resourceId: id,
      organizationId: request.organizationId,
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
      metadata: { reason: dto.reason ?? null },
    });

    return updated;
  }

  async inspectScopedOrganization(
    id: string,
    actor: PlatformRequestUser,
    meta?: { ipAddress?: string; userAgent?: string },
  ) {
    const request = await this.prisma.platformSupportRequest.findUnique({
      where: { id },
    });
    if (!request) {
      throw new NotFoundException(`Support request ${id} not found`);
    }
    if (request.status === 'TERMINATED' || request.terminatedAt) {
      throw new ForbiddenException('Support access session has been revoked');
    }
    if (request.status !== 'APPROVED') {
      throw new ForbiddenException(
        `Support access requires APPROVED status (current: ${request.status})`,
      );
    }
    if (!request.expiresAt || request.expiresAt <= new Date()) {
      await this.prisma.platformSupportRequest.update({
        where: { id },
        data: { status: 'EXPIRED' },
      });
      throw new ForbiddenException('Support access session has expired');
    }

    const [org, subscription, entitlements, storage] = await Promise.all([
      this.prisma.organization.findUnique({
        where: { id: request.organizationId },
        select: {
          id: true,
          name: true,
          slug: true,
          status: true,
          timezone: true,
          currencyCode: true,
          branches: {
            where: { deletedAt: null },
            select: {
              id: true,
              code: true,
              name: true,
              city: true,
              isActive: true,
            },
          },
        },
      }),
      this.prisma.subscription.findUnique({
        where: { organizationId: request.organizationId },
        select: {
          status: true,
          currentPeriodStart: true,
          currentPeriodEnd: true,
          plan: { select: { code: true, name: true } },
        },
      }),
      this.prisma.organizationModuleEntitlement.findMany({
        where: { organizationId: request.organizationId, isEnabled: true },
        select: { moduleKey: true },
      }),
      this.prisma.documentStorageUsage.findUnique({
        where: { organizationId: request.organizationId },
        select: { usedBytes: true, fileCount: true },
      }),
    ]);

    await this.auditService.record({
      actorAdminId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'PLATFORM_SUPPORT_ACCESS_USED',
      resourceType: 'PlatformSupportRequest',
      resourceId: id,
      organizationId: request.organizationId,
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
      metadata: {
        mode: request.mode,
        readOnlyEnforced: true,
        clinicalRecordsExcluded: true,
      },
    });

    return {
      supportSession: {
        id: request.id,
        mode: request.mode,
        readOnlyEnforced: true,
        clinicalAccessPermitted: false,
        expiresAt: request.expiresAt,
      },
      organization: org,
      subscription,
      enabledModules: entitlements.map((e) => e.moduleKey),
      storage: {
        usedBytes: Number(storage?.usedBytes ?? 0),
        fileCount: storage?.fileCount ?? 0,
      },
    };
  }
}
