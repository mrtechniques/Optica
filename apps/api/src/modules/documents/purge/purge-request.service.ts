import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditService } from '../../../core/audit/audit.service';
import { PrismaService } from '../../../database/prisma.service';
import type { StaffAccessContext } from '../access/document-access.service';
import { DocumentAuditService } from '../audit/document-audit.service';
import { LegalHoldService } from '../legal-hold/legal-hold.service';
import {
  PurgeEligibilityService,
  type PurgeEligibilityResult,
} from './purge-eligibility.service';
import type {
  CreatePurgeRequestDto,
  DecidePurgeRequestDto,
  ListPurgeRequestsQueryDto,
} from './purge-request.dto';

@Injectable()
export class PurgeRequestService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly eligibilityService: PurgeEligibilityService,
    private readonly legalHoldService: LegalHoldService,
    private readonly documentAudit: DocumentAuditService,
    private readonly tenantAudit: AuditService,
  ) {}

  private isPrismaUniqueViolation(err: unknown): boolean {
    return (
      typeof err === 'object' &&
      err !== null &&
      'code' in err &&
      (err as { code?: string }).code === 'P2002'
    );
  }

  async createPurgeRequest(
    ctx: StaffAccessContext,
    documentId: string,
    dto: CreatePurgeRequestDto,
  ) {
    const reason = dto.reason.trim();
    const expiresInDays = dto.expiresInDays ?? 14;
    const now = new Date();
    const expiresAt = new Date(now.getTime() + expiresInDays * 86_400_000);

    let failedEligibility: PurgeEligibilityResult | null = null;
    let createdRequest;

    try {
      createdRequest = await this.prisma.$transaction(async (tx) => {
        const docPeek = await tx.document.findFirst({
          where: { id: documentId, organizationId: ctx.organizationId },
          select: {
            id: true,
            organizationId: true,
            customerId: true,
            patientId: true,
            salesInvoiceId: true,
          },
        });
        if (!docPeek) {
          throw new NotFoundException('Document not found in organization');
        }

        // Canonical lock order: Legal-hold scope locks -> Document FOR UPDATE
        await this.legalHoldService.acquireDocumentScopeLocksInTx(tx, docPeek);
        await tx.$queryRaw`
          SELECT id FROM documents
          WHERE id = ${documentId}::uuid AND organization_id = ${ctx.organizationId}::uuid
          FOR UPDATE
        `;

        // Expire any stale REQUESTED entry so a fresh request can proceed cleanly
        const stalePending = await tx.documentPurgeRequest.findFirst({
          where: {
            organizationId: ctx.organizationId,
            documentId,
            status: 'REQUESTED',
            expiresAt: { lte: now },
          },
        });
        if (stalePending) {
          await tx.documentPurgeRequest.update({
            where: { id: stalePending.id },
            data: { status: 'EXPIRED' },
          });
          await this.documentAudit.recordAccess(
            {
              organizationId: ctx.organizationId,
              documentId,
              actorType: 'SYSTEM',
              actorId: ctx.userId,
              action: 'PURGE_REQUEST_EXPIRED',
              reason: 'Purge request expired before decision',
              metadata: { purgeRequestId: stalePending.id },
            },
            tx,
          );
        }

        const existingActive = await tx.documentPurgeRequest.findFirst({
          where: {
            organizationId: ctx.organizationId,
            documentId,
            status: { in: ['REQUESTED', 'APPROVED'] },
          },
        });
        if (existingActive) {
          throw new ConflictException(
            `An active purge request (${existingActive.status}) already exists for this document`,
          );
        }

        const eligibility =
          await this.eligibilityService.evaluateEligibilityInTx(
            tx,
            ctx.organizationId,
            documentId,
          );
        if (!eligibility.eligible) {
          failedEligibility = eligibility;
          return null;
        }

        const created = await tx.documentPurgeRequest.create({
          data: {
            organizationId: ctx.organizationId,
            documentId,
            status: 'REQUESTED',
            requesterUserId: ctx.userId,
            requestReason: reason,
            requestedAt: now,
            expiresAt,
            retentionPolicyId: eligibility.retentionPolicyId,
            retentionPolicyVersion: eligibility.retentionPolicyVersion,
            retentionUntilSnapshot: eligibility.retentionUntil
              ? new Date(eligibility.retentionUntil)
              : null,
            requiresLegalReview: eligibility.requiresLegalReview,
            requiresSeparateApprover: eligibility.requiresSeparateApprover,
            eligibilitySummary: eligibility as unknown as Prisma.InputJsonValue,
            lastEligibilityCheckedAt: now,
          },
        });

        await this.documentAudit.recordAccess(
          {
            organizationId: ctx.organizationId,
            documentId,
            actorType: 'STAFF',
            actorId: ctx.userId,
            action: 'PURGE_REQUESTED',
            reason,
            ipAddress: ctx.ipAddress,
            userAgent: ctx.userAgent,
            metadata: {
              purgeRequestId: created.id,
              requiresLegalReview: created.requiresLegalReview,
              retentionPolicyId: created.retentionPolicyId,
              retentionPolicyVersion: created.retentionPolicyVersion,
            },
          },
          tx,
        );

        return created;
      });
    } catch (err) {
      if (this.isPrismaUniqueViolation(err)) {
        throw new ConflictException(
          'An active purge request already exists for this document',
        );
      }
      throw err;
    }

    if (failedEligibility !== null || !createdRequest) {
      const fail =
        failedEligibility as unknown as PurgeEligibilityResult | null;
      const failReason =
        fail?.reasons?.join('; ') ?? 'Document is not eligible for purge';
      await this.documentAudit.recordAccess({
        organizationId: ctx.organizationId,
        documentId,
        actorType: 'STAFF',
        actorId: ctx.userId,
        action: 'PURGE_ELIGIBILITY_FAILED',
        reason: failReason.slice(0, 500),
        ipAddress: ctx.ipAddress,
        userAgent: ctx.userAgent,
        metadata: { stage: 'REQUEST', reasons: fail?.reasons ?? [] },
      });
      throw new ConflictException(failReason);
    }

    await this.tenantAudit.log({
      organizationId: ctx.organizationId,
      branchId: ctx.branchId,
      actorUserId: ctx.userId,
      action: 'documents.purge_request.created',
      entityType: 'DocumentPurgeRequest',
      entityId: createdRequest.id,
      metadata: {
        documentId,
        requiresLegalReview: createdRequest.requiresLegalReview,
      },
      ipAddress: ctx.ipAddress,
    });

    return createdRequest;
  }

  async approvePurgeRequest(
    ctx: StaffAccessContext,
    requestId: string,
    dto: DecidePurgeRequestDto,
  ) {
    const decisionReason = dto.reason.trim();
    const now = new Date();

    let blockedInfo: {
      action: string;
      reason: string;
      reasons?: string[];
    } | null = null;

    const approved = await this.prisma.$transaction(async (tx) => {
      const reqPeek = await tx.documentPurgeRequest.findFirst({
        where: { id: requestId, organizationId: ctx.organizationId },
      });
      if (!reqPeek) {
        throw new NotFoundException('Purge request not found in organization');
      }

      const docPeek = await tx.document.findFirst({
        where: {
          id: reqPeek.documentId,
          organizationId: ctx.organizationId,
        },
        select: {
          id: true,
          organizationId: true,
          customerId: true,
          patientId: true,
          salesInvoiceId: true,
        },
      });
      if (!docPeek) {
        throw new NotFoundException('Document not found in organization');
      }

      // Canonical lock order: Scope advisory locks -> PurgeRequest FOR UPDATE -> Document FOR UPDATE
      await this.legalHoldService.acquireDocumentScopeLocksInTx(tx, docPeek);
      await tx.$queryRaw`
        SELECT id FROM document_purge_requests
        WHERE id = ${requestId}::uuid AND organization_id = ${ctx.organizationId}::uuid
        FOR UPDATE
      `;
      await tx.$queryRaw`
        SELECT id FROM documents
        WHERE id = ${reqPeek.documentId}::uuid AND organization_id = ${ctx.organizationId}::uuid
        FOR UPDATE
      `;

      const currentReq = await tx.documentPurgeRequest.findFirstOrThrow({
        where: { id: requestId, organizationId: ctx.organizationId },
      });

      if (currentReq.status !== 'REQUESTED') {
        throw new ConflictException(
          `Purge request is in status ${currentReq.status} and cannot be approved`,
        );
      }

      if (currentReq.expiresAt <= now) {
        await tx.documentPurgeRequest.update({
          where: { id: currentReq.id },
          data: { status: 'EXPIRED' },
        });
        await this.documentAudit.recordAccess(
          {
            organizationId: ctx.organizationId,
            documentId: currentReq.documentId,
            actorType: 'SYSTEM',
            actorId: ctx.userId,
            action: 'PURGE_REQUEST_EXPIRED',
            reason: 'Purge request expired prior to approval',
            metadata: { purgeRequestId: currentReq.id },
          },
          tx,
        );
        return { expired: true as const, request: null };
      }

      if (
        (currentReq.requiresLegalReview ||
          currentReq.requiresSeparateApprover) &&
        currentReq.requesterUserId === ctx.userId
      ) {
        throw new ForbiddenException(
          'Two-person separation enforced: requester cannot approve their own deletion request',
        );
      }

      const eligibility = await this.eligibilityService.evaluateEligibilityInTx(
        tx,
        ctx.organizationId,
        currentReq.documentId,
      );
      if (!eligibility.eligible) {
        blockedInfo = {
          action: 'PURGE_ELIGIBILITY_FAILED',
          reason: eligibility.reasons.join('; '),
          reasons: eligibility.reasons,
        };
        return { expired: false as const, request: null };
      }

      const updatedReq = await tx.documentPurgeRequest.update({
        where: { id: currentReq.id },
        data: {
          status: 'APPROVED',
          decisionByUserId: ctx.userId,
          decidedAt: now,
          decisionReason,
          eligibilitySummary: eligibility as unknown as Prisma.InputJsonValue,
          lastEligibilityCheckedAt: now,
        },
      });

      await tx.document.update({
        where: { id: currentReq.documentId },
        data: {
          status: 'DELETION_PENDING',
          deletionAuthorizedById: ctx.userId,
          deletionAuthorizedAt: now,
        },
      });

      await this.documentAudit.recordAccess(
        {
          organizationId: ctx.organizationId,
          documentId: currentReq.documentId,
          actorType: 'STAFF',
          actorId: ctx.userId,
          action: 'PURGE_APPROVED',
          reason: decisionReason,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
          metadata: {
            purgeRequestId: updatedReq.id,
            requesterUserId: updatedReq.requesterUserId,
            requiresLegalReview: updatedReq.requiresLegalReview,
          },
        },
        tx,
      );

      return { expired: false as const, request: updatedReq };
    });

    if (approved.expired) {
      throw new ConflictException(
        'Purge request has expired and cannot be approved',
      );
    }

    if (blockedInfo !== null || !approved.request) {
      const info = blockedInfo as unknown as {
        action: string;
        reason: string;
        reasons?: string[];
      } | null;
      const failReason = info?.reason ?? 'Document is not eligible for purge';
      await this.documentAudit.recordAccess({
        organizationId: ctx.organizationId,
        documentId: (
          await this.prisma.documentPurgeRequest.findUniqueOrThrow({
            where: { id: requestId },
            select: { documentId: true },
          })
        ).documentId,
        actorType: 'STAFF',
        actorId: ctx.userId,
        action: 'PURGE_ELIGIBILITY_FAILED',
        reason: failReason.slice(0, 500),
        ipAddress: ctx.ipAddress,
        userAgent: ctx.userAgent,
        metadata: {
          stage: 'APPROVE',
          purgeRequestId: requestId,
          reasons: info?.reasons ?? [],
        },
      });
      throw new ConflictException(failReason);
    }

    await this.tenantAudit.log({
      organizationId: ctx.organizationId,
      branchId: ctx.branchId,
      actorUserId: ctx.userId,
      action: 'documents.purge_request.approved',
      entityType: 'DocumentPurgeRequest',
      entityId: approved.request.id,
      metadata: {
        documentId: approved.request.documentId,
        requesterUserId: approved.request.requesterUserId,
      },
      ipAddress: ctx.ipAddress,
    });

    return approved.request;
  }

  async rejectPurgeRequest(
    ctx: StaffAccessContext,
    requestId: string,
    dto: DecidePurgeRequestDto,
  ) {
    const decisionReason = dto.reason.trim();
    const now = new Date();

    const rejected = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.documentPurgeRequest.findFirst({
        where: { id: requestId, organizationId: ctx.organizationId },
      });
      if (!existing) {
        throw new NotFoundException('Purge request not found in organization');
      }

      await tx.$queryRaw`
        SELECT id FROM document_purge_requests
        WHERE id = ${requestId}::uuid AND organization_id = ${ctx.organizationId}::uuid
        FOR UPDATE
      `;

      const current = await tx.documentPurgeRequest.findFirstOrThrow({
        where: { id: requestId, organizationId: ctx.organizationId },
      });
      if (current.status !== 'REQUESTED') {
        throw new ConflictException(
          `Purge request is in status ${current.status} and cannot be rejected`,
        );
      }

      const updated = await tx.documentPurgeRequest.update({
        where: { id: current.id },
        data: {
          status: 'REJECTED',
          decisionByUserId: ctx.userId,
          decidedAt: now,
          decisionReason,
        },
      });

      await this.documentAudit.recordAccess(
        {
          organizationId: ctx.organizationId,
          documentId: current.documentId,
          actorType: 'STAFF',
          actorId: ctx.userId,
          action: 'PURGE_REJECTED',
          reason: decisionReason,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
          metadata: { purgeRequestId: current.id },
        },
        tx,
      );

      return updated;
    });

    await this.tenantAudit.log({
      organizationId: ctx.organizationId,
      branchId: ctx.branchId,
      actorUserId: ctx.userId,
      action: 'documents.purge_request.rejected',
      entityType: 'DocumentPurgeRequest',
      entityId: rejected.id,
      metadata: { documentId: rejected.documentId },
      ipAddress: ctx.ipAddress,
    });

    return rejected;
  }

  async cancelPurgeRequest(
    ctx: StaffAccessContext,
    requestId: string,
    dto: DecidePurgeRequestDto,
  ) {
    const cancellationReason = dto.reason.trim();
    const now = new Date();

    const cancelled = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.documentPurgeRequest.findFirst({
        where: { id: requestId, organizationId: ctx.organizationId },
      });
      if (!existing) {
        throw new NotFoundException('Purge request not found in organization');
      }

      const docPeek = await tx.document.findFirst({
        where: { id: existing.documentId, organizationId: ctx.organizationId },
        select: {
          id: true,
          organizationId: true,
          customerId: true,
          patientId: true,
          salesInvoiceId: true,
        },
      });
      if (!docPeek) {
        throw new NotFoundException('Document not found in organization');
      }

      // Canonical lock order: Scope advisory locks -> PurgeRequest FOR UPDATE -> PurgeTask FOR UPDATE -> Document FOR UPDATE
      await this.legalHoldService.acquireDocumentScopeLocksInTx(tx, docPeek);
      await tx.$queryRaw`
        SELECT id FROM document_purge_requests
        WHERE id = ${requestId}::uuid AND organization_id = ${ctx.organizationId}::uuid
        FOR UPDATE
      `;

      const taskPeek = await tx.documentPurgeTask.findUnique({
        where: { purgeRequestId: requestId },
        select: { id: true },
      });
      if (taskPeek) {
        await tx.$queryRaw`
          SELECT id FROM document_purge_tasks
          WHERE id = ${taskPeek.id}::uuid AND organization_id = ${ctx.organizationId}::uuid
          FOR UPDATE
        `;
      }

      await tx.$queryRaw`
        SELECT id FROM documents
        WHERE id = ${existing.documentId}::uuid AND organization_id = ${ctx.organizationId}::uuid
        FOR UPDATE
      `;

      const current = await tx.documentPurgeRequest.findFirstOrThrow({
        where: { id: requestId, organizationId: ctx.organizationId },
      });
      if (current.status !== 'REQUESTED' && current.status !== 'APPROVED') {
        throw new ConflictException(
          `Purge request is in status ${current.status} and cannot be cancelled`,
        );
      }

      if (current.status === 'APPROVED') {
        const task = await tx.documentPurgeTask.findUnique({
          where: { purgeRequestId: current.id },
        });
        if (task) {
          const activeClaim =
            task.status === 'CLAIMED' &&
            task.leaseExpiresAt &&
            task.leaseExpiresAt > now;
          const startedOrDone =
            task.status === 'IN_PROGRESS' ||
            task.status === 'PARTIALLY_COMPLETED' ||
            task.status === 'UNCERTAIN_STORAGE' ||
            task.status === 'COMPLETED' ||
            activeClaim;
          if (startedOrDone) {
            throw new ConflictException(
              `Cannot cancel approved purge request while purge task is in status ${task.status}`,
            );
          }
          const completedVersionsCount =
            await tx.documentPurgeTaskVersion.count({
              where: {
                purgeTaskId: task.id,
                outcome: { not: 'PENDING' },
              },
            });
          if (completedVersionsCount > 0) {
            throw new ConflictException(
              'Cannot cancel purge request after per-version purge processing has started',
            );
          }
          if (task.status !== 'CANCELLED') {
            await tx.documentPurgeTask.update({
              where: { id: task.id },
              data: {
                status: 'CANCELLED',
                cancelledAt: now,
                claimToken: null,
                leaseExpiresAt: null,
                blockedReason: cancellationReason,
              },
            });
          }
        }

        const otherActive = await tx.documentPurgeRequest.count({
          where: {
            organizationId: ctx.organizationId,
            documentId: current.documentId,
            id: { not: current.id },
            status: { in: ['REQUESTED', 'APPROVED'] },
          },
        });
        const doc = await tx.document.findUniqueOrThrow({
          where: { id: current.documentId },
          select: { status: true },
        });
        if (otherActive === 0 && doc.status === 'DELETION_PENDING') {
          await tx.document.update({
            where: { id: current.documentId },
            data: { status: 'DELETED' },
          });
        }
      }

      const updated = await tx.documentPurgeRequest.update({
        where: { id: current.id },
        data: {
          status: 'CANCELLED',
          cancelledByUserId: ctx.userId,
          cancelledAt: now,
          cancellationReason,
        },
      });

      await this.documentAudit.recordAccess(
        {
          organizationId: ctx.organizationId,
          documentId: current.documentId,
          actorType: 'STAFF',
          actorId: ctx.userId,
          action: 'PURGE_CANCELLED',
          reason: cancellationReason,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
          metadata: {
            purgeRequestId: current.id,
            previousStatus: current.status,
          },
        },
        tx,
      );

      return updated;
    });

    await this.tenantAudit.log({
      organizationId: ctx.organizationId,
      branchId: ctx.branchId,
      actorUserId: ctx.userId,
      action: 'documents.purge_request.cancelled',
      entityType: 'DocumentPurgeRequest',
      entityId: cancelled.id,
      metadata: { documentId: cancelled.documentId },
      ipAddress: ctx.ipAddress,
    });

    return cancelled;
  }

  async listPurgeRequests(
    organizationId: string,
    query: ListPurgeRequestsQueryDto,
  ) {
    const page = Math.max(1, Number(query.page ?? 1) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit ?? 20) || 20));
    const where: Prisma.DocumentPurgeRequestWhereInput = {
      organizationId,
      ...(query.status ? { status: query.status } : {}),
      ...(query.documentId ? { documentId: query.documentId } : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.documentPurgeRequest.findMany({
        where,
        orderBy: { requestedAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.documentPurgeRequest.count({ where }),
    ]);

    return { items, total, page, limit };
  }

  async getPurgeRequest(organizationId: string, requestId: string) {
    const req = await this.prisma.documentPurgeRequest.findFirst({
      where: { id: requestId, organizationId },
    });
    if (!req) {
      throw new NotFoundException('Purge request not found in organization');
    }
    return req;
  }
}
