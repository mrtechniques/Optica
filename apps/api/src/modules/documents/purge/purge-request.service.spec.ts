import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { PurgeEligibilityService } from './purge-eligibility.service';
import { PurgeRequestService } from './purge-request.service';
import type { StaffAccessContext } from '../access/document-access.service';

describe('PurgeEligibilityService & PurgeRequestService (unit)', () => {
  const orgId = '11111111-1111-4111-8111-111111111111';
  const docId = '22222222-2222-4222-8222-222222222222';
  const policyId = '33333333-3333-4333-8333-333333333333';
  const reqId = '44444444-4444-4444-8444-444444444444';
  const requesterCtx: StaffAccessContext = {
    organizationId: orgId,
    branchId: '55555555-5555-4555-8555-555555555555',
    userId: '66666666-6666-4666-8666-666666666666',
    permissions: ['documents.purge_request.create'],
    ipAddress: '127.0.0.1',
    userAgent: 'jest',
  };
  const approverCtx: StaffAccessContext = {
    ...requesterCtx,
    userId: '77777777-7777-4777-8777-777777777777',
    permissions: ['documents.purge_request.approve'],
  };

  function makeEligibleDoc(overrides: Record<string, unknown> = {}) {
    const past = new Date(Date.now() - 86_400_000 * 30);
    return {
      id: docId,
      organizationId: orgId,
      status: 'DELETED',
      integrityStatus: 'VERIFIED',
      legalHold: false,
      retentionStatus: 'ASSIGNED',
      retentionUntil: past,
      retentionLockedMinimumUntil: past,
      retentionPolicyId: policyId,
      retentionPolicyVersion: 1,
      customerId: null,
      patientId: null,
      salesInvoiceId: null,
      purchaseOrderId: null,
      grnId: null,
      encounterId: null,
      spectacleOrderId: null,
      ...overrides,
    };
  }

  function makeTxMock(docOverrides: Record<string, unknown> = {}) {
    const doc = makeEligibleDoc(docOverrides);
    return {
      document: {
        findFirst: jest.fn().mockResolvedValue(doc),
        update: jest
          .fn()
          .mockResolvedValue({ ...doc, status: 'DELETION_PENDING' }),
      },
      documentUploadSession: { count: jest.fn().mockResolvedValue(0) },
      documentStorageReservation: { count: jest.fn().mockResolvedValue(0) },
      documentVersion: {
        count: jest.fn().mockResolvedValue(0),
        findMany: jest.fn().mockResolvedValue([]),
      },
      documentUploadAttempt: { count: jest.fn().mockResolvedValue(0) },
      documentPurgeTask: {
        count: jest.fn().mockResolvedValue(0),
        findUnique: jest.fn().mockResolvedValue(null),
      },
      storageReconciliationIssue: { count: jest.fn().mockResolvedValue(0) },
      documentRetentionPolicy: {
        findUnique: jest.fn().mockResolvedValue({ requiresLegalReview: true }),
      },
      documentPurgeRequest: {
        findFirst: jest.fn().mockResolvedValue(null),
        findFirstOrThrow: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      $queryRaw: jest.fn().mockResolvedValue([{ id: docId }]),
    };
  }

  describe('PurgeEligibilityService', () => {
    it('returns eligible=true for soft-deleted document with expired retention and no blockers', async () => {
      const legalHoldService = {
        findActiveHoldsForDocumentInTx: jest.fn().mockResolvedValue([]),
        acquireDocumentScopeLocksInTx: jest.fn().mockResolvedValue(undefined),
      };
      const linkGuard = {
        evaluateLinkedRecordEligibility: jest
          .fn()
          .mockResolvedValue({ eligible: true }),
      };
      const service = new PurgeEligibilityService(
        legalHoldService as never,
        linkGuard,
      );
      const tx = makeTxMock();

      const res = await service.evaluateEligibilityInTx(
        tx as never,
        orgId,
        docId,
      );
      expect(res.eligible).toBe(true);
      expect(res.reasons).toEqual([]);
      expect(res.requiresLegalReview).toBe(true);
      expect(res.requiresSeparateApprover).toBe(true);
    });

    it('rejects active document, unexpired retention, active hold, link guard, pending scan, and reconciliation issues', async () => {
      const future = new Date(Date.now() + 86_400_000 * 10);
      const legalHoldService = {
        findActiveHoldsForDocumentInTx: jest
          .fn()
          .mockResolvedValue([{ id: 'h1' }]),
      };
      const linkGuard = {
        evaluateLinkedRecordEligibility: jest.fn().mockResolvedValue({
          eligible: false,
          blockingReason: 'Linked SalesInvoice is active',
        }),
      };
      const service = new PurgeEligibilityService(
        legalHoldService as never,
        linkGuard,
      );
      const tx = makeTxMock({
        status: 'ACTIVE',
        retentionUntil: future,
        retentionLockedMinimumUntil: future,
        integrityStatus: 'MISMATCH',
      });
      tx.documentUploadSession.count.mockResolvedValue(1);
      tx.documentStorageReservation.count.mockResolvedValue(1);
      tx.documentVersion.count.mockResolvedValue(1);
      tx.storageReconciliationIssue.count.mockResolvedValue(1);

      const res = await service.evaluateEligibilityInTx(
        tx as never,
        orgId,
        docId,
      );
      expect(res.eligible).toBe(false);
      expect(res.reasons.length).toBeGreaterThanOrEqual(8);
      expect(
        res.reasons.some((r) => r.includes('must be in status DELETED')),
      ).toBe(true);
      expect(
        res.reasons.some((r) => r.includes('Retention period has not expired')),
      ).toBe(true);
      expect(
        res.reasons.some((r) => r.includes('Locked minimum retention')),
      ).toBe(true);
      expect(res.reasons.some((r) => r.includes('active legal hold'))).toBe(
        true,
      );
      expect(res.reasons.some((r) => r.includes('Linked SalesInvoice'))).toBe(
        true,
      );
      expect(res.reasons.some((r) => r.includes('pending malware scan'))).toBe(
        true,
      );
      expect(
        res.reasons.some((r) => r.includes('integrity status is MISMATCH')),
      ).toBe(true);
      expect(res.reasons.some((r) => r.includes('reconciliation issues'))).toBe(
        true,
      );
    });

    it('throws NotFoundException when document is not in organization', async () => {
      const service = new PurgeEligibilityService({} as never, {} as never);
      const tx = makeTxMock();
      tx.document.findFirst.mockResolvedValue(null);

      await expect(
        service.evaluateEligibilityInTx(tx as never, orgId, docId),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('PurgeRequestService', () => {
    function buildService(
      tx: ReturnType<typeof makeTxMock>,
      eligible = true,
      requiresLegalReview = true,
    ) {
      const prisma = {
        $transaction: jest.fn((fn: (t: unknown) => Promise<unknown>) => fn(tx)),
        documentPurgeRequest: {
          findUniqueOrThrow: jest.fn().mockResolvedValue({ documentId: docId }),
        },
      };
      const eligibilityService = {
        evaluateEligibilityInTx: jest.fn().mockResolvedValue({
          eligible,
          reasons: eligible ? [] : ['Document must be soft-deleted (DELETED)'],
          checkedAt: new Date().toISOString(),
          documentStatus: eligible ? 'DELETED' : 'ACTIVE',
          retentionStatus: 'ASSIGNED',
          retentionUntil: new Date(Date.now() - 86_400_000).toISOString(),
          retentionLockedMinimumUntil: null,
          retentionPolicyId: policyId,
          retentionPolicyVersion: 1,
          requiresLegalReview,
          requiresSeparateApprover: requiresLegalReview,
          activeHoldCount: 0,
        }),
      };
      const legalHoldService = {
        acquireDocumentScopeLocksInTx: jest.fn().mockResolvedValue(undefined),
      };
      const documentAudit = {
        recordAccess: jest.fn().mockResolvedValue(undefined),
      };
      const tenantAudit = { log: jest.fn().mockResolvedValue(undefined) };

      const service = new PurgeRequestService(
        prisma as never,
        eligibilityService as never,
        legalHoldService as never,
        documentAudit as never,
        tenantAudit as never,
      );
      return { service, documentAudit, tenantAudit, eligibilityService };
    }

    it('creates purge request and logs PURGE_REQUESTED audit', async () => {
      const tx = makeTxMock();
      const created = {
        id: reqId,
        organizationId: orgId,
        documentId: docId,
        status: 'REQUESTED',
        requesterUserId: requesterCtx.userId,
        requiresLegalReview: true,
        retentionPolicyId: policyId,
        retentionPolicyVersion: 1,
      };
      tx.documentPurgeRequest.create.mockResolvedValue(created);
      const { service, documentAudit, tenantAudit } = buildService(
        tx,
        true,
        true,
      );

      const res = await service.createPurgeRequest(requesterCtx, docId, {
        reason: 'Retention expired',
      });
      expect(res.id).toBe(reqId);
      expect(documentAudit.recordAccess).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'PURGE_REQUESTED',
          documentId: docId,
        }),
        tx,
      );
      expect(tenantAudit.log).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'documents.purge_request.created' }),
      );
    });

    it('rejects ineligible creation with ConflictException and records PURGE_ELIGIBILITY_FAILED', async () => {
      const tx = makeTxMock();
      const { service, documentAudit } = buildService(tx, false, true);

      await expect(
        service.createPurgeRequest(requesterCtx, docId, {
          reason: 'Attempt early',
        }),
      ).rejects.toThrow(ConflictException);
      expect(documentAudit.recordAccess).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'PURGE_ELIGIBILITY_FAILED' }),
      );
    });

    it('enforces two-person separation on approval when requiresLegalReview=true', async () => {
      const tx = makeTxMock();
      const pendingReq = {
        id: reqId,
        organizationId: orgId,
        documentId: docId,
        status: 'REQUESTED',
        requesterUserId: requesterCtx.userId,
        expiresAt: new Date(Date.now() + 86_400_000),
        requiresLegalReview: true,
        requiresSeparateApprover: true,
      };
      tx.documentPurgeRequest.findFirst.mockResolvedValue(pendingReq);
      tx.documentPurgeRequest.findFirstOrThrow.mockResolvedValue(pendingReq);
      const { service } = buildService(tx, true, true);

      await expect(
        service.approvePurgeRequest(requesterCtx, reqId, {
          reason: 'Self approval attempt',
        }),
      ).rejects.toThrow(ForbiddenException);
      expect(tx.document.update).not.toHaveBeenCalled();
    });

    it('approves request by separate user and transitions document to DELETION_PENDING without deleting records', async () => {
      const tx = makeTxMock();
      const pendingReq = {
        id: reqId,
        organizationId: orgId,
        documentId: docId,
        status: 'REQUESTED',
        requesterUserId: requesterCtx.userId,
        expiresAt: new Date(Date.now() + 86_400_000),
        requiresLegalReview: true,
        requiresSeparateApprover: true,
      };
      tx.documentPurgeRequest.findFirst.mockResolvedValue(pendingReq);
      tx.documentPurgeRequest.findFirstOrThrow.mockResolvedValue(pendingReq);
      tx.documentPurgeRequest.update.mockResolvedValue({
        ...pendingReq,
        status: 'APPROVED',
        decisionByUserId: approverCtx.userId,
      });
      const { service, documentAudit } = buildService(tx, true, true);

      const res = await service.approvePurgeRequest(approverCtx, reqId, {
        reason: 'Legal review completed',
      });
      expect(res.status).toBe('APPROVED');
      expect(tx.document.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: docId },
          data: expect.objectContaining({
            status: 'DELETION_PENDING',
            deletionAuthorizedById: approverCtx.userId,
          }) as unknown,
        }),
      );
      expect(documentAudit.recordAccess).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'PURGE_APPROVED' }),
        tx,
      );
    });

    it('rejects already-decided or expired purge request on approval', async () => {
      const tx = makeTxMock();
      const approvedReq = {
        id: reqId,
        organizationId: orgId,
        documentId: docId,
        status: 'APPROVED',
        requesterUserId: requesterCtx.userId,
        expiresAt: new Date(Date.now() + 86_400_000),
        requiresLegalReview: false,
        requiresSeparateApprover: false,
      };
      tx.documentPurgeRequest.findFirst.mockResolvedValue(approvedReq);
      tx.documentPurgeRequest.findFirstOrThrow.mockResolvedValue(approvedReq);
      const { service } = buildService(tx, true, false);

      await expect(
        service.approvePurgeRequest(approverCtx, reqId, {
          reason: 'Duplicate approve',
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('rejects and cancels REQUESTED purge requests and preserves audit logs', async () => {
      const tx = makeTxMock();
      const pendingReq = {
        id: reqId,
        organizationId: orgId,
        documentId: docId,
        status: 'REQUESTED',
        requesterUserId: requesterCtx.userId,
      };
      tx.documentPurgeRequest.findFirst.mockResolvedValue(pendingReq);
      tx.documentPurgeRequest.findFirstOrThrow.mockResolvedValue(pendingReq);
      tx.documentPurgeRequest.update
        .mockResolvedValueOnce({ ...pendingReq, status: 'REJECTED' })
        .mockResolvedValueOnce({ ...pendingReq, status: 'CANCELLED' });
      const { service, documentAudit } = buildService(tx, true, true);

      const rej = await service.rejectPurgeRequest(approverCtx, reqId, {
        reason: 'Keep for tax audit',
      });
      expect(rej.status).toBe('REJECTED');
      expect(documentAudit.recordAccess).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'PURGE_REJECTED' }),
        tx,
      );

      const can = await service.cancelPurgeRequest(requesterCtx, reqId, {
        reason: 'No longer needed',
      });
      expect(can.status).toBe('CANCELLED');
      expect(documentAudit.recordAccess).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'PURGE_CANCELLED' }),
        tx,
      );
    });
  });
});
