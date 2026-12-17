import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../database/prisma.service';

export interface DocumentAuditInput {
  organizationId: string;
  documentId: string;
  versionNumber?: number | null;
  actorType: 'STAFF' | 'PORTAL' | 'SYSTEM';
  actorId?: string | null;
  action: string;
  reason?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  metadata?: Record<string, unknown>;
}

@Injectable()
export class DocumentAuditService {
  constructor(private readonly prisma: PrismaService) {}

  async recordAccess(
    input: DocumentAuditInput,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    const client = tx ?? this.prisma;
    await client.documentAccessLog.create({
      data: {
        organizationId: input.organizationId,
        documentId: input.documentId,
        versionNumber: input.versionNumber ?? null,
        actorType: input.actorType,
        actorId: input.actorId ?? null,
        action: input.action,
        reason: input.reason ?? null,
        ipAddress: input.ipAddress ?? null,
        userAgent: input.userAgent?.slice(0, 300) ?? null,
        metadata: (input.metadata ?? Prisma.JsonNull) as Prisma.InputJsonValue,
      },
    });
  }

  async listAccessLogs(
    organizationId: string,
    query?: { documentId?: string; page?: number; limit?: number },
  ) {
    const page = Math.max(1, query?.page ?? 1);
    const limit = Math.min(100, Math.max(1, query?.limit ?? 50));
    const where: Prisma.DocumentAccessLogWhereInput = {
      organizationId,
      ...(query?.documentId ? { documentId: query.documentId } : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.documentAccessLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.documentAccessLog.count({ where }),
    ]);

    return { items, total, page, limit };
  }
}
