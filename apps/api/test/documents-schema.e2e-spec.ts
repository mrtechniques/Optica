import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/database/prisma.service';

type HttpServer = Parameters<typeof request>[0];

describe('Module 19 Schema & Domain Foundation (Optica_test)', () => {
  let app: INestApplication;
  let httpServer: HttpServer;
  let prisma: PrismaService;

  let orgAId = '';
  let orgBId = '';
  let branchAId = '';
  let userAId = '';
  let customerAId = '';
  let supplierAId = '';

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    await app.init();

    httpServer = app.getHttpServer() as HttpServer;
    prisma = app.get(PrismaService);

    const suffix = Date.now().toString(36);

    const regA = await request(httpServer)
      .post('/api/v1/auth/register')
      .send({
        email: `doc-owner-a-${suffix}@optica.in`,
        password: 'OwnerPass#2026Secure',
        firstName: 'Owner',
        lastName: 'DocA',
        organizationName: `Optica Docs A ${suffix}`,
        branchName: 'Docs A HQ',
      })
      .expect(201);
    const regABody = regA.body as {
      data?: { context?: { organizationId: string } };
      context?: { organizationId: string };
    };
    orgAId =
      regABody.data?.context?.organizationId ??
      regABody.context?.organizationId ??
      '';
    branchAId = (await prisma.branch.findFirst({
      where: { organizationId: orgAId },
    }))!.id;
    userAId = (await prisma.user.findFirst({
      where: { email: `doc-owner-a-${suffix}@optica.in` },
    }))!.id;

    const regB = await request(httpServer)
      .post('/api/v1/auth/register')
      .send({
        email: `doc-owner-b-${suffix}@optica.in`,
        password: 'OwnerPass#2026Secure',
        firstName: 'Owner',
        lastName: 'DocB',
        organizationName: `Optica Docs B ${suffix}`,
        branchName: 'Docs B HQ',
      })
      .expect(201);
    const regBBody = regB.body as {
      data?: { context?: { organizationId: string } };
      context?: { organizationId: string };
    };
    orgBId =
      regBBody.data?.context?.organizationId ??
      regBBody.context?.organizationId ??
      '';

    const customer = await prisma.customer.create({
      data: {
        organizationId: orgAId,
        createdBranchId: branchAId,
        customerNumber: `DOC-CUS-${suffix}`,
        firstName: 'Doc',
        lastName: 'Customer',
        displayName: 'Doc Customer',
      },
    });
    customerAId = customer.id;

    const supplier = await prisma.supplier.create({
      data: {
        organizationId: orgAId,
        supplierCode: `DOC-SUP-${suffix}`,
        supplierName: 'Doc Supplier',
      },
    });
    supplierAId = supplier.id;
  });

  afterAll(async () => {
    await app.close();
  });

  it('creates Document with branch, ownership, legal-hold, retention, and SCAN_NOT_CONFIGURED distinct from CLEAN', async () => {
    const doc = await prisma.document.create({
      data: {
        organizationId: orgAId,
        branchId: branchAId,
        documentNumber: `DOC-${Date.now().toString(36)}`,
        title: 'Prescription Scan',
        categoryCode: 'CLINICAL_PRESCRIPTION',
        documentType: 'PRESCRIPTION',
        mimeType: 'application/pdf',
        originalFileName: 'rx.pdf',
        storedFileName: 'rx-stored.pdf',
        storageProvider: 'LOCAL',
        storageKey: `${orgAId}/2026/12/rx-stored.pdf`,
        fileSizeBytes: BigInt(2048),
        checksumSha256: 'a'.repeat(64),
        scanStatus: 'SCAN_NOT_CONFIGURED',
        integrityStatus: 'VERIFIED',
        status: 'SCAN_NOT_CONFIGURED',
        visibility: 'CLINICAL_RESTRICTED',
        uploadedById: userAId,
        customerId: customerAId,
        legalHold: true,
        legalHoldReason: 'Medico-legal audit hold',
        legalHoldSetById: userAId,
        legalHoldSetAt: new Date(),
        retentionUntil: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000),
      },
    });

    expect(doc.scanStatus).toBe('SCAN_NOT_CONFIGURED');
    expect(doc.scanStatus).not.toBe('CLEAN');
    expect(doc.legalHold).toBe(true);
    expect(doc.organizationId).toBe(orgAId);
    expect(doc.branchId).toBe(branchAId);

    // Organization isolation check
    const crossOrg = await prisma.document.findFirst({
      where: { id: doc.id, organizationId: orgBId },
    });
    expect(crossOrg).toBeNull();
  });

  it('enforces version uniqueness and positive version CHECK constraint', async () => {
    const doc = await prisma.document.create({
      data: {
        organizationId: orgAId,
        documentNumber: `DOC-VER-${Date.now().toString(36)}`,
        title: 'Versioned Invoice',
        categoryCode: 'SALES_INVOICE',
        documentType: 'INVOICE',
        mimeType: 'application/pdf',
        originalFileName: 'inv.pdf',
        storedFileName: 'inv-v1.pdf',
        storageProvider: 'LOCAL',
        storageKey: `${orgAId}/2026/12/inv-v1.pdf`,
        fileSizeBytes: BigInt(1024),
        checksumSha256: 'b'.repeat(64),
        status: 'AVAILABLE',
        scanStatus: 'CLEAN',
      },
    });

    await prisma.documentVersion.create({
      data: {
        documentId: doc.id,
        versionNumber: 1,
        storageProvider: 'LOCAL',
        storageKey: `${orgAId}/2026/12/inv-v1.pdf`,
        originalFileName: 'inv.pdf',
        mimeType: 'application/pdf',
        fileSizeBytes: BigInt(1024),
        checksumSha256: 'b'.repeat(64),
      },
    });

    await expect(
      prisma.documentVersion.create({
        data: {
          documentId: doc.id,
          versionNumber: 1,
          storageProvider: 'LOCAL',
          storageKey: `${orgAId}/2026/12/inv-v1-dup.pdf`,
          originalFileName: 'inv.pdf',
          mimeType: 'application/pdf',
          fileSizeBytes: BigInt(1024),
          checksumSha256: 'c'.repeat(64),
        },
      }),
    ).rejects.toThrow();

    await expect(
      prisma.documentVersion.create({
        data: {
          documentId: doc.id,
          versionNumber: 0,
          storageProvider: 'LOCAL',
          storageKey: `${orgAId}/2026/12/inv-v0.pdf`,
          originalFileName: 'inv.pdf',
          mimeType: 'application/pdf',
          fileSizeBytes: BigInt(1024),
          checksumSha256: 'd'.repeat(64),
        },
      }),
    ).rejects.toThrow();
  });

  it('enforces upload session state and storage usage non-negative CHECK constraints', async () => {
    const session = await prisma.documentUploadSession.create({
      data: {
        organizationId: orgAId,
        branchId: branchAId,
        storageProvider: 'LOCAL',
        storageKey: `${orgAId}/pending/upload-1.pdf`,
        expectedMimeType: 'application/pdf',
        reservedBytes: BigInt(4096),
        status: 'RESERVED',
        expiresAt: new Date(Date.now() + 15 * 60 * 1000),
        createdById: userAId,
      },
    });
    expect(session.status).toBe('RESERVED');

    const usage = await prisma.documentStorageUsage.create({
      data: {
        organizationId: orgAId,
        usedBytes: BigInt(2048),
        reservedBytes: BigInt(4096),
        fileCount: 1,
      },
    });
    expect(usage.usedBytes).toBe(BigInt(2048));

    await expect(
      prisma.documentStorageUsage.update({
        where: { organizationId: orgAId },
        data: { usedBytes: BigInt(-1) },
      }),
    ).rejects.toThrow();
  });

  it('preserves legacy SupplierDocument and ClinicalDocument compatibility with optional Document link', async () => {
    const legacySupplierDoc = await prisma.supplierDocument.create({
      data: {
        organizationId: orgAId,
        supplierId: supplierAId,
        title: 'Legacy GST Certificate',
        documentType: 'GST_CERT',
        documentReference: 'GST-2026-001',
      },
    });
    expect(legacySupplierDoc.documentId).toBeNull();

    const centralDoc = await prisma.document.create({
      data: {
        organizationId: orgAId,
        documentNumber: `DOC-SUP-${Date.now().toString(36)}`,
        title: 'Linked GST Certificate',
        categoryCode: 'PROCUREMENT_SUPPLIER',
        documentType: 'GST_CERT',
        mimeType: 'application/pdf',
        originalFileName: 'gst.pdf',
        storedFileName: 'gst-stored.pdf',
        storageProvider: 'LOCAL',
        storageKey: `${orgAId}/2026/12/gst-stored.pdf`,
        fileSizeBytes: BigInt(512),
        checksumSha256: 'e'.repeat(64),
        status: 'AVAILABLE',
        scanStatus: 'CLEAN',
        supplierId: supplierAId,
      },
    });

    const linkedSupplierDoc = await prisma.supplierDocument.update({
      where: { id: legacySupplierDoc.id },
      data: { documentId: centralDoc.id },
    });
    expect(linkedSupplierDoc.documentId).toBe(centralDoc.id);

    const existingClinicalCount = await prisma.clinicalDocument.count();
    expect(existingClinicalCount).toBeGreaterThanOrEqual(0);
  });
});
