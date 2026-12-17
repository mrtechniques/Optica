import { NotFoundException } from '@nestjs/common';
import { LegalHoldService } from './legal-hold.service';

describe('LegalHoldService (Module 19 Phase 6.4.5.2.4 Unit)', () => {
  const makeService = () => {
    const mockTx = {
      $executeRaw: jest.fn().mockResolvedValue(1),
      $queryRaw: jest.fn().mockResolvedValue([]),
      document: {
        findFirst: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        update: jest.fn().mockResolvedValue({}),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      customer: { findFirst: jest.fn() },
      patient: { findFirst: jest.fn() },
      salesInvoice: { findFirst: jest.fn() },
      legalHoldCase: {
        create: jest.fn(),
        findFirst: jest.fn(),
        findFirstOrThrow: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        update: jest.fn(),
      },
      legalHoldEvent: {
        create: jest.fn(),
      },
    };
    const prisma = {
      $transaction: jest.fn(
        async (cb: (tx: typeof mockTx) => Promise<unknown>) => cb(mockTx),
      ),
      legalHoldCase: mockTx.legalHoldCase,
      legalHoldEvent: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const tenantAudit = { log: jest.fn().mockResolvedValue(undefined) };
    const documentAudit = {
      recordAccess: jest.fn().mockResolvedValue(undefined),
    };
    const service = new LegalHoldService(
      prisma as never,
      tenantAudit as never,
      documentAudit as never,
    );
    return { service, mockTx, prisma, tenantAudit, documentAudit };
  };

  it('builds deterministic canonical scope lock keys (ORGANIZATION -> CUSTOMER -> PATIENT -> INVOICE -> DOCUMENT)', () => {
    const { service } = makeService();
    const keys = service.buildScopeLockKeys('org-1', [
      { scopeType: 'DOCUMENT', targetId: 'doc-1' },
      { scopeType: 'INVOICE', targetId: 'inv-1' },
      { scopeType: 'ORGANIZATION', targetId: 'org-1' },
      { scopeType: 'PATIENT', targetId: 'pat-1' },
      { scopeType: 'CUSTOMER', targetId: 'cust-1' },
      { scopeType: 'DOCUMENT', targetId: 'doc-1' },
    ]);

    expect(keys).toEqual([
      'ORGANIZATION:org-1:org-1',
      'CUSTOMER:org-1:cust-1',
      'PATIENT:org-1:pat-1',
      'INVOICE:org-1:inv-1',
      'DOCUMENT:org-1:doc-1',
    ]);
  });

  it('builds scope matching query covering document, customer, patient, invoice, and organization', () => {
    const { service } = makeService();
    const where = service.buildDocumentHoldWhere({
      id: 'doc-1',
      organizationId: 'org-1',
      customerId: 'cust-1',
      patientId: null,
      salesInvoiceId: 'inv-1',
    });

    expect(where).toEqual({
      organizationId: 'org-1',
      status: 'ACTIVE',
      OR: [
        { scopeType: 'DOCUMENT', targetId: 'doc-1' },
        { scopeType: 'ORGANIZATION', targetId: 'org-1' },
        { scopeType: 'CUSTOMER', targetId: 'cust-1' },
        { scopeType: 'INVOICE', targetId: 'inv-1' },
      ],
    });
  });

  it('rejects cross-tenant or missing targets when placing a hold', async () => {
    const { service, mockTx } = makeService();
    mockTx.patient.findFirst.mockResolvedValue(null);

    await expect(
      service.placeHold(
        {
          organizationId: 'org-1',
          branchId: null,
          userId: 'user-1',
          permissions: [],
        },
        {
          scopeType: 'PATIENT',
          targetId: 'other-org-patient',
          reason: 'Litigation hold',
        },
      ),
    ).rejects.toThrow(NotFoundException);
  });

  it('keeps Document.legalHold = true when one of multiple overlapping holds remains active', async () => {
    const { service, mockTx } = makeService();
    mockTx.legalHoldCase.findMany.mockResolvedValueOnce([
      {
        id: 'hold-2',
        reason: 'Second active hold',
        placedById: 'user-2',
        placedAt: new Date('2026-01-01T00:00:00.000Z'),
      },
    ]);

    const stillHeld = await service.syncDocumentLegacyCacheForDocInTx(
      mockTx as never,
      {
        id: 'doc-1',
        organizationId: 'org-1',
        customerId: 'cust-1',
        patientId: null,
        salesInvoiceId: null,
      },
    );

    expect(stillHeld).toBe(true);
    expect(mockTx.document.update).toHaveBeenCalledWith({
      where: { id: 'doc-1' },
      data: {
        legalHold: true,
        legalHoldReason: 'Second active hold',
        legalHoldSetById: 'user-2',
        legalHoldSetAt: new Date('2026-01-01T00:00:00.000Z'),
      },
    });

    mockTx.legalHoldCase.findMany.mockResolvedValueOnce([]);
    const afterAllReleased = await service.syncDocumentLegacyCacheForDocInTx(
      mockTx as never,
      {
        id: 'doc-1',
        organizationId: 'org-1',
        customerId: 'cust-1',
        patientId: null,
        salesInvoiceId: null,
      },
    );

    expect(afterAllReleased).toBe(false);
    expect(mockTx.document.update).toHaveBeenLastCalledWith({
      where: { id: 'doc-1' },
      data: { legalHold: false },
    });
  });
});
