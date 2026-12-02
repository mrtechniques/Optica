import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { StructuredLoggerService } from '../../common/logger/structured-logger.service';
import { PrismaService } from '../../database/prisma.service';

export interface AuditLogInput {
  organizationId?: string | null;
  branchId?: string | null;
  actorUserId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  metadata?: Record<string, unknown>;
  ipAddress?: string | null;
  requestId?: string | null;
}

@Injectable()
export class AuditService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly logger: StructuredLoggerService,
  ) {}

  async log(input: AuditLogInput): Promise<void> {
    try {
      await this.prisma.auditLog.create({
        data: {
          organizationId: input.organizationId ?? null,
          branchId: input.branchId ?? null,
          actorUserId: input.actorUserId ?? null,
          action: input.action,
          entityType: input.entityType,
          entityId: input.entityId ?? null,
          metadata: (input.metadata ??
            Prisma.JsonNull) as Prisma.InputJsonValue,
          ipAddress: input.ipAddress ?? null,
          requestId: input.requestId ?? null,
        },
      });
    } catch (error) {
      this.logger.warn(
        `Failed to persist audit log (${input.action}): ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
        'AuditService',
      );
    }
  }
}
