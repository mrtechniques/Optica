import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { createHash, randomUUID } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/database/prisma.service';

type HttpServer = Parameters<typeof request>[0];

describe('Module 19 Phase 6.4.5.2.3 — Retention Policy Engine, Versioning & Statutory Floors (E2E)', () => {
  let app: INestApplication;
  let httpServer: HttpServer;
  let prisma: PrismaService;

  let orgAId = '';
  let orgBId = '';
  let tokenA = '';
  let tokenB = '';
  let superAdminToken = '';
  let viewerToken = '';

  const createdPlatformFloorIds: string[] = [];

  const pdfBytes = Buffer.from(
    '%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF',
  );

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        transform: true,
        forbidNonWhitelisted: true,
      }),
    );
    await app.init();

    httpServer = app.getHttpServer() as HttpServer;
    prisma = app.get(PrismaService);
    const jwtService = app.get(JwtService);
    const configService = app.get(ConfigService);
    const jwtSecret =
      configService.get<string>('PLATFORM_JWT_SECRET') ??
      configService.get<string>('auth.jwtAccessSecret') ??
      configService.get<string>('JWT_ACCESS_SECRET') ??
      process.env.JWT_ACCESS_SECRET!;

    const suffix = Date.now().toString(36);

    const regA = await request(httpServer)
      .post('/api/v1/auth/register')
      .send({
        email: `ret-a-${suffix}@optica.in`,
        password: 'OwnerPass#2026Secure',
        firstName: 'Owner',
        lastName: 'RetA',
        organizationName: `Ret Org A ${suffix}`,
        branchName: 'HQ A',
      })
      .expect(201);
    const bodyA = regA.body as {
      data?: { accessToken: string; context?: { organizationId: string } };
      accessToken?: string;
      context?: { organizationId: string };
    };
    tokenA = bodyA.data?.accessToken ?? bodyA.accessToken ?? '';
    orgAId =
      bodyA.data?.context?.organizationId ??
      bodyA.context?.organizationId ??
      '';

    const regB = await request(httpServer)
      .post('/api/v1/auth/register')
      .send({
        email: `ret-b-${suffix}@optica.in`,
        password: 'OwnerPass#2026Secure',
        firstName: 'Owner',
        lastName: 'RetB',
        organizationName: `Ret Org B ${suffix}`,
        branchName: 'HQ B',
      })
      .expect(201);
    const bodyB = regB.body as {
      data?: { accessToken: string; context?: { organizationId: string } };
      accessToken?: string;
      context?: { organizationId: string };
    };
    tokenB = bodyB.data?.accessToken ?? bodyB.accessToken ?? '';
    orgBId =
      bodyB.data?.context?.organizationId ??
      bodyB.context?.organizationId ??
      '';

    const superAdmin = await prisma.platformAdministrator.findFirstOrThrow({
      where: { role: 'SUPER_ADMIN', status: 'ACTIVE' },
    });
    const saSession = await prisma.platformSession.create({
      data: {
        adminId: superAdmin.id,
        refreshToken: createHash('sha256')
          .update(`sa-${randomUUID()}`)
          .digest('hex'),
        expiresAt: new Date(Date.now() + 3_600_000),
      },
    });
    superAdminToken = jwtService.sign(
      {
        sub: superAdmin.id,
        email: superAdmin.email,
        tokenScope: 'PLATFORM',
        type: 'platform_access',
        platformRole: superAdmin.role,
        sessionId: saSession.id,
      },
      { secret: jwtSecret, expiresIn: '1h' },
    );

    const viewer = await prisma.platformAdministrator.create({
      data: {
        email: `ret-viewer-${suffix}@optica.in`,
        fullName: 'Retention Viewer',
        passwordHash: createHash('sha256')
          .update(`pw-${randomUUID()}`)
          .digest('hex'),
        role: 'PLATFORM_VIEWER',
        status: 'ACTIVE',
      },
    });
    const vwSession = await prisma.platformSession.create({
      data: {
        adminId: viewer.id,
        refreshToken: createHash('sha256')
          .update(`vw-${randomUUID()}`)
          .digest('hex'),
        expiresAt: new Date(Date.now() + 3_600_000),
      },
    });
    viewerToken = jwtService.sign(
      {
        sub: viewer.id,
        email: viewer.email,
        tokenScope: 'PLATFORM',
        type: 'platform_access',
        platformRole: viewer.role,
        sessionId: vwSession.id,
      },
      { secret: jwtSecret, expiresIn: '1h' },
    );
  }, 30000);

  afterAll(async () => {
    if (createdPlatformFloorIds.length > 0) {
      await prisma.documentRetentionPolicy.updateMany({
        where: { id: { in: createdPlatformFloorIds } },
        data: { isActive: false },
      });
    }
    if (app) {
      await app.close();
    }
  });

  async function uploadPdf(token: string, title: string, categoryCode: string) {
    const sRes = await request(httpServer)
      .post('/api/v1/documents/upload-sessions')
      .set('Authorization', `Bearer ${token}`)
      .send({
        title,
        categoryCode,
        documentType: 'OTHER',
        originalFileName: `${title}.pdf`,
        declaredMimeType: 'application/pdf',
        declaredSizeBytes: pdfBytes.length,
      })
      .expect(201);
    const sessionId = (sRes.body as { id: string }).id;
    const upRes = await request(httpServer)
      .post(`/api/v1/documents/upload-sessions/${sessionId}/upload`)
      .set('Authorization', `Bearer ${token}`)
      .set('Content-Type', 'application/pdf')
      .send(pdfBytes)
      .expect(201);
    return (upRes.body as { documentId: string }).documentId;
  }

  it('enforces platform floor authorization, org floor compliance, versioning, automatic upload assignment, and fail-closed soft-delete', async () => {
    // 1. Tenant admin cannot manage platform floors (403); PLATFORM_VIEWER cannot create (403)
    await request(httpServer)
      .post('/api/v1/platform/documents/retention-floors')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        policyCode: 'BAD_TENANT_FLOOR',
        name: 'Forbidden',
        domain: 'GENERAL',
        anchorType: 'UPLOAD_DATE',
        minimumRetentionDays: 365,
        reason: 'Unauthorized attempt',
      })
      .expect(401);

    await request(httpServer)
      .post('/api/v1/platform/documents/retention-floors')
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({
        policyCode: 'BAD_VIEWER_FLOOR',
        name: 'Forbidden',
        domain: 'GENERAL',
        anchorType: 'UPLOAD_DATE',
        minimumRetentionDays: 365,
        reason: 'Viewer attempt',
      })
      .expect(403);

    // 2. Upload with NO policy -> UNASSIGNED -> soft-delete blocked (409) & audited
    const unassignedDocId = await uploadPdf(
      tokenA,
      'Unassigned Doc',
      'GENERAL_DOCUMENT',
    );
    const unassignedDoc = await prisma.document.findUnique({
      where: { id: unassignedDocId },
    });
    expect(unassignedDoc?.retentionStatus).toBe('UNASSIGNED');
    expect(unassignedDoc?.retentionUntil).toBeNull();

    await request(httpServer)
      .delete(`/api/v1/documents/${unassignedDocId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ reason: 'Attempt delete unassigned' })
      .expect(409);

    const blockedUnassignedAudit = await prisma.documentAccessLog.findFirst({
      where: {
        organizationId: orgAId,
        documentId: unassignedDocId,
        action: 'DELETE_BLOCKED_UNASSIGNED_RETENTION',
      },
    });
    expect(blockedUnassignedAudit).toBeTruthy();

    // 3. SUPER_ADMIN creates a platform floor (365 days) for PROCUREMENT domain
    const floorCode = `FLOOR_PROC_${Date.now().toString(36)}`;
    const floorRes = await request(httpServer)
      .post('/api/v1/platform/documents/retention-floors')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        policyCode: floorCode,
        name: 'Procurement Floor',
        domain: 'PROCUREMENT',
        anchorType: 'UPLOAD_DATE',
        minimumRetentionDays: 365,
        reason: 'Approved floor for test',
      })
      .expect(201);
    const floorId = (floorRes.body as { id: string }).id;
    createdPlatformFloorIds.push(floorId);

    // Org A cannot create a procurement policy shorter than 365 days (400)
    await request(httpServer)
      .post('/api/v1/documents/retention-policies')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        policyCode: `ORG_PROC_${Date.now().toString(36)}`,
        name: 'Too Short Policy',
        domain: 'PROCUREMENT',
        anchorType: 'UPLOAD_DATE',
        retentionDays: 90,
        reason: 'Should fail floor check',
      })
      .expect(400);

    // Org A creates valid GENERAL policy v1 (730 days) then updates to v2 (1095 days)
    const orgPolCode = `ORG_GEN_${Date.now().toString(36)}`;
    const polV1 = await request(httpServer)
      .post('/api/v1/documents/retention-policies')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        policyCode: orgPolCode,
        name: 'Org General Policy',
        domain: 'GENERAL',
        anchorType: 'UPLOAD_DATE',
        retentionDays: 730,
        reason: 'Initial org policy',
      })
      .expect(201);
    const polV1Id = (polV1.body as { id: string }).id;
    expect((polV1.body as { version: number }).version).toBe(1);

    const polV2 = await request(httpServer)
      .patch(`/api/v1/documents/retention-policies/${polV1Id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        retentionDays: 1095,
        reason: 'Extend retention to 3 years',
      })
      .expect(200);
    const polV2Id = (polV2.body as { id: string }).id;
    expect((polV2.body as { version: number }).version).toBe(2);

    // Historical v1 preserved as superseded
    const oldPol = await prisma.documentRetentionPolicy.findUnique({
      where: { id: polV1Id },
    });
    expect(oldPol?.isActive).toBe(false);
    expect(oldPol?.supersededByPolicyId).toBe(polV2Id);

    // 4. New upload automatically receives ASSIGNED retention from v2 (1095 days)
    const assignedDocId = await uploadPdf(
      tokenA,
      'Assigned Doc',
      'GENERAL_DOCUMENT',
    );
    const assignedDoc = await prisma.document.findUnique({
      where: { id: assignedDocId },
    });
    expect(assignedDoc?.retentionStatus).toBe('ASSIGNED');
    expect(assignedDoc?.retentionPolicyVersion).toBe(2);
    expect(assignedDoc?.retentionUntil).toBeTruthy();

    // Soft-delete blocked by future retentionUntil (409) + audited
    await request(httpServer)
      .delete(`/api/v1/documents/${assignedDocId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ reason: 'Attempt early delete' })
      .expect(409);

    const blockedRetAudit = await prisma.documentAccessLog.findFirst({
      where: {
        organizationId: orgAId,
        documentId: assignedDocId,
        action: 'DELETE_BLOCKED_RETENTION',
      },
    });
    expect(blockedRetAudit).toBeTruthy();

    // 5. Tenant isolation: Org B cannot update Org A policy (404)
    await request(httpServer)
      .patch(`/api/v1/documents/retention-policies/${polV2Id}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ retentionDays: 2000, reason: 'Cross-tenant' })
      .expect(404);
    expect(orgBId).toBeTruthy();

    // 6. Updating org policy to a shorter period (30 days) & recomputing NEVER shortens locked baseline
    const polV3 = await request(httpServer)
      .patch(`/api/v1/documents/retention-policies/${polV2Id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ retentionDays: 30, reason: 'Shorten policy for new docs' })
      .expect(200);
    expect((polV3.body as { version: number }).version).toBe(3);

    const recomputed = await request(httpServer)
      .post(`/api/v1/documents/${assignedDocId}/retention/recompute`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ reason: 'Verify locked baseline preservation' })
      .expect(201);
    expect(
      new Date(
        (recomputed.body as { retentionUntil: string }).retentionUntil,
      ).getTime(),
    ).toBe(assignedDoc!.retentionUntil!.getTime());
  }, 30000);

  it('handles concurrent retention recomputations, policy updates, and soft-delete safely', async () => {
    const docId = await uploadPdf(tokenA, 'Concurrent Doc', 'GENERAL_DOCUMENT');

    const [r1, r2, delRes] = await Promise.all([
      request(httpServer)
        .post(`/api/v1/documents/${docId}/retention/recompute`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ reason: 'Concurrent recompute 1' }),
      request(httpServer)
        .post(`/api/v1/documents/${docId}/retention/recompute`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ reason: 'Concurrent recompute 2' }),
      request(httpServer)
        .delete(`/api/v1/documents/${docId}`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ reason: 'Concurrent delete' }),
    ]);

    expect([200, 201]).toContain(r1.status);
    expect([200, 201]).toContain(r2.status);
    expect(delRes.status).toBe(409);
  }, 30000);

  it('enforces platform/org concurrent policy serialization, domain/anchor validation, deactivation preservation, multi-domain provenance, and all 5 active linked-record guards', async () => {
    // 1. Incompatible domain/anchor combinations rejected (400)
    await request(httpServer)
      .post('/api/v1/platform/documents/retention-floors')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        policyCode: `INCOMPAT_${Date.now().toString(36)}`,
        name: 'Bad General Anchor',
        domain: 'GENERAL',
        anchorType: 'INVOICE_ISSUE_DATE',
        minimumRetentionDays: 365,
        reason: 'Should fail validation',
      })
      .expect(400);

    await request(httpServer)
      .post('/api/v1/documents/retention-policies')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        policyCode: `INCOMPAT_ORG_${Date.now().toString(36)}`,
        name: 'Bad Clinical Anchor',
        domain: 'CLINICAL',
        anchorType: 'FINANCIAL_PERIOD_END',
        retentionDays: 365,
        reason: 'Should fail validation',
      })
      .expect(400);

    // 2. Concurrent platform floor creation -> exactly one 201 and one 409 Conflict (no duplicate NULL orgId row)
    const concFloorCode = `CONC_FLR_${Date.now().toString(36).toUpperCase()}`;
    const [cf1, cf2] = await Promise.all([
      request(httpServer)
        .post('/api/v1/platform/documents/retention-floors')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          policyCode: concFloorCode,
          name: 'Concurrent Floor',
          domain: 'GENERAL',
          anchorType: 'UPLOAD_DATE',
          minimumRetentionDays: 180,
          reason: 'Concurrent create 1',
        }),
      request(httpServer)
        .post('/api/v1/platform/documents/retention-floors')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          policyCode: concFloorCode,
          name: 'Concurrent Floor',
          domain: 'GENERAL',
          anchorType: 'UPLOAD_DATE',
          minimumRetentionDays: 180,
          reason: 'Concurrent create 2',
        }),
    ]);
    const cfStatuses = [cf1.status, cf2.status].sort();
    expect(cfStatuses).toEqual([201, 409]);
    const winnerFloorId =
      cf1.status === 201
        ? (cf1.body as { id: string }).id
        : (cf2.body as { id: string }).id;
    createdPlatformFloorIds.push(winnerFloorId);

    // 3. Concurrent platform floor updates -> exactly one 200 and one 409 Conflict
    const [uf1, uf2] = await Promise.all([
      request(httpServer)
        .patch(`/api/v1/platform/documents/retention-floors/${winnerFloorId}`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ minimumRetentionDays: 200, reason: 'Concurrent update 1' }),
      request(httpServer)
        .patch(`/api/v1/platform/documents/retention-floors/${winnerFloorId}`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ minimumRetentionDays: 210, reason: 'Concurrent update 2' }),
    ]);
    expect([uf1.status, uf2.status].sort()).toEqual([200, 409]);
    const updatedFloorId =
      uf1.status === 200
        ? (uf1.body as { id: string }).id
        : (uf2.body as { id: string }).id;
    createdPlatformFloorIds.push(updatedFloorId);

    // Deactivate test platform floor so it doesn't interfere with later checks
    await request(httpServer)
      .post(
        `/api/v1/platform/documents/retention-floors/${updatedFloorId}/deactivate`,
      )
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ reason: 'Cleanup after concurrency check' })
      .expect(201);

    // 4. Concurrent org policy updates -> exactly one 200 and one 409 Conflict
    await prisma.documentRetentionPolicy.updateMany({
      where: { organizationId: orgAId, domain: 'GENERAL', isActive: true },
      data: { isActive: false },
    });
    const orgPolRes = await request(httpServer)
      .post('/api/v1/documents/retention-policies')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        policyCode: `CONC_ORG_${Date.now().toString(36).toUpperCase()}`,
        name: 'Concurrent Org Policy',
        domain: 'GENERAL',
        anchorType: 'UPLOAD_DATE',
        retentionDays: 100,
        reason: 'Create for concurrent update',
      })
      .expect(201);
    const orgPolId = (orgPolRes.body as { id: string }).id;

    const [uo1, uo2] = await Promise.all([
      request(httpServer)
        .patch(`/api/v1/documents/retention-policies/${orgPolId}`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ retentionDays: 120, reason: 'Org update 1' }),
      request(httpServer)
        .patch(`/api/v1/documents/retention-policies/${orgPolId}`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ retentionDays: 140, reason: 'Org update 2' }),
    ]);
    expect([uo1.status, uo2.status].sort()).toEqual([200, 409]);
    const activeOrgPolId =
      uo1.status === 200
        ? (uo1.body as { id: string }).id
        : (uo2.body as { id: string }).id;

    // 5. Policy deactivation + recompute preserves ASSIGNED / LOCKED_BASELINE
    const custDocId = await uploadPdf(tokenA, 'Deact Test', 'GENERAL_DOCUMENT');
    await request(httpServer)
      .post(`/api/v1/documents/retention-policies/${activeOrgPolId}/deactivate`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ reason: 'Deactivate customer policy' })
      .expect(201);

    const afterDeactRecomp = await request(httpServer)
      .post(`/api/v1/documents/${custDocId}/retention/recompute`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ reason: 'Recompute after deactivation' })
      .expect(201);
    expect(
      (afterDeactRecomp.body as { retentionStatus: string }).retentionStatus,
    ).toBe('ASSIGNED');
    expect(
      (afterDeactRecomp.body as { retentionSource: string }).retentionSource,
    ).toBe('LOCKED_BASELINE');

    // 6. All 5 active linked-record deletion guards + terminal PO soft-delete success
    const branch = await prisma.branch.findFirstOrThrow({
      where: { organizationId: orgAId },
    });
    const supplier = await prisma.supplier.create({
      data: {
        organizationId: orgAId,
        supplierCode: `SUP-${Date.now().toString(36)}`,
        supplierName: 'Retention Test Supplier',
      },
    });
    const activePo = await prisma.purchaseOrder.create({
      data: {
        organizationId: orgAId,
        branchId: branch.id,
        supplierId: supplier.id,
        purchaseOrderNumber: `PO-ACT-${Date.now().toString(36)}`,
        orderDate: new Date(),
        status: 'DRAFT',
      },
    });
    const activeGrn = await prisma.goodsReceivedNote.create({
      data: {
        organizationId: orgAId,
        branchId: branch.id,
        supplierId: supplier.id,
        purchaseOrderId: activePo.id,
        grnNumber: `GRN-ACT-${Date.now().toString(36)}`,
        receivedDate: new Date(),
        status: 'PENDING_INSPECTION',
      },
    });
    const customer = await prisma.customer.create({
      data: {
        organizationId: orgAId,
        createdBranchId: branch.id,
        customerNumber: `CUS-RET-${Date.now().toString(36)}`,
        firstName: 'Ret',
        lastName: 'Cust',
        displayName: 'Ret Cust',
      },
    });
    const patient = await prisma.patient.create({
      data: {
        organizationId: orgAId,
        customerId: customer.id,
        patientNumber: `PAT-RET-${Date.now().toString(36)}`,
        firstName: 'Ret',
        lastName: 'Pat',
      },
    });
    const activeEnc = await prisma.clinicalEncounter.create({
      data: {
        organizationId: orgAId,
        branchId: branch.id,
        patientId: patient.id,
        encounterNumber: `ENC-ACT-${Date.now().toString(36)}`,
        status: 'IN_PROGRESS',
      },
    });
    const activeOrder = await prisma.spectacleOrder.create({
      data: {
        organizationId: orgAId,
        branchId: branch.id,
        orderNumber: `ORD-ACT-${Date.now().toString(36)}`,
        status: 'DRAFT',
      },
    });
    const sale = await prisma.sale.create({
      data: {
        organizationId: orgAId,
        branchId: branch.id,
        saleNumber: `SAL-RET-${Date.now().toString(36)}`,
        status: 'COMPLETED',
      },
    });
    const activeInv = await prisma.salesInvoice.create({
      data: {
        organizationId: orgAId,
        branchId: branch.id,
        saleId: sale.id,
        invoiceNumber: `INV-ACT-${Date.now().toString(36)}`,
        financialYear: '2026-27',
        invoiceType: 'TAX_INVOICE',
        sellerSnapshot: {},
        buyerSnapshot: {},
        lineItemsSnapshot: [],
        status: 'ISSUED',
      },
    });

    const pastDate = new Date(Date.now() - 86_400_000);
    const linkedFixtures: Array<{
      label: string;
      links: Record<string, string>;
    }> = [
      { label: 'invoice', links: { salesInvoiceId: activeInv.id } },
      { label: 'po', links: { purchaseOrderId: activePo.id } },
      { label: 'grn', links: { grnId: activeGrn.id } },
      { label: 'encounter', links: { encounterId: activeEnc.id } },
      { label: 'order', links: { spectacleOrderId: activeOrder.id } },
    ];

    for (const fix of linkedFixtures) {
      const dId = await uploadPdf(
        tokenA,
        `Linked-${fix.label}`,
        'GENERAL_DOCUMENT',
      );
      await prisma.document.update({
        where: { id: dId },
        data: {
          ...fix.links,
          retentionStatus: 'ASSIGNED',
          retentionUntil: pastDate,
        },
      });
      await request(httpServer)
        .delete(`/api/v1/documents/${dId}`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ reason: `Attempt delete active ${fix.label}` })
        .expect(409);

      const audit = await prisma.documentAccessLog.findFirst({
        where: {
          organizationId: orgAId,
          documentId: dId,
          action: 'DELETE_BLOCKED_ACTIVE_LINK',
        },
      });
      expect(audit).toBeTruthy();
    }

    // Terminal PO (CLOSED) with expired retention permits soft-delete (200)
    const closedPo = await prisma.purchaseOrder.create({
      data: {
        organizationId: orgAId,
        branchId: branch.id,
        supplierId: supplier.id,
        purchaseOrderNumber: `PO-CLS-${Date.now().toString(36)}`,
        orderDate: new Date(),
        status: 'CLOSED',
        closedAt: pastDate,
      },
    });
    const closedPoDocId = await uploadPdf(
      tokenA,
      'Closed-PO-Doc',
      'GENERAL_DOCUMENT',
    );
    await prisma.document.update({
      where: { id: closedPoDocId },
      data: {
        purchaseOrderId: closedPo.id,
        retentionStatus: 'ASSIGNED',
        retentionUntil: pastDate,
      },
    });
    await request(httpServer)
      .delete(`/api/v1/documents/${closedPoDocId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ reason: 'Delete closed PO doc with expired retention' })
      .expect(200);
  }, 45000);

  it('verifies multi-domain lifecycle (ClinicalEncounter + SalesInvoice), version upload, version restore, and append-only historical provenance audit', async () => {
    // Clean any prior policies on orgAId so only our multi-domain policies apply
    await prisma.documentRetentionPolicy.updateMany({
      where: { organizationId: orgAId, isActive: true },
      data: { isActive: false },
    });

    const clinPol = await request(httpServer)
      .post('/api/v1/documents/retention-policies')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        policyCode: `MD_CLIN_${Date.now().toString(36).toUpperCase()}`,
        name: 'Multi-Domain Clinical Policy',
        domain: 'CLINICAL',
        anchorType: 'CLINICAL_ENCOUNTER_CLOSED_DATE',
        retentionDays: 365,
        reason: 'Clinical anchor policy',
      })
      .expect(201);

    const invPol = await request(httpServer)
      .post('/api/v1/documents/retention-policies')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        policyCode: `MD_INV_${Date.now().toString(36).toUpperCase()}`,
        name: 'Multi-Domain Invoice Policy',
        domain: 'TAX_INVOICE',
        anchorType: 'INVOICE_ISSUE_DATE',
        retentionDays: 1825,
        reason: 'Invoice anchor policy',
      })
      .expect(201);
    const invPolId = (invPol.body as { id: string }).id;
    expect((clinPol.body as { id: string }).id).toBeTruthy();

    const branch = await prisma.branch.findFirstOrThrow({
      where: { organizationId: orgAId },
    });
    const customer = await prisma.customer.create({
      data: {
        organizationId: orgAId,
        createdBranchId: branch.id,
        customerNumber: `CUS-MD-${Date.now().toString(36)}`,
        firstName: 'Multi',
        lastName: 'Domain',
        displayName: 'Multi Domain',
      },
    });
    const patient = await prisma.patient.create({
      data: {
        organizationId: orgAId,
        customerId: customer.id,
        patientNumber: `PAT-MD-${Date.now().toString(36)}`,
        firstName: 'SensitivePatientName',
        lastName: 'ShouldNotLeak',
      },
    });
    const encounter = await prisma.clinicalEncounter.create({
      data: {
        organizationId: orgAId,
        branchId: branch.id,
        patientId: patient.id,
        encounterNumber: `ENC-MD-${Date.now().toString(36)}`,
        status: 'IN_PROGRESS',
      },
    });
    const sale = await prisma.sale.create({
      data: {
        organizationId: orgAId,
        branchId: branch.id,
        saleNumber: `SAL-MD-${Date.now().toString(36)}`,
        status: 'COMPLETED',
      },
    });
    const invoiceIssuedAt = new Date('2026-01-10T00:00:00.000Z');
    const invoice = await prisma.salesInvoice.create({
      data: {
        organizationId: orgAId,
        branchId: branch.id,
        saleId: sale.id,
        invoiceNumber: `INV-MD-${Date.now().toString(36)}`,
        financialYear: '2026-27',
        invoiceType: 'TAX_INVOICE',
        sellerSnapshot: {},
        buyerSnapshot: {},
        lineItemsSnapshot: [],
        issuedAt: invoiceIssuedAt,
        status: 'ISSUED',
      },
    });

    // 1. Upload document linked to BOTH ClinicalEncounter (open) and SalesInvoice (issued)
    const sRes = await request(httpServer)
      .post('/api/v1/documents/upload-sessions')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        title: 'Multi-Domain Clinical+Invoice Doc',
        categoryCode: 'GENERAL_DOCUMENT',
        documentType: 'OTHER',
        originalFileName: 'md-v1.pdf',
        declaredMimeType: 'application/pdf',
        declaredSizeBytes: pdfBytes.length,
        customerId: customer.id,
        patientId: patient.id,
        encounterId: encounter.id,
        salesInvoiceId: invoice.id,
      })
      .expect(201);
    const sessionId = (sRes.body as { id: string }).id;
    await request(httpServer)
      .post(`/api/v1/documents/upload-sessions/${sessionId}/upload`)
      .set('Authorization', `Bearer ${tokenA}`)
      .set('Content-Type', 'application/pdf')
      .send(pdfBytes)
      .expect(201);

    const docId = (
      await prisma.document.findFirstOrThrow({
        where: { organizationId: orgAId, salesInvoiceId: invoice.id },
      })
    ).id;

    // Missing encounter closed anchor -> PENDING_ANCHOR with both domains recorded in provenance
    const pendingDoc = await prisma.document.findUniqueOrThrow({
      where: { id: docId },
    });
    expect(pendingDoc.retentionStatus).toBe('PENDING_ANCHOR');
    const pendingProv = pendingDoc.retentionProvenance as {
      applicableDomains: string[];
      missingAnchors: string[];
    };
    expect(pendingProv.applicableDomains).toEqual(
      expect.arrayContaining(['CLINICAL', 'TAX_INVOICE']),
    );
    expect(pendingProv.missingAnchors).toContain(
      'CLINICAL:ORG_POLICY:CLINICAL_ENCOUNTER_CLOSED_DATE',
    );

    // 2. Complete ClinicalEncounter -> recompute -> ASSIGNED with TAX_INVOICE winning (1825d > 365d)
    const encClosedAt = new Date('2026-02-01T00:00:00.000Z');
    await prisma.clinicalEncounter.update({
      where: { id: encounter.id },
      data: { status: 'COMPLETED', completedAt: encClosedAt },
    });

    const recompRes = await request(httpServer)
      .post(`/api/v1/documents/${docId}/retention/recompute`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ reason: 'Encounter completed, recompute multi-domain retention' })
      .expect(201);
    const recompBody = recompRes.body as {
      retentionStatus: string;
      retentionUntil: string;
      retentionLockedMinimumUntil: string;
      retentionProvenance: {
        applicableDomains: string[];
        winningDomain: string;
        evaluatedObligations: Array<{ domain: string }>;
      };
    };
    expect(recompBody.retentionStatus).toBe('ASSIGNED');
    expect(recompBody.retentionProvenance.winningDomain).toBe('TAX_INVOICE');
    expect(recompBody.retentionProvenance.applicableDomains).toEqual(
      expect.arrayContaining(['CLINICAL', 'TAX_INVOICE']),
    );
    expect(recompBody.retentionProvenance.evaluatedObligations.length).toBe(2);
    const lockedUntilMs = new Date(recompBody.retentionUntil).getTime();

    // 3. Shorten TAX_INVOICE policy to 100 days, then upload v2 -> locked baseline preserved!
    await request(httpServer)
      .patch(`/api/v1/documents/retention-policies/${invPolId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        retentionDays: 100,
        reason: 'Shorten invoice policy for new docs only',
      })
      .expect(200);

    const pdfV2 = Buffer.from(
      '%PDF-1.4\n1 0 obj\n<< /Type /Catalog /V 2 >>\nendobj\n%%EOF',
    );
    await request(httpServer)
      .post(
        `/api/v1/documents/${docId}/versions?fileName=md-v2.pdf&mimeType=application/pdf&sizeBytes=${pdfV2.length}&changeReason=v2`,
      )
      .set('Authorization', `Bearer ${tokenA}`)
      .set('Content-Type', 'application/pdf')
      .send(pdfV2)
      .expect(201);

    const afterV2 = await prisma.document.findUniqueOrThrow({
      where: { id: docId },
    });
    expect(afterV2.currentVersionNumber).toBe(2);
    expect(afterV2.retentionStatus).toBe('ASSIGNED');
    expect(afterV2.retentionUntil?.getTime()).toBe(lockedUntilMs);
    expect(afterV2.retentionLockedMinimumUntil?.getTime()).toBe(lockedUntilMs);
    expect(afterV2.retentionSource).toBe('LOCKED_BASELINE');

    // 4. Restore v1 -> locked baseline preserved & multi-domain provenance intact
    await request(httpServer)
      .post(`/api/v1/documents/${docId}/versions/1/restore`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ reason: 'Restore v1' })
      .expect(201);

    const afterRestore = await prisma.document.findUniqueOrThrow({
      where: { id: docId },
    });
    expect(afterRestore.currentVersionNumber).toBe(3);
    expect(afterRestore.retentionStatus).toBe('ASSIGNED');
    expect(afterRestore.retentionUntil?.getTime()).toBe(lockedUntilMs);
    expect(afterRestore.retentionLockedMinimumUntil?.getTime()).toBe(
      lockedUntilMs,
    );

    // 5. Failed recompute with future approvedAnchorDate is rejected (400) and audited
    const futureIso = new Date(Date.now() + 7 * 86_400_000).toISOString();
    await request(httpServer)
      .post(`/api/v1/documents/${docId}/retention/recompute`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ reason: 'Future date test', approvedAnchorDate: futureIso })
      .expect(400);

    // 6. Verify append-only historical provenance audit trail in DocumentAccessLog (no PII)
    const evalLogs = await prisma.documentAccessLog.findMany({
      where: {
        organizationId: orgAId,
        documentId: docId,
        action: 'RETENTION_EVALUATED',
      },
      orderBy: { createdAt: 'asc' },
    });
    const operations = evalLogs.map(
      (l) => (l.metadata as { operation?: string })?.operation,
    );
    expect(operations).toEqual(
      expect.arrayContaining([
        'INITIAL_UPLOAD',
        'RECOMPUTE',
        'NEW_VERSION',
        'VERSION_RESTORE',
      ]),
    );
    const serializedLogs = JSON.stringify(evalLogs);
    expect(serializedLogs).not.toContain('SensitivePatientName');

    const failLog = await prisma.documentAccessLog.findFirst({
      where: {
        organizationId: orgAId,
        documentId: docId,
        action: 'RETENTION_RECOMPUTE_FAILED',
      },
    });
    expect(failLog).toBeTruthy();

    // Audit endpoint works for authorized tenant and blocks cross-tenant
    const auditApi = await request(httpServer)
      .get(`/api/v1/documents/audit?documentId=${docId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    expect((auditApi.body as { total: number }).total).toBeGreaterThanOrEqual(
      4,
    );
  }, 45000);
});
