import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { LegalHoldService } from '../legal-hold/legal-hold.service';
import { RetentionLinkGuardService } from '../retention/retention-link-guard.service';

export interface PurgeEligibilityResult {
  eligible: boolean;
  reasons: string[];
  checkedAt: string;
  documentStatus: string;
  retentionStatus: string;
  retentionUntil: string | null;
  retentionLockedMinimumUntil: string | null;
  retentionPolicyId: string | null;
  retentionPolicyVersion: number | null;
  requiresLegalReview: boolean;
  requiresSeparateApprover: boolean;
  activeHoldCount: number;
}

export interface PurgeEligibilityOptions {
  allowedDocumentStatuses?: string[];
  excludeTaskId?: string;
}

@Injectable()
export class PurgeEligibilityService {
  constructor(
    private readonly legalHoldService: LegalHoldService,
    private readonly linkGuard: RetentionLinkGuardService,
  ) {}

  async evaluateEligibilityInTx(
    tx: Prisma.TransactionClient,
    organizationId: string,
    documentId: string,
    options?: PurgeEligibilityOptions,
  ): Promise<PurgeEligibilityResult> {
    const now = new Date();
    const doc = await tx.document.findFirst({
      where: { id: documentId, organizationId },
      select: {
        id: true,
        organizationId: true,
        status: true,
        integrityStatus: true,
        legalHold: true,
        retentionStatus: true,
        retentionUntil: true,
        retentionLockedMinimumUntil: true,
        retentionPolicyId: true,
        retentionPolicyVersion: true,
        customerId: true,
        patientId: true,
        salesInvoiceId: true,
        purchaseOrderId: true,
        grnId: true,
        encounterId: true,
        spectacleOrderId: true,
      },
    });

    if (!doc) {
      throw new NotFoundException('Document not found in organization');
    }

    const reasons: string[] = [];

    const allowedStatuses = options?.allowedDocumentStatuses ?? ['DELETED'];
    if (!allowedStatuses.includes(doc.status)) {
      reasons.push(
        `Document must be in status ${allowedStatuses.join(' or ')} before purge; current status is ${doc.status}`,
      );
    }

    if (
      doc.retentionStatus !== 'ASSIGNED' ||
      !doc.retentionUntil ||
      !doc.retentionPolicyId
    ) {
      reasons.push(
        `Document retention is ${doc.retentionStatus}; an assigned expired retention policy is required`,
      );
    } else {
      if (doc.retentionUntil > now) {
        reasons.push(
          `Retention period has not expired (retentionUntil=${doc.retentionUntil.toISOString()})`,
        );
      }
      if (
        doc.retentionLockedMinimumUntil &&
        doc.retentionLockedMinimumUntil > now
      ) {
        reasons.push(
          `Locked minimum retention has not expired (lockedMinimumUntil=${doc.retentionLockedMinimumUntil.toISOString()})`,
        );
      }
    }

    const activeHolds =
      await this.legalHoldService.findActiveHoldsForDocumentInTx(tx, {
        id: doc.id,
        organizationId: doc.organizationId,
        customerId: doc.customerId,
        patientId: doc.patientId,
        salesInvoiceId: doc.salesInvoiceId,
      });
    if (activeHolds.length > 0 || doc.legalHold) {
      reasons.push(
        `Document is protected by ${Math.max(activeHolds.length, 1)} active legal hold(s)`,
      );
    }

    const linkCheck = await this.linkGuard.evaluateLinkedRecordEligibility(tx, {
      organizationId: doc.organizationId,
      salesInvoiceId: doc.salesInvoiceId,
      purchaseOrderId: doc.purchaseOrderId,
      grnId: doc.grnId,
      encounterId: doc.encounterId,
      spectacleOrderId: doc.spectacleOrderId,
    });
    if (!linkCheck.eligible && linkCheck.blockingReason) {
      reasons.push(linkCheck.blockingReason);
    }

    const docVersions = await tx.documentVersion.findMany({
      where: { documentId: doc.id, purgedAt: null },
      select: { storageKey: true },
    });
    const versionKeys = docVersions.map((v) => v.storageKey);

    const [
      activeSessionsCount,
      unresolvedReservationsCount,
      pendingScanVersionsCount,
      reconciliationIssuesCount,
      otherActiveTasksCount,
      activeUploadAttemptsCount,
      retentionPolicy,
    ] = await Promise.all([
      tx.documentUploadSession.count({
        where: {
          organizationId: doc.organizationId,
          documentId: doc.id,
          status: { in: ['RESERVED', 'UPLOADING'] },
        },
      }),
      tx.documentStorageReservation.count({
        where: {
          organizationId: doc.organizationId,
          documentId: doc.id,
          status: { in: ['RESERVED', 'IN_PROGRESS'] },
        },
      }),
      tx.documentVersion.count({
        where: {
          documentId: doc.id,
          purgedAt: null,
          scanStatus: 'PENDING',
        },
      }),
      tx.storageReconciliationIssue.count({
        where: {
          organizationId: doc.organizationId,
          documentId: doc.id,
          category: {
            in: [
              'MISSING_OBJECT',
              'CHECKSUM_MISMATCH',
              'DUPLICATE_REFERENCE',
              'UNVERIFIED_OBJECT',
              'METADATA_MISMATCH',
            ],
          },
        },
      }),
      tx.documentPurgeTask.count({
        where: {
          organizationId: doc.organizationId,
          documentId: doc.id,
          ...(options?.excludeTaskId
            ? { id: { not: options.excludeTaskId } }
            : {}),
          status: {
            in: [
              'PENDING',
              'CLAIMED',
              'IN_PROGRESS',
              'PARTIALLY_COMPLETED',
              'FAILED_RETRYABLE',
              'UNCERTAIN_STORAGE',
            ],
          },
        },
      }),
      versionKeys.length > 0
        ? tx.documentUploadAttempt.count({
            where: {
              organizationId: doc.organizationId,
              storageKey: { in: versionKeys },
              OR: [
                { status: { in: ['IN_PROGRESS', 'STARTED'] } },
                {
                  cleanupState: {
                    in: ['PENDING', 'FAILED_RETRYABLE', 'UNCERTAIN_LATE_WRITE'],
                  },
                },
              ],
            },
          })
        : Promise.resolve(0),
      doc.retentionPolicyId
        ? tx.documentRetentionPolicy.findUnique({
            where: { id: doc.retentionPolicyId },
            select: { requiresLegalReview: true },
          })
        : Promise.resolve(null),
    ]);

    if (activeSessionsCount > 0) {
      reasons.push('Document has an active upload session');
    }
    if (unresolvedReservationsCount > 0) {
      reasons.push('Document has an active storage reservation');
    }
    if (pendingScanVersionsCount > 0) {
      reasons.push('Document has a version with a pending malware scan');
    }
    if (doc.integrityStatus === 'MISMATCH') {
      reasons.push('Document integrity status is MISMATCH');
    }
    if (reconciliationIssuesCount > 0) {
      reasons.push('Document has unresolved storage reconciliation issues');
    }
    if (otherActiveTasksCount > 0) {
      reasons.push('Document is already owned by another active purge task');
    }
    if (activeUploadAttemptsCount > 0) {
      reasons.push(
        'Document has an active or uncertain upload attempt referencing its storage key',
      );
    }

    const requiresLegalReview = retentionPolicy?.requiresLegalReview ?? false;

    return {
      eligible: reasons.length === 0,
      reasons,
      checkedAt: now.toISOString(),
      documentStatus: doc.status,
      retentionStatus: doc.retentionStatus,
      retentionUntil: doc.retentionUntil?.toISOString() ?? null,
      retentionLockedMinimumUntil:
        doc.retentionLockedMinimumUntil?.toISOString() ?? null,
      retentionPolicyId: doc.retentionPolicyId,
      retentionPolicyVersion: doc.retentionPolicyVersion,
      requiresLegalReview,
      requiresSeparateApprover: requiresLegalReview,
      activeHoldCount: Math.max(activeHolds.length, doc.legalHold ? 1 : 0),
    };
  }
}
