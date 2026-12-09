import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { QueryPlatformAuditLogsDto } from './dto/platform.dto';

export interface PlatformAuditRecordInput {
  actorAdminId?: string | null;
  actorEmail?: string | null;
  actorRole?: string | null;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  organizationId?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  metadata?: Record<string, unknown> | null;
}

@Injectable()
export class PlatformAuditService {
  constructor(private readonly prisma: PrismaService) {}

  async record(input: PlatformAuditRecordInput): Promise<void> {
    await this.recordWithTransaction(this.prisma, input);
  }

  async recordWithTransaction(
    tx: Prisma.TransactionClient | PrismaService,
    input: PlatformAuditRecordInput,
  ): Promise<void> {
    await tx.platformAuditLog.create({
      data: {
        actorAdminId: input.actorAdminId ?? null,
        actorEmail: input.actorEmail ?? null,
        actorRole: input.actorRole ?? null,
        action: input.action,
        resourceType: input.resourceType,
        resourceId: input.resourceId ?? null,
        organizationId: input.organizationId ?? null,
        ipAddress: input.ipAddress ?? null,
        userAgent: input.userAgent ?? null,
        metadata: input.metadata
          ? (input.metadata as Prisma.InputJsonValue)
          : Prisma.JsonNull,
      },
    });
  }

  async list(query: QueryPlatformAuditLogsDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 25;
    const where: Prisma.PlatformAuditLogWhereInput = {};

    if (query.action) {
      where.action = { contains: query.action, mode: 'insensitive' };
    }
    if (query.resourceType) {
      where.resourceType = query.resourceType;
    }
    if (query.actorAdminId) {
      where.actorAdminId = query.actorAdminId;
    }
    if (query.organizationId) {
      where.organizationId = query.organizationId;
    }

    const [items, total] = await Promise.all([
      this.prisma.platformAuditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          actorAdmin: {
            select: { id: true, email: true, fullName: true, role: true },
          },
        },
      }),
      this.prisma.platformAuditLog.count({ where }),
    ]);

    return {
      items,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  async getById(id: string) {
    const log = await this.prisma.platformAuditLog.findUnique({
      where: { id },
      include: {
        actorAdmin: {
          select: { id: true, email: true, fullName: true, role: true },
        },
      },
    });

    if (!log) {
      throw new NotFoundException(`Platform audit log ${id} not found`);
    }

    return log;
  }
}
