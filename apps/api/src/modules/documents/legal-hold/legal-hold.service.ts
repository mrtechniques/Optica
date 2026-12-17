import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { LegalHoldScopeType, Prisma } from '@prisma/client';
import { AuditService } from '../../../core/audit/audit.service';
import { PrismaService } from '../../../database/prisma.service';
import type { StaffAccessContext } from '../access/document-access.service';
import { DocumentAuditService } from '../audit/document-audit.service';
import type {
  ExtendLegalHoldDto,
  ListLegalHoldsQueryDto,
  PlaceLegalHoldDto,
  ReleaseLegalHoldDto,
} from './legal-hold.dto';

export interface DocumentHoldTargetFields {
  id: string;
  organizationId: string;
  customerId: string | null;
  patientId: string | null;
  salesInvoiceId: string | null;
}

const SCOPE_ORDER: Record<LegalHoldScopeType, number> = {
  ORGANIZATION: 1,
  CUSTOMER: 2,
  PATIENT: 3,
  INVOICE: 4,
  DOCUMENT: 5,
};

@Injectable()
export class LegalHoldService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenantAudit: AuditService,
    private readonly documentAudit: DocumentAuditService,
  ) {}

  buildScopeLockKeys(
    organizationId: string,
    scopes: Array<{ scopeType: LegalHoldScopeType; targetId: string }>,
  ): string[] {
    const sorted = [...scopes].sort((a, b) => {
      const orderDiff = SCOPE_ORDER[a.scopeType] - SCOPE_ORDER[b.scopeType];
      if (orderDiff !== 0) return orderDiff;
      return a.targetId.localeCompare(b.targetId);
    });
    const keys: string[] = [];
    const seen = new Set<string>();
    for (const s of sorted) {
      const key = `${s.scopeType}:${organizationId}:${s.targetId}`;
      if (!seen.has(key)) {
        seen.add(key);
        keys.push(key);
      }
    }
    return keys;
  }

  /**
   * Acquires transaction-scoped advisory locks in strict canonical order
   * (ORGANIZATION -> CUSTOMER -> PATIENT -> INVOICE -> DOCUMENT) to prevent
   * deadlocks and serialize concurrent hold placement/release vs deletion.
   */
  async acquireScopeLocksInTx(
    tx: Prisma.TransactionClient,
    organizationId: string,
    scopes: Array<{ scopeType: LegalHoldScopeType; targetId: string }>,
  ): Promise<void> {
    const keys = this.buildScopeLockKeys(organizationId, scopes);
    for (const key of keys) {
      await tx.$executeRaw`
        SELECT pg_advisory_xact_lock(hashtext('doc_legal_hold'), hashtext(${key}))
      `;
    }
  }

  async acquireDocumentScopeLocksInTx(
    tx: Prisma.TransactionClient,
    doc: DocumentHoldTargetFields,
  ): Promise<void> {
    const scopes: Array<{ scopeType: LegalHoldScopeType; targetId: string }> = [
      { scopeType: 'ORGANIZATION', targetId: doc.organizationId },
      { scopeType: 'DOCUMENT', targetId: doc.id },
    ];
    if (doc.customerId) {
      scopes.push({ scopeType: 'CUSTOMER', targetId: doc.customerId });
    }
    if (doc.patientId) {
      scopes.push({ scopeType: 'PATIENT', targetId: doc.patientId });
    }
    if (doc.salesInvoiceId) {
      scopes.push({ scopeType: 'INVOICE', targetId: doc.salesInvoiceId });
    }
    await this.acquireScopeLocksInTx(tx, doc.organizationId, scopes);
  }

  private async validateScopeTargetInTx(
    tx: Prisma.TransactionClient,
    organizationId: string,
    scopeType: LegalHoldScopeType,
    targetId: string,
  ): Promise<void> {
    switch (scopeType) {
      case 'ORGANIZATION': {
        if (targetId !== organizationId) {
          throw new NotFoundException(
            'Target organization does not match active organization context',
          );
        }
        return;
      }
      case 'DOCUMENT': {
        const doc = await tx.document.findFirst({
          where: { id: targetId, organizationId },
          select: { id: true },
        });
        if (!doc) {
          throw new NotFoundException(
            'Target document not found in organization',
          );
        }
        return;
      }
      case 'CUSTOMER': {
        const cust = await tx.customer.findFirst({
          where: { id: targetId, organizationId },
          select: { id: true },
        });
        if (!cust) {
          throw new NotFoundException(
            'Target customer not found in organization',
          );
        }
        return;
      }
      case 'PATIENT': {
        const pat = await tx.patient.findFirst({
          where: { id: targetId, organizationId },
          select: { id: true },
        });
        if (!pat) {
          throw new NotFoundException(
            'Target patient not found in organization',
          );
        }
        return;
      }
      case 'INVOICE': {
        const inv = await tx.salesInvoice.findFirst({
          where: { id: targetId, organizationId },
          select: { id: true },
        });
        if (!inv) {
          throw new NotFoundException(
            'Target invoice not found in organization',
          );
        }
        return;
      }
    }
  }

  buildDocumentHoldWhere(
    doc: DocumentHoldTargetFields,
  ): Prisma.LegalHoldCaseWhereInput {
    const scopeClauses: Prisma.LegalHoldCaseWhereInput[] = [
      { scopeType: 'DOCUMENT', targetId: doc.id },
      { scopeType: 'ORGANIZATION', targetId: doc.organizationId },
    ];
    if (doc.customerId) {
      scopeClauses.push({ scopeType: 'CUSTOMER', targetId: doc.customerId });
    }
    if (doc.patientId) {
      scopeClauses.push({ scopeType: 'PATIENT', targetId: doc.patientId });
    }
    if (doc.salesInvoiceId) {
      scopeClauses.push({ scopeType: 'INVOICE', targetId: doc.salesInvoiceId });
    }
    return {
      organizationId: doc.organizationId,
      status: 'ACTIVE',
      OR: scopeClauses,
    };
  }

  async findActiveHoldsForDocumentInTx(
    tx: Prisma.TransactionClient,
    doc: DocumentHoldTargetFields,
  ) {
    return tx.legalHoldCase.findMany({
      where: this.buildDocumentHoldWhere(doc),
      orderBy: { placedAt: 'asc' },
    });
  }

  private buildAffectedDocumentsWhere(
    organizationId: string,
    scopeType: LegalHoldScopeType,
    targetId: string,
  ): Prisma.DocumentWhereInput {
    switch (scopeType) {
      case 'DOCUMENT':
        return { organizationId, id: targetId };
      case 'CUSTOMER':
        return { organizationId, customerId: targetId };
      case 'PATIENT':
        return { organizationId, patientId: targetId };
      case 'INVOICE':
        return { organizationId, salesInvoiceId: targetId };
      case 'ORGANIZATION':
        return { organizationId };
    }
  }

  async syncDocumentLegacyCacheForDocInTx(
    tx: Prisma.TransactionClient,
    doc: DocumentHoldTargetFields,
    fallbackActorId?: string | null,
  ): Promise<boolean> {
    const activeHolds = await this.findActiveHoldsForDocumentInTx(tx, doc);
    if (activeHolds.length > 0) {
      const primary = activeHolds[0];
      await tx.document.update({
        where: { id: doc.id },
        data: {
          legalHold: true,
          legalHoldReason: primary.reason.slice(0, 500),
          legalHoldSetById: primary.placedById ?? fallbackActorId ?? null,
          legalHoldSetAt: primary.placedAt,
        },
      });
      return true;
    }

    await tx.document.update({
      where: { id: doc.id },
      data: {
        legalHold: false,
      },
    });
    return false;
  }

  private async syncLegacyCacheForScopeInTx(
    tx: Prisma.TransactionClient,
    organizationId: string,
    scopeType: LegalHoldScopeType,
    targetId: string,
    actorId: string,
    placedHold?: { reason: string; placedAt: Date },
  ): Promise<void> {
    const affected = await tx.document.findMany({
      where: {
        ...this.buildAffectedDocumentsWhere(
          organizationId,
          scopeType,
          targetId,
        ),
        status: { not: 'DELETED' },
      },
      select: {
        id: true,
        organizationId: true,
        customerId: true,
        patientId: true,
        salesInvoiceId: true,
      },
    });

    if (placedHold) {
      if (affected.length > 0) {
        await tx.document.updateMany({
          where: { id: { in: affected.map((d) => d.id) } },
          data: {
            legalHold: true,
            legalHoldReason: placedHold.reason.slice(0, 500),
            legalHoldSetById: actorId,
            legalHoldSetAt: placedHold.placedAt,
          },
        });
      }
      return;
    }

    for (const doc of affected) {
      await this.syncDocumentLegacyCacheForDocInTx(tx, doc, actorId);
    }
  }

  async placeHold(ctx: StaffAccessContext, dto: PlaceLegalHoldDto) {
    const targetId =
      dto.scopeType === 'ORGANIZATION'
        ? (dto.targetId ?? ctx.organizationId)
        : dto.targetId;
    if (!targetId) {
      throw new BadRequestException(
        `targetId is required for scopeType ${dto.scopeType}`,
      );
    }
    const reason = dto.reason.trim();
    const referenceNumber = dto.referenceNumber?.trim() || null;

    const holdCase = await this.prisma.$transaction(async (tx) => {
      await this.acquireScopeLocksInTx(tx, ctx.organizationId, [
        { scopeType: dto.scopeType, targetId },
      ]);
      await this.validateScopeTargetInTx(
        tx,
        ctx.organizationId,
        dto.scopeType,
        targetId,
      );

      const now = new Date();
      const created = await tx.legalHoldCase.create({
        data: {
          organizationId: ctx.organizationId,
          scopeType: dto.scopeType,
          targetId,
          reason,
          referenceNumber,
          status: 'ACTIVE',
          placedById: ctx.userId,
          placedAt: now,
        },
      });

      await tx.legalHoldEvent.create({
        data: {
          organizationId: ctx.organizationId,
          legalHoldCaseId: created.id,
          action: 'PLACED',
          actorId: ctx.userId,
          reason,
          metadata: {
            scopeType: dto.scopeType,
            targetId,
            referenceNumber,
          },
        },
      });

      await this.syncLegacyCacheForScopeInTx(
        tx,
        ctx.organizationId,
        dto.scopeType,
        targetId,
        ctx.userId,
        { reason, placedAt: now },
      );

      if (dto.scopeType === 'DOCUMENT') {
        await this.documentAudit.recordAccess(
          {
            organizationId: ctx.organizationId,
            documentId: targetId,
            actorType: 'STAFF',
            actorId: ctx.userId,
            action: 'LEGAL_HOLD_PLACED',
            reason,
            ipAddress: ctx.ipAddress,
            userAgent: ctx.userAgent,
            metadata: { legalHoldCaseId: created.id, referenceNumber },
          },
          tx,
        );
      }

      return created;
    });

    await this.tenantAudit.log({
      organizationId: ctx.organizationId,
      branchId: ctx.branchId,
      actorUserId: ctx.userId,
      action: 'documents.legal_hold.placed',
      entityType: 'LegalHoldCase',
      entityId: holdCase.id,
      metadata: {
        scopeType: holdCase.scopeType,
        targetId: holdCase.targetId,
        referenceNumber: holdCase.referenceNumber,
      },
      ipAddress: ctx.ipAddress,
    });

    return holdCase;
  }

  async extendHold(
    ctx: StaffAccessContext,
    holdId: string,
    dto: ExtendLegalHoldDto,
  ) {
    const reason = dto.reason.trim();
    const referenceNumber = dto.referenceNumber?.trim();

    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.legalHoldCase.findFirst({
        where: { id: holdId, organizationId: ctx.organizationId },
      });
      if (!existing) {
        throw new NotFoundException('Legal hold case not found');
      }

      await this.acquireScopeLocksInTx(tx, ctx.organizationId, [
        { scopeType: existing.scopeType, targetId: existing.targetId },
      ]);

      await tx.$queryRaw`
        SELECT id FROM legal_hold_cases
        WHERE id = ${holdId}::uuid AND organization_id = ${ctx.organizationId}::uuid
        FOR UPDATE
      `;

      const current = await tx.legalHoldCase.findFirstOrThrow({
        where: { id: holdId, organizationId: ctx.organizationId },
      });
      if (current.status !== 'ACTIVE') {
        throw new ConflictException(
          'Only ACTIVE legal hold cases can be extended',
        );
      }

      const nextCase = await tx.legalHoldCase.update({
        where: { id: current.id },
        data: {
          reason,
          ...(referenceNumber !== undefined ? { referenceNumber } : {}),
        },
      });

      await tx.legalHoldEvent.create({
        data: {
          organizationId: ctx.organizationId,
          legalHoldCaseId: current.id,
          action: 'EXTENDED',
          actorId: ctx.userId,
          reason,
          metadata: {
            previousReason: current.reason,
            previousReferenceNumber: current.referenceNumber,
            nextReferenceNumber: nextCase.referenceNumber,
          },
        },
      });

      return nextCase;
    });

    await this.tenantAudit.log({
      organizationId: ctx.organizationId,
      branchId: ctx.branchId,
      actorUserId: ctx.userId,
      action: 'documents.legal_hold.extended',
      entityType: 'LegalHoldCase',
      entityId: updated.id,
      metadata: {
        scopeType: updated.scopeType,
        targetId: updated.targetId,
      },
      ipAddress: ctx.ipAddress,
    });

    return updated;
  }

  async releaseHold(
    ctx: StaffAccessContext,
    holdId: string,
    dto: ReleaseLegalHoldDto,
  ) {
    const releaseReason = dto.reason.trim();

    const released = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.legalHoldCase.findFirst({
        where: { id: holdId, organizationId: ctx.organizationId },
      });
      if (!existing) {
        throw new NotFoundException('Legal hold case not found');
      }

      await this.acquireScopeLocksInTx(tx, ctx.organizationId, [
        { scopeType: existing.scopeType, targetId: existing.targetId },
      ]);

      await tx.$queryRaw`
        SELECT id FROM legal_hold_cases
        WHERE id = ${holdId}::uuid AND organization_id = ${ctx.organizationId}::uuid
        FOR UPDATE
      `;

      const current = await tx.legalHoldCase.findFirstOrThrow({
        where: { id: holdId, organizationId: ctx.organizationId },
      });
      if (current.status !== 'ACTIVE') {
        throw new ConflictException('Legal hold case is already released');
      }

      const now = new Date();
      const nextCase = await tx.legalHoldCase.update({
        where: { id: current.id },
        data: {
          status: 'RELEASED',
          releasedById: ctx.userId,
          releasedAt: now,
          releaseReason,
        },
      });

      await tx.legalHoldEvent.create({
        data: {
          organizationId: ctx.organizationId,
          legalHoldCaseId: current.id,
          action: 'RELEASED',
          actorId: ctx.userId,
          reason: releaseReason,
          metadata: {
            scopeType: current.scopeType,
            targetId: current.targetId,
          },
        },
      });

      await this.syncLegacyCacheForScopeInTx(
        tx,
        ctx.organizationId,
        current.scopeType,
        current.targetId,
        ctx.userId,
      );

      if (current.scopeType === 'DOCUMENT') {
        await this.documentAudit.recordAccess(
          {
            organizationId: ctx.organizationId,
            documentId: current.targetId,
            actorType: 'STAFF',
            actorId: ctx.userId,
            action: 'LEGAL_HOLD_RELEASED',
            reason: releaseReason,
            ipAddress: ctx.ipAddress,
            userAgent: ctx.userAgent,
            metadata: { legalHoldCaseId: current.id },
          },
          tx,
        );
      }

      return nextCase;
    });

    await this.tenantAudit.log({
      organizationId: ctx.organizationId,
      branchId: ctx.branchId,
      actorUserId: ctx.userId,
      action: 'documents.legal_hold.released',
      entityType: 'LegalHoldCase',
      entityId: released.id,
      metadata: {
        scopeType: released.scopeType,
        targetId: released.targetId,
        releaseReason,
      },
      ipAddress: ctx.ipAddress,
    });

    return released;
  }

  async listHolds(organizationId: string, query: ListLegalHoldsQueryDto) {
    const page = Math.max(1, Number(query.page ?? 1) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit ?? 20) || 20));
    const where: Prisma.LegalHoldCaseWhereInput = {
      organizationId,
      ...(query.status ? { status: query.status } : {}),
      ...(query.scopeType ? { scopeType: query.scopeType } : {}),
      ...(query.targetId ? { targetId: query.targetId } : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.legalHoldCase.findMany({
        where,
        orderBy: { placedAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.legalHoldCase.count({ where }),
    ]);

    return { items, total, page, limit };
  }

  async getHoldById(organizationId: string, holdId: string) {
    const hold = await this.prisma.legalHoldCase.findFirst({
      where: { id: holdId, organizationId },
      include: {
        events: { orderBy: { createdAt: 'asc' } },
      },
    });
    if (!hold) {
      throw new NotFoundException('Legal hold case not found');
    }
    return hold;
  }

  async listHoldEvents(organizationId: string, holdId: string) {
    const hold = await this.prisma.legalHoldCase.findFirst({
      where: { id: holdId, organizationId },
      select: { id: true },
    });
    if (!hold) {
      throw new NotFoundException('Legal hold case not found');
    }
    return this.prisma.legalHoldEvent.findMany({
      where: { organizationId, legalHoldCaseId: holdId },
      orderBy: { createdAt: 'asc' },
    });
  }

  async getActiveHoldsForDocument(doc: DocumentHoldTargetFields) {
    return this.prisma.legalHoldCase.findMany({
      where: this.buildDocumentHoldWhere(doc),
      orderBy: { placedAt: 'asc' },
    });
  }
}
