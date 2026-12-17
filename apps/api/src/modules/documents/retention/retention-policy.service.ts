import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  DocumentRetentionAnchorType,
  DocumentRetentionDomain,
  Prisma,
} from '@prisma/client';
import { AuditService } from '../../../core/audit/audit.service';
import { PrismaService } from '../../../database/prisma.service';
import type { PlatformRequestUser } from '../../platform/decorators/platform-security.decorators';
import { PlatformAuditService } from '../../platform/platform-audit.service';
import {
  DocumentAccessService,
  StaffAccessContext,
} from '../access/document-access.service';
import { DocumentAuditService } from '../audit/document-audit.service';
import {
  calculateRetentionSnapshot,
  isDomainAnchorCompatible,
  type RetentionAnchorContext,
  type RetentionPolicyCandidate,
} from './retention-calculation.util';
import type {
  CreateOrgRetentionPolicyDto,
  CreatePlatformRetentionFloorDto,
  UpdateOrgRetentionPolicyDto,
  UpdatePlatformRetentionFloorDto,
} from './retention.dto';

@Injectable()
export class RetentionPolicyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accessService: DocumentAccessService,
    private readonly documentAudit: DocumentAuditService,
    private readonly tenantAudit: AuditService,
    private readonly platformAudit: PlatformAuditService,
  ) {}

  async listPlatformFloors(domain?: DocumentRetentionDomain) {
    return this.prisma.documentRetentionPolicy.findMany({
      where: {
        scope: 'PLATFORM_FLOOR',
        organizationId: null,
        ...(domain ? { domain } : {}),
      },
      orderBy: [{ policyCode: 'asc' }, { version: 'desc' }],
    });
  }

  private async acquirePolicyIdentityLock(
    tx: Prisma.TransactionClient,
    organizationId: string | null,
    policyCode: string,
  ): Promise<void> {
    const identityKey = `${organizationId ?? 'PLATFORM'}:${policyCode}`;
    await tx.$executeRaw`
      SELECT pg_advisory_xact_lock(hashtext('doc_retention_policy'), hashtext(${identityKey}))
    `;
  }

  private assertDomainAnchorCompatible(
    domain: DocumentRetentionDomain,
    anchorType: DocumentRetentionAnchorType,
  ): void {
    if (!isDomainAnchorCompatible(domain, anchorType)) {
      throw new BadRequestException(
        `Anchor type ${anchorType} is incompatible with retention domain ${domain}`,
      );
    }
  }

  private isPrismaUniqueViolation(err: unknown): boolean {
    return (
      typeof err === 'object' &&
      err !== null &&
      'code' in err &&
      (err as { code?: string }).code === 'P2002'
    );
  }

  async createPlatformFloor(
    actor: PlatformRequestUser,
    dto: CreatePlatformRetentionFloorDto,
    meta?: { ipAddress?: string; userAgent?: string },
  ) {
    const policyCode = dto.policyCode.trim().toUpperCase();
    const categoryCode = dto.categoryCode?.trim().toUpperCase() || null;
    this.assertDomainAnchorCompatible(dto.domain, dto.anchorType);
    const retentionDays = Math.max(
      dto.minimumRetentionDays,
      dto.retentionDays ?? dto.minimumRetentionDays,
    );

    let created;
    try {
      created = await this.prisma.$transaction(async (tx) => {
        await this.acquirePolicyIdentityLock(tx, null, policyCode);

        const existing = await tx.documentRetentionPolicy.findFirst({
          where: {
            organizationId: null,
            policyCode,
            scope: 'PLATFORM_FLOOR',
          },
          orderBy: { version: 'desc' },
        });

        if (existing && existing.isActive) {
          throw new ConflictException(
            `Active platform retention floor ${policyCode} already exists`,
          );
        }

        return tx.documentRetentionPolicy.create({
          data: {
            organizationId: null,
            policyCode,
            version: existing ? existing.version + 1 : 1,
            scope: 'PLATFORM_FLOOR',
            domain: dto.domain,
            name: dto.name.trim(),
            categoryCode,
            anchorType: dto.anchorType,
            retentionDays,
            minimumRetentionDays: dto.minimumRetentionDays,
            allowAutoDelete: false,
            requiresLegalReview: dto.requiresLegalReview ?? false,
            isActive: true,
            effectiveFrom: dto.effectiveFrom
              ? new Date(dto.effectiveFrom)
              : new Date(),
            createdById: actor.id,
            changeReason: dto.reason.trim(),
          },
        });
      });
    } catch (err) {
      if (this.isPrismaUniqueViolation(err)) {
        throw new ConflictException(
          `Concurrent creation conflict for platform retention floor ${policyCode}`,
        );
      }
      throw err;
    }

    await this.platformAudit.record({
      actorAdminId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'DOCUMENT_RETENTION_FLOOR_CREATED',
      resourceType: 'DocumentRetentionPolicy',
      resourceId: created.id,
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
      metadata: {
        policyCode: created.policyCode,
        version: created.version,
        domain: created.domain,
        categoryCode: created.categoryCode,
        minimumRetentionDays: created.minimumRetentionDays,
        anchorType: created.anchorType,
        reason: dto.reason.trim(),
      },
    });

    return created;
  }

  async updatePlatformFloor(
    actor: PlatformRequestUser,
    policyId: string,
    dto: UpdatePlatformRetentionFloorDto,
    meta?: { ipAddress?: string; userAgent?: string },
  ) {
    let created;
    try {
      created = await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`
          SELECT id FROM document_retention_policies
          WHERE id = ${policyId}::uuid AND organization_id IS NULL
          FOR UPDATE
        `;
        const current = await tx.documentRetentionPolicy.findFirst({
          where: {
            id: policyId,
            scope: 'PLATFORM_FLOOR',
            organizationId: null,
          },
        });
        if (!current) {
          throw new NotFoundException('Platform retention floor not found');
        }
        await this.acquirePolicyIdentityLock(tx, null, current.policyCode);

        const latest = await tx.documentRetentionPolicy.findFirst({
          where: {
            id: policyId,
            scope: 'PLATFORM_FLOOR',
            organizationId: null,
          },
        });
        if (!latest || !latest.isActive) {
          throw new ConflictException(
            'Only the active version of a retention floor can be updated',
          );
        }

        const nextAnchor = dto.anchorType ?? latest.anchorType;
        this.assertDomainAnchorCompatible(latest.domain, nextAnchor);

        const nextMin =
          dto.minimumRetentionDays ?? latest.minimumRetentionDays ?? 1;
        const nextDays = Math.max(
          nextMin,
          dto.retentionDays ?? latest.retentionDays,
        );

        const next = await tx.documentRetentionPolicy.create({
          data: {
            organizationId: null,
            policyCode: latest.policyCode,
            version: latest.version + 1,
            scope: 'PLATFORM_FLOOR',
            domain: latest.domain,
            name: dto.name?.trim() ?? latest.name,
            categoryCode: latest.categoryCode,
            anchorType: nextAnchor,
            retentionDays: nextDays,
            minimumRetentionDays: nextMin,
            allowAutoDelete: false,
            requiresLegalReview:
              dto.requiresLegalReview ?? latest.requiresLegalReview,
            isActive: true,
            effectiveFrom: dto.effectiveFrom
              ? new Date(dto.effectiveFrom)
              : new Date(),
            createdById: actor.id,
            changeReason: dto.reason.trim(),
          },
        });

        await tx.documentRetentionPolicy.update({
          where: { id: latest.id },
          data: {
            isActive: false,
            supersededAt: new Date(),
            supersededByPolicyId: next.id,
          },
        });

        return next;
      });
    } catch (err) {
      if (this.isPrismaUniqueViolation(err)) {
        throw new ConflictException(
          'Concurrent update conflict on platform retention floor',
        );
      }
      throw err;
    }

    await this.platformAudit.record({
      actorAdminId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'DOCUMENT_RETENTION_FLOOR_UPDATED',
      resourceType: 'DocumentRetentionPolicy',
      resourceId: created.id,
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
      metadata: {
        policyCode: created.policyCode,
        version: created.version,
        minimumRetentionDays: created.minimumRetentionDays,
        anchorType: created.anchorType,
        reason: dto.reason.trim(),
      },
    });

    return created;
  }

  async deactivatePlatformFloor(
    actor: PlatformRequestUser,
    policyId: string,
    reason: string,
    meta?: { ipAddress?: string; userAgent?: string },
  ) {
    const updated = await this.prisma.documentRetentionPolicy.updateMany({
      where: {
        id: policyId,
        scope: 'PLATFORM_FLOOR',
        organizationId: null,
        isActive: true,
      },
      data: {
        isActive: false,
        supersededAt: new Date(),
        changeReason: reason.trim(),
      },
    });
    if (updated.count === 0) {
      throw new NotFoundException('Active platform retention floor not found');
    }

    await this.platformAudit.record({
      actorAdminId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'DOCUMENT_RETENTION_FLOOR_DEACTIVATED',
      resourceType: 'DocumentRetentionPolicy',
      resourceId: policyId,
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
      metadata: { reason: reason.trim() },
    });

    return { id: policyId, isActive: false };
  }

  async listOrgPolicies(organizationId: string, includeInactive = false) {
    return this.prisma.documentRetentionPolicy.findMany({
      where: {
        organizationId,
        scope: 'ORGANIZATION',
        ...(includeInactive ? {} : { isActive: true }),
      },
      orderBy: [{ policyCode: 'asc' }, { version: 'desc' }],
    });
  }

  private async assertMeetsPlatformFloor(
    tx: Prisma.TransactionClient,
    domain: DocumentRetentionDomain,
    categoryCode: string | null,
    retentionDays: number,
  ): Promise<void> {
    const floors = await tx.documentRetentionPolicy.findMany({
      where: {
        scope: 'PLATFORM_FLOOR',
        organizationId: null,
        isActive: true,
        OR: [
          ...(categoryCode ? [{ categoryCode }] : []),
          { categoryCode: null, domain },
        ],
      },
    });

    for (const floor of floors) {
      const minDays = Math.max(
        floor.minimumRetentionDays ?? 0,
        floor.retentionDays,
      );
      if (retentionDays < minDays) {
        throw new BadRequestException(
          `Retention period (${retentionDays} days) cannot be shorter than platform minimum floor ${floor.policyCode} (${minDays} days)`,
        );
      }
    }
  }

  async createOrgPolicy(
    ctx: StaffAccessContext,
    dto: CreateOrgRetentionPolicyDto,
  ) {
    const policyCode = dto.policyCode.trim().toUpperCase();
    const categoryCode = dto.categoryCode?.trim().toUpperCase() || null;
    this.assertDomainAnchorCompatible(dto.domain, dto.anchorType);

    let created;
    try {
      created = await this.prisma.$transaction(async (tx) => {
        await this.acquirePolicyIdentityLock(
          tx,
          ctx.organizationId,
          policyCode,
        );
        await this.assertMeetsPlatformFloor(
          tx,
          dto.domain,
          categoryCode,
          dto.retentionDays,
        );

        const existing = await tx.documentRetentionPolicy.findFirst({
          where: {
            organizationId: ctx.organizationId,
            policyCode,
            scope: 'ORGANIZATION',
          },
          orderBy: { version: 'desc' },
        });

        if (existing && existing.isActive) {
          throw new ConflictException(
            `Active organization retention policy ${policyCode} already exists`,
          );
        }

        return tx.documentRetentionPolicy.create({
          data: {
            organizationId: ctx.organizationId,
            policyCode,
            version: existing ? existing.version + 1 : 1,
            scope: 'ORGANIZATION',
            domain: dto.domain,
            name: dto.name.trim(),
            categoryCode,
            anchorType: dto.anchorType,
            retentionDays: dto.retentionDays,
            minimumRetentionDays: dto.retentionDays,
            autoArchiveAfterDays: dto.autoArchiveAfterDays ?? null,
            allowAutoDelete: dto.allowAutoDelete ?? false,
            requiresLegalReview: dto.requiresLegalReview ?? false,
            isActive: true,
            effectiveFrom: dto.effectiveFrom
              ? new Date(dto.effectiveFrom)
              : new Date(),
            createdById: ctx.userId,
            changeReason: dto.reason.trim(),
          },
        });
      });
    } catch (err) {
      if (this.isPrismaUniqueViolation(err)) {
        throw new ConflictException(
          `Concurrent creation conflict for organization retention policy ${policyCode}`,
        );
      }
      throw err;
    }

    await this.tenantAudit.log({
      organizationId: ctx.organizationId,
      branchId: ctx.branchId,
      actorUserId: ctx.userId,
      action: 'documents.retention_policy.created',
      entityType: 'DocumentRetentionPolicy',
      entityId: created.id,
      metadata: {
        policyCode: created.policyCode,
        version: created.version,
        domain: created.domain,
        retentionDays: created.retentionDays,
        anchorType: created.anchorType,
        reason: dto.reason.trim(),
      },
      ipAddress: ctx.ipAddress,
    });

    return created;
  }

  async updateOrgPolicy(
    ctx: StaffAccessContext,
    policyId: string,
    dto: UpdateOrgRetentionPolicyDto,
  ) {
    let created;
    try {
      created = await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`
          SELECT id FROM document_retention_policies
          WHERE id = ${policyId}::uuid AND organization_id = ${ctx.organizationId}::uuid
          FOR UPDATE
        `;
        const current = await tx.documentRetentionPolicy.findFirst({
          where: {
            id: policyId,
            organizationId: ctx.organizationId,
            scope: 'ORGANIZATION',
          },
        });
        if (!current) {
          throw new NotFoundException(
            'Organization retention policy not found',
          );
        }
        await this.acquirePolicyIdentityLock(
          tx,
          ctx.organizationId,
          current.policyCode,
        );

        const latest = await tx.documentRetentionPolicy.findFirst({
          where: {
            id: policyId,
            organizationId: ctx.organizationId,
            scope: 'ORGANIZATION',
          },
        });
        if (!latest || !latest.isActive) {
          throw new ConflictException(
            'Only the active version of an organization policy can be updated',
          );
        }

        const nextAnchor = dto.anchorType ?? latest.anchorType;
        this.assertDomainAnchorCompatible(latest.domain, nextAnchor);

        const nextDays = dto.retentionDays ?? latest.retentionDays;
        await this.assertMeetsPlatformFloor(
          tx,
          latest.domain,
          latest.categoryCode,
          nextDays,
        );

        const next = await tx.documentRetentionPolicy.create({
          data: {
            organizationId: ctx.organizationId,
            policyCode: latest.policyCode,
            version: latest.version + 1,
            scope: 'ORGANIZATION',
            domain: latest.domain,
            name: dto.name?.trim() ?? latest.name,
            categoryCode: latest.categoryCode,
            anchorType: nextAnchor,
            retentionDays: nextDays,
            minimumRetentionDays: nextDays,
            autoArchiveAfterDays:
              dto.autoArchiveAfterDays ?? latest.autoArchiveAfterDays,
            allowAutoDelete: dto.allowAutoDelete ?? latest.allowAutoDelete,
            requiresLegalReview:
              dto.requiresLegalReview ?? latest.requiresLegalReview,
            isActive: true,
            effectiveFrom: new Date(),
            createdById: ctx.userId,
            changeReason: dto.reason.trim(),
          },
        });

        await tx.documentRetentionPolicy.update({
          where: { id: latest.id },
          data: {
            isActive: false,
            supersededAt: new Date(),
            supersededByPolicyId: next.id,
          },
        });

        return next;
      });
    } catch (err) {
      if (this.isPrismaUniqueViolation(err)) {
        throw new ConflictException(
          'Concurrent update conflict on organization retention policy',
        );
      }
      throw err;
    }

    await this.tenantAudit.log({
      organizationId: ctx.organizationId,
      branchId: ctx.branchId,
      actorUserId: ctx.userId,
      action: 'documents.retention_policy.updated',
      entityType: 'DocumentRetentionPolicy',
      entityId: created.id,
      metadata: {
        policyCode: created.policyCode,
        version: created.version,
        retentionDays: created.retentionDays,
        anchorType: created.anchorType,
        reason: dto.reason.trim(),
      },
      ipAddress: ctx.ipAddress,
    });

    return created;
  }

  async deactivateOrgPolicy(
    ctx: StaffAccessContext,
    policyId: string,
    reason: string,
  ) {
    const updated = await this.prisma.documentRetentionPolicy.updateMany({
      where: {
        id: policyId,
        organizationId: ctx.organizationId,
        scope: 'ORGANIZATION',
        isActive: true,
      },
      data: {
        isActive: false,
        supersededAt: new Date(),
        changeReason: reason.trim(),
      },
    });

    if (updated.count === 0) {
      throw new NotFoundException(
        'Active organization retention policy not found',
      );
    }

    await this.tenantAudit.log({
      organizationId: ctx.organizationId,
      branchId: ctx.branchId,
      actorUserId: ctx.userId,
      action: 'documents.retention_policy.deactivated',
      entityType: 'DocumentRetentionPolicy',
      entityId: policyId,
      metadata: { reason: reason.trim() },
      ipAddress: ctx.ipAddress,
    });

    return { id: policyId, isActive: false };
  }

  private toPolicyCandidate(row: {
    id: string;
    policyCode: string;
    version: number;
    scope: 'PLATFORM_FLOOR' | 'ORGANIZATION';
    domain: DocumentRetentionDomain;
    categoryCode: string | null;
    anchorType: RetentionPolicyCandidate['anchorType'];
    retentionDays: number;
    minimumRetentionDays: number | null;
  }): RetentionPolicyCandidate {
    return {
      id: row.id,
      policyCode: row.policyCode,
      version: row.version,
      scope: row.scope,
      domain: row.domain,
      categoryCode: row.categoryCode,
      anchorType: row.anchorType,
      retentionDays: row.retentionDays,
      minimumRetentionDays: row.minimumRetentionDays,
    };
  }

  private async resolveAnchorsInTx(
    tx: Prisma.TransactionClient,
    doc: {
      organizationId: string;
      uploadCompletedAt: Date | null;
      createdAt: Date;
      salesInvoiceId: string | null;
      purchaseOrderId: string | null;
      grnId: string | null;
      encounterId: string | null;
      spectacleOrderId: string | null;
    },
    approvedAnchorDate?: Date | null,
  ): Promise<RetentionAnchorContext> {
    let invoiceIssueDate: Date | null = null;
    let financialPeriodEnd: Date | null = null;
    let transactionCompletionDate: Date | null = null;
    let clinicalEncounterClosedDate: Date | null = null;

    if (doc.salesInvoiceId) {
      const inv = await tx.salesInvoice.findFirst({
        where: { id: doc.salesInvoiceId, organizationId: doc.organizationId },
        select: { issuedAt: true },
      });
      invoiceIssueDate = inv?.issuedAt ?? null;
      if (invoiceIssueDate) {
        const closedPeriod = await tx.accountingPeriod.findFirst({
          where: {
            organizationId: doc.organizationId,
            startDate: { lte: invoiceIssueDate },
            endDate: { gte: invoiceIssueDate },
            status: { in: ['CLOSED', 'LOCKED'] },
          },
          select: { endDate: true },
        });
        financialPeriodEnd = closedPeriod?.endDate ?? null;
      }
    }

    if (doc.encounterId) {
      const enc = await tx.clinicalEncounter.findFirst({
        where: { id: doc.encounterId, organizationId: doc.organizationId },
        select: { status: true, completedAt: true },
      });
      if (enc?.status === 'COMPLETED' && enc.completedAt) {
        clinicalEncounterClosedDate = enc.completedAt;
      }
    }

    if (doc.purchaseOrderId) {
      const po = await tx.purchaseOrder.findFirst({
        where: { id: doc.purchaseOrderId, organizationId: doc.organizationId },
        select: { status: true, closedAt: true },
      });
      if (po?.status === 'CLOSED' && po.closedAt) {
        transactionCompletionDate = po.closedAt;
      }
    }

    if (!transactionCompletionDate && doc.grnId) {
      const grn = await tx.goodsReceivedNote.findFirst({
        where: { id: doc.grnId, organizationId: doc.organizationId },
        select: { status: true, acceptedAt: true },
      });
      if (grn?.status === 'ACCEPTED' && grn.acceptedAt) {
        transactionCompletionDate = grn.acceptedAt;
      }
    }

    if (!transactionCompletionDate && doc.spectacleOrderId) {
      const order = await tx.spectacleOrder.findFirst({
        where: {
          id: doc.spectacleOrderId,
          organizationId: doc.organizationId,
        },
        select: {
          status: true,
          deliveryDate: true,
          actualCompletionDate: true,
        },
      });
      if (
        order &&
        ['DELIVERED', 'COMPLETED'].includes(order.status) &&
        (order.deliveryDate || order.actualCompletionDate)
      ) {
        transactionCompletionDate =
          order.deliveryDate ?? order.actualCompletionDate ?? null;
      }
    }

    return {
      uploadDate: doc.uploadCompletedAt ?? doc.createdAt,
      invoiceIssueDate,
      transactionCompletionDate,
      clinicalEncounterClosedDate,
      financialPeriodEnd,
      otherApprovedDate: approvedAnchorDate ?? null,
    };
  }

  async assignRetentionInTx(
    tx: Prisma.TransactionClient,
    organizationId: string,
    documentId: string,
    options?: {
      approvedAnchorDate?: Date | null;
      operation?: string;
      actorType?: 'STAFF' | 'SYSTEM';
      actorId?: string | null;
      reason?: string | null;
      ipAddress?: string | null;
      userAgent?: string | null;
    },
  ) {
    // Lock Document row to serialize concurrent retention assignments/updates/deletions
    await tx.$queryRaw`
      SELECT id FROM documents
      WHERE id = ${documentId}::uuid AND organization_id = ${organizationId}::uuid
      FOR UPDATE
    `;

    const doc = await tx.document.findFirst({
      where: { id: documentId, organizationId },
    });
    if (!doc) {
      throw new NotFoundException(
        'Document not found for retention assignment',
      );
    }

    const prevProv = doc.retentionProvenance as {
      winningDomain?: string | null;
      winningSource?: string | null;
    } | null;

    const now = new Date();
    const [platformFloors, orgPolicies, categoryConfig, anchors] =
      await Promise.all([
        tx.documentRetentionPolicy.findMany({
          where: {
            scope: 'PLATFORM_FLOOR',
            organizationId: null,
            isActive: true,
            effectiveFrom: { lte: now },
          },
          orderBy: { version: 'desc' },
        }),
        tx.documentRetentionPolicy.findMany({
          where: {
            scope: 'ORGANIZATION',
            organizationId,
            isActive: true,
            effectiveFrom: { lte: now },
          },
          orderBy: { version: 'desc' },
        }),
        tx.documentCategoryConfig.findFirst({
          where: {
            code: doc.categoryCode.trim().toUpperCase(),
            isActive: true,
            OR: [{ organizationId }, { organizationId: null }],
          },
          orderBy: { organizationId: 'desc' },
          select: { defaultRetentionDays: true },
        }),
        this.resolveAnchorsInTx(tx, doc, options?.approvedAnchorDate),
      ]);

    const calc = calculateRetentionSnapshot({
      categoryCode: doc.categoryCode,
      hasClinicalLink: Boolean(
        doc.patientId ||
        doc.prescriptionId ||
        doc.encounterId ||
        doc.appointmentId,
      ),
      hasInvoiceLink: Boolean(doc.salesInvoiceId),
      hasProcurementLink: Boolean(
        doc.supplierId || doc.purchaseOrderId || doc.grnId,
      ),
      hasCustomerLink: Boolean(
        doc.customerId || doc.supportTicketId || doc.spectacleOrderId,
      ),
      platformFloors: platformFloors.map((p) => this.toPolicyCandidate(p)),
      organizationPolicies: orgPolicies.map((p) => this.toPolicyCandidate(p)),
      categoryDefaultDays: categoryConfig?.defaultRetentionDays ?? null,
      anchors,
      existingLockedMinimumUntil:
        doc.retentionLockedMinimumUntil ?? doc.retentionUntil ?? null,
    });

    const updated = await tx.document.update({
      where: { id: doc.id },
      data: {
        retentionPolicyId: calc.policyId,
        retentionPolicyVersion: calc.policyVersion,
        retentionStatus: calc.status,
        retentionAnchorType: calc.anchorType,
        retentionAnchorDate: calc.anchorDate,
        retentionBaselineAt: calc.retentionBaselineAt,
        retentionUntil: calc.retentionUntil,
        retentionLockedMinimumUntil: calc.lockedMinimumUntil,
        retentionSource: calc.source,
        retentionResolutionNote: calc.resolutionNote.slice(0, 500),
        retentionProvenance:
          calc.provenance as unknown as Prisma.InputJsonValue,
      },
    });

    // Append-only historical retention evaluation audit entry (no PII/clinical text)
    await this.documentAudit.recordAccess(
      {
        organizationId,
        documentId: doc.id,
        versionNumber: updated.currentVersionNumber,
        actorType: options?.actorType ?? 'SYSTEM',
        actorId: options?.actorId ?? null,
        action: 'RETENTION_EVALUATED',
        reason: (options?.reason ?? calc.resolutionNote).slice(0, 500),
        ipAddress: options?.ipAddress ?? null,
        userAgent: options?.userAgent ?? null,
        metadata: {
          operation: options?.operation ?? 'ASSIGN',
          evaluatedAt: calc.provenance.evaluatedAt,
          previous: {
            retentionStatus: doc.retentionStatus,
            retentionUntil: doc.retentionUntil?.toISOString() ?? null,
            lockedMinimumUntil:
              doc.retentionLockedMinimumUntil?.toISOString() ?? null,
            retentionSource: doc.retentionSource,
            policyId: doc.retentionPolicyId,
            policyVersion: doc.retentionPolicyVersion,
            winningDomain: prevProv?.winningDomain ?? null,
          },
          next: {
            retentionStatus: updated.retentionStatus,
            retentionUntil: updated.retentionUntil?.toISOString() ?? null,
            lockedMinimumUntil:
              updated.retentionLockedMinimumUntil?.toISOString() ?? null,
            retentionSource: updated.retentionSource,
            policyId: updated.retentionPolicyId,
            policyVersion: updated.retentionPolicyVersion,
            winningDomain: calc.provenance.winningDomain,
            applicableDomains: calc.provenance.applicableDomains,
            evaluatedObligations: calc.provenance.evaluatedObligations,
            missingAnchors: calc.provenance.missingAnchors,
          },
        },
      },
      tx,
    );

    return updated;
  }

  async recomputeDocumentRetention(
    ctx: StaffAccessContext,
    documentId: string,
    reason: string,
    approvedAnchorDate?: Date | null,
  ) {
    const doc = await this.accessService.getAuthorizedDocument(
      ctx,
      documentId,
      {
        allowArchived: true,
      },
    );

    if (approvedAnchorDate) {
      if (Number.isNaN(approvedAnchorDate.getTime())) {
        await this.documentAudit.recordAccess({
          organizationId: ctx.organizationId,
          documentId: doc.id,
          versionNumber: doc.currentVersionNumber,
          actorType: 'STAFF',
          actorId: ctx.userId,
          action: 'RETENTION_RECOMPUTE_FAILED',
          reason: 'approvedAnchorDate is invalid',
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
        });
        throw new BadRequestException('approvedAnchorDate is invalid');
      }
      if (approvedAnchorDate.getTime() > Date.now() + 60_000) {
        await this.documentAudit.recordAccess({
          organizationId: ctx.organizationId,
          documentId: doc.id,
          versionNumber: doc.currentVersionNumber,
          actorType: 'STAFF',
          actorId: ctx.userId,
          action: 'RETENTION_RECOMPUTE_FAILED',
          reason: 'approvedAnchorDate cannot be in the future',
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
        });
        throw new BadRequestException(
          'approvedAnchorDate cannot be in the future',
        );
      }
    }

    const updated = await this.prisma.$transaction((tx) =>
      this.assignRetentionInTx(tx, ctx.organizationId, doc.id, {
        approvedAnchorDate,
        operation: 'RECOMPUTE',
        actorType: 'STAFF',
        actorId: ctx.userId,
        reason: reason.trim(),
        ipAddress: ctx.ipAddress,
        userAgent: ctx.userAgent,
      }),
    );

    await this.documentAudit.recordAccess({
      organizationId: ctx.organizationId,
      documentId: doc.id,
      versionNumber: doc.currentVersionNumber,
      actorType: 'STAFF',
      actorId: ctx.userId,
      action: 'RETENTION_RECOMPUTED',
      reason: reason.trim(),
      ipAddress: ctx.ipAddress,
      userAgent: ctx.userAgent,
      metadata: {
        previousRetentionStatus: doc.retentionStatus,
        previousRetentionUntil: doc.retentionUntil?.toISOString() ?? null,
        retentionStatus: updated.retentionStatus,
        retentionUntil: updated.retentionUntil?.toISOString() ?? null,
        retentionLockedMinimumUntil:
          updated.retentionLockedMinimumUntil?.toISOString() ?? null,
        retentionSource: updated.retentionSource,
      },
    });

    return this.accessService.sanitizeDocumentMetadata(updated);
  }
}
