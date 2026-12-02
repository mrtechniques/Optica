import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { FullTenantContext } from '../../common/decorators/security.decorators';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../../core/audit/audit.service';
import {
  CreateCustomerNoteDto,
  CustomerActivityQueryDto,
  RecordBranchInteractionDto,
} from './dto/customer.dto';

export interface RecordInteractionInput {
  organizationId: string;
  customerId: string;
  branchId?: string | null;
  actorUserId?: string | null;
  eventType: string;
  title: string;
  summary?: string | null;
  referenceType?: string | null;
  referenceId?: string | null;
  metadata?: Record<string, unknown>;
  occurredAt?: Date;
}

@Injectable()
export class CustomerActivityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  private assertBranchAuthorized(
    context: FullTenantContext,
    branchId: string,
  ): void {
    if (
      !context.isOwner &&
      !context.isSuperAdmin &&
      !context.authorizedBranchIds.includes(branchId)
    ) {
      throw new ForbiddenException(
        'Access to interactions for this branch is denied',
      );
    }
  }

  async recordInteraction(
    input: RecordInteractionInput,
    tx?: Prisma.TransactionClient,
  ) {
    const client = tx ?? this.prisma;
    const occurredAt = input.occurredAt ?? new Date();

    const interaction = await client.customerInteraction.create({
      data: {
        organizationId: input.organizationId,
        customerId: input.customerId,
        branchId: input.branchId ?? null,
        actorUserId: input.actorUserId ?? null,
        eventType: input.eventType,
        title: input.title,
        summary: input.summary ?? null,
        referenceType: input.referenceType ?? null,
        referenceId: input.referenceId ?? null,
        metadata: input.metadata
          ? (input.metadata as Prisma.InputJsonValue)
          : Prisma.JsonNull,
        occurredAt,
      },
    });

    await client.customer.update({
      where: { id: input.customerId },
      data: { lastInteractionAt: occurredAt },
    });

    return interaction;
  }

  async listActivity(
    context: FullTenantContext,
    customerId: string,
    query: CustomerActivityQueryDto,
  ) {
    const customer = await this.prisma.customer.findFirst({
      where: {
        id: customerId,
        organizationId: context.organizationId,
        deletedAt: null,
      },
      select: { id: true },
    });
    if (!customer) {
      throw new NotFoundException('Customer not found');
    }

    if (query.branchId) {
      this.assertBranchAuthorized(context, query.branchId);
    }

    const page = query.page ?? 1;
    const limit = query.limit ?? 25;
    const skip = (page - 1) * limit;

    const where: Prisma.CustomerInteractionWhereInput = {
      organizationId: context.organizationId,
      customerId,
      ...(query.branchId ? { branchId: query.branchId } : {}),
    };

    const [total, items] = await Promise.all([
      this.prisma.customerInteraction.count({ where }),
      this.prisma.customerInteraction.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ occurredAt: 'desc' }, { createdAt: 'desc' }],
        include: {
          branch: { select: { id: true, code: true, name: true } },
          actor: {
            select: { id: true, firstName: true, lastName: true, email: true },
          },
        },
      }),
    ]);

    return {
      items,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  async recordBranchInteraction(
    context: FullTenantContext,
    customerId: string,
    dto: RecordBranchInteractionDto,
  ) {
    const customer = await this.prisma.customer.findFirst({
      where: {
        id: customerId,
        organizationId: context.organizationId,
        deletedAt: null,
      },
      select: { id: true, displayName: true },
    });
    if (!customer) {
      throw new NotFoundException('Customer not found');
    }

    const targetBranchId = dto.branchId ?? context.activeBranchId ?? null;
    if (targetBranchId) {
      this.assertBranchAuthorized(context, targetBranchId);
      const branch = await this.prisma.branch.findFirst({
        where: {
          id: targetBranchId,
          organizationId: context.organizationId,
          deletedAt: null,
        },
        select: { id: true },
      });
      if (!branch) {
        throw new NotFoundException('Branch not found in organization');
      }
    }

    const interaction = await this.prisma.$transaction((tx) =>
      this.recordInteraction(
        {
          organizationId: context.organizationId,
          customerId,
          branchId: targetBranchId,
          actorUserId: context.userId,
          eventType: dto.eventType?.trim() || 'BRANCH_VISIT',
          title: dto.title.trim(),
          summary: dto.summary?.trim() || null,
          referenceType: 'Customer',
          referenceId: customerId,
        },
        tx,
      ),
    );

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: targetBranchId,
      actorUserId: context.userId,
      action: 'CUSTOMER_INTERACTION_RECORDED',
      entityType: 'CustomerInteraction',
      entityId: interaction.id,
      metadata: {
        customerId,
        eventType: interaction.eventType,
        branchId: targetBranchId,
      },
    });

    return interaction;
  }

  async addNote(
    context: FullTenantContext,
    customerId: string,
    dto: CreateCustomerNoteDto,
  ) {
    const customer = await this.prisma.customer.findFirst({
      where: {
        id: customerId,
        organizationId: context.organizationId,
        deletedAt: null,
      },
      select: { id: true },
    });
    if (!customer) {
      throw new NotFoundException('Customer not found');
    }

    const note = await this.prisma.$transaction(async (tx) => {
      const created = await tx.customerNote.create({
        data: {
          organizationId: context.organizationId,
          customerId,
          branchId: context.activeBranchId ?? null,
          authorUserId: context.userId,
          content: dto.content.trim(),
          isInternal: dto.isInternal ?? true,
        },
        include: {
          branch: { select: { id: true, code: true, name: true } },
          author: {
            select: { id: true, firstName: true, lastName: true, email: true },
          },
        },
      });

      await this.recordInteraction(
        {
          organizationId: context.organizationId,
          customerId,
          branchId: context.activeBranchId ?? null,
          actorUserId: context.userId,
          eventType: 'NOTE_ADDED',
          title: created.isInternal
            ? 'Internal CRM note added'
            : 'Customer note added',
          summary: created.content.slice(0, 160),
          referenceType: 'CustomerNote',
          referenceId: created.id,
        },
        tx,
      );

      return created;
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: context.activeBranchId,
      actorUserId: context.userId,
      action: 'CUSTOMER_NOTE_ADDED',
      entityType: 'CustomerNote',
      entityId: note.id,
      metadata: { customerId, isInternal: note.isInternal },
    });

    return note;
  }

  async listNotes(context: FullTenantContext, customerId: string) {
    const customer = await this.prisma.customer.findFirst({
      where: {
        id: customerId,
        organizationId: context.organizationId,
        deletedAt: null,
      },
      select: { id: true },
    });
    if (!customer) {
      throw new NotFoundException('Customer not found');
    }

    return this.prisma.customerNote.findMany({
      where: {
        organizationId: context.organizationId,
        customerId,
      },
      orderBy: { createdAt: 'desc' },
      include: {
        branch: { select: { id: true, code: true, name: true } },
        author: {
          select: { id: true, firstName: true, lastName: true, email: true },
        },
      },
    });
  }
}
