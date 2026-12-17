import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { OPTICA_PERMISSIONS } from '@optica/shared';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/database/prisma.service';

type HttpServer = Parameters<typeof request>[0];

describe('Module 19 Phase 6.4.5.2.4 — Legal Hold Cases, Scoped Holds & Concurrency Protection (E2E)', () => {
  let app: INestApplication;
  let httpServer: HttpServer;
  let prisma: PrismaService;

  let orgAId = '';
  let orgBId = '';
  let branchAId = '';
  let tokenA = '';
  let tokenB = '';
  let viewOnlyTokenA = '';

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
    const suffix = Date.now().toString(36);

    const regA = await request(httpServer)
      .post('/api/v1/auth/register')
      .send({
        email: `lh-a-${suffix}@optica.in`,
        password: 'OwnerPass#2026Secure',
        firstName: 'Owner',
        lastName: 'LHA',
        organizationName: `LH Org A ${suffix}`,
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
    branchAId = (
      await prisma.branch.findFirstOrThrow({
        where: { organizationId: orgAId },
      })
    ).id;

    const regB = await request(httpServer)
      .post('/api/v1/auth/register')
      .send({
        email: `lh-b-${suffix}@optica.in`,
        password: 'OwnerPass#2026Secure',
        firstName: 'Owner',
        lastName: 'LHB',
        organizationName: `LH Org B ${suffix}`,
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

    // Create a staff user with ONLY DOCUMENTS_VIEW & DOCUMENTS_LEGAL_HOLD_VIEW (no manage/release)
    const viewRole = await prisma.role.create({
      data: {
        organizationId: orgAId,
        code: `LH_VIEW_${suffix}`,
        name: 'Legal Hold Viewer',
        scope: 'ORGANIZATION',
      },
    });
    await prisma.rolePermission.createMany({
      data: [
        OPTICA_PERMISSIONS.DOCUMENTS_VIEW,
        OPTICA_PERMISSIONS.DOCUMENTS_LEGAL_HOLD_VIEW,
      ].map((permissionKey) => ({ roleId: viewRole.id, permissionKey })),
    });
    const invRes = await request(httpServer)
      .post('/api/v1/auth/invitations')
      .set('Authorization', `Bearer ${tokenA}`)
      .set('x-organization-id', orgAId)
      .send({
        email: `lh-viewer-${suffix}@optica.in`,
        roleId: viewRole.id,
        branchIds: [branchAId],
      })
      .expect(201);
    const invToken =
      (invRes.body as { data?: { token?: string }; token?: string }).data
        ?.token ??
      (invRes.body as { token?: string }).token ??
      '';
    const acceptRes = await request(httpServer)
      .post('/api/v1/auth/invitations/accept')
      .send({
        token: invToken,
        firstName: 'Viewer',
        lastName: 'LHA',
        password: 'ViewerPass#2026Secure',
      })
      .expect(200);
    viewOnlyTokenA =
      (
        acceptRes.body as {
          data?: { accessToken?: string };
          accessToken?: string;
        }
      ).data?.accessToken ??
      (acceptRes.body as { accessToken?: string }).accessToken ??
      '';
    if (!viewOnlyTokenA) {
      const loginView = await request(httpServer)
        .post('/api/v1/auth/login')
        .send({
          email: `lh-viewer-${suffix}@optica.in`,
          password: 'ViewerPass#2026Secure',
        })
        .expect(200);
      viewOnlyTokenA =
        (
          loginView.body as {
            data?: { accessToken: string };
            accessToken?: string;
          }
        ).data?.accessToken ??
        (loginView.body as { accessToken?: string }).accessToken ??
        '';
    }
  }, 30000);

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  async function createDeletableDoc(
    token: string,
    orgId: string,
    label: string,
    links?: {
      customerId?: string;
      patientId?: string;
      salesInvoiceId?: string;
    },
  ): Promise<string> {
    const sRes = await request(httpServer)
      .post('/api/v1/documents/upload-sessions')
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: label,
        categoryCode: 'GENERAL_DOCUMENT',
        documentType: 'OTHER',
        originalFileName: `${label}.pdf`,
        declaredMimeType: 'application/pdf',
        declaredSizeBytes: pdfBytes.length,
        ...(links?.customerId ? { customerId: links.customerId } : {}),
        ...(links?.patientId ? { patientId: links.patientId } : {}),
        ...(links?.salesInvoiceId
          ? { salesInvoiceId: links.salesInvoiceId }
          : {}),
      })
      .expect(201);
    const sessionId = (sRes.body as { id: string }).id;
    const upRes = await request(httpServer)
      .post(`/api/v1/documents/upload-sessions/${sessionId}/upload`)
      .set('Authorization', `Bearer ${token}`)
      .set('Content-Type', 'application/pdf')
      .send(pdfBytes)
      .expect(201);
    const docId = (upRes.body as { documentId: string }).documentId;

    // Assign expired retention so only legal-hold status governs soft-delete eligibility
    await prisma.document.update({
      where: { id: docId, organizationId: orgId },
      data: {
        retentionStatus: 'ASSIGNED',
        retentionUntil: new Date(Date.now() - 86_400_000),
      },
    });
    return docId;
  }

  it('supports DOCUMENT, CUSTOMER, PATIENT, INVOICE, and ORGANIZATION scoped holds, overlapping holds, immutability, authorization, and retention/version preservation', async () => {
    const suffix = Date.now().toString(36);
    const customer = await prisma.customer.create({
      data: {
        organizationId: orgAId,
        createdBranchId: branchAId,
        customerNumber: `CUS-LH-${suffix}`,
        firstName: 'Hold',
        lastName: 'Cust',
        displayName: 'Hold Cust',
      },
    });
    const patient = await prisma.patient.create({
      data: {
        organizationId: orgAId,
        customerId: customer.id,
        patientNumber: `PAT-LH-${suffix}`,
        firstName: 'Hold',
        lastName: 'Patient',
      },
    });
    const sale = await prisma.sale.create({
      data: {
        organizationId: orgAId,
        branchId: branchAId,
        saleNumber: `SAL-LH-${suffix}`,
        status: 'COMPLETED',
      },
    });
    const invoice = await prisma.salesInvoice.create({
      data: {
        organizationId: orgAId,
        branchId: branchAId,
        saleId: sale.id,
        invoiceNumber: `INV-LH-${suffix}`,
        financialYear: '2026-27',
        invoiceType: 'TAX_INVOICE',
        sellerSnapshot: {},
        buyerSnapshot: {},
        lineItemsSnapshot: [],
        status: 'CANCELLED',
      },
    });

    // 1. Authorization: view-only user cannot place hold (403); cross-tenant target rejected (404)
    const doc1 = await createDeletableDoc(tokenA, orgAId, 'lh-doc1', {
      customerId: customer.id,
      patientId: patient.id,
      salesInvoiceId: invoice.id,
    });

    await request(httpServer)
      .post('/api/v1/documents/legal-holds')
      .set('Authorization', `Bearer ${viewOnlyTokenA}`)
      .send({
        scopeType: 'DOCUMENT',
        targetId: doc1,
        reason: 'Unauthorized place attempt',
      })
      .expect(403);

    await request(httpServer)
      .post('/api/v1/documents/legal-holds')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({
        scopeType: 'DOCUMENT',
        targetId: doc1,
        reason: 'Cross-tenant hold attempt',
      })
      .expect(404);
    expect(orgBId).toBeTruthy();

    // 2. Place DOCUMENT hold -> extend -> release requires reason -> delete succeeds only after all holds released
    const docHoldRes = await request(httpServer)
      .post('/api/v1/documents/legal-holds')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        scopeType: 'DOCUMENT',
        targetId: doc1,
        reason: 'Initial document litigation hold',
        referenceNumber: 'CASE-001',
      })
      .expect(201);
    const docHoldId = (docHoldRes.body as { id: string }).id;

    await request(httpServer)
      .post(`/api/v1/documents/legal-holds/${docHoldId}/extend`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        reason: 'Extended for appellate review',
        referenceNumber: 'CASE-001-EXT',
      })
      .expect(201);

    // Retention recomputation and new version / restore preserve hold coverage
    await request(httpServer)
      .post(`/api/v1/documents/${doc1}/retention/recompute`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ reason: 'Recompute under hold' })
      .expect(201);
    const pdfV2 = Buffer.from(
      '%PDF-1.4\n1 0 obj\n<< /Type /Catalog /V 2 >>\nendobj\n%%EOF',
    );
    await request(httpServer)
      .post(
        `/api/v1/documents/${doc1}/versions?fileName=lh-v2.pdf&mimeType=application/pdf&sizeBytes=${pdfV2.length}&changeReason=v2`,
      )
      .set('Authorization', `Bearer ${tokenA}`)
      .set('Content-Type', 'application/pdf')
      .send(pdfV2)
      .expect(201);
    await request(httpServer)
      .post(`/api/v1/documents/${doc1}/versions/1/restore`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ reason: 'Restore v1 under hold' })
      .expect(201);

    const docAfterVersion = await prisma.document.findUniqueOrThrow({
      where: { id: doc1 },
    });
    expect(docAfterVersion.legalHold).toBe(true);

    // Re-set expired retention after version/restore so only hold blocks delete
    await prisma.document.update({
      where: { id: doc1 },
      data: {
        retentionStatus: 'ASSIGNED',
        retentionUntil: new Date(Date.now() - 86_400_000),
      },
    });

    await request(httpServer)
      .delete(`/api/v1/documents/${doc1}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ reason: 'Blocked by active hold' })
      .expect(409);

    // 3. Overlapping PATIENT + CUSTOMER + INVOICE holds
    const patHoldRes = await request(httpServer)
      .post('/api/v1/documents/legal-holds')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        scopeType: 'PATIENT',
        targetId: patient.id,
        reason: 'Patient-wide clinical hold',
      })
      .expect(201);
    const patHoldId = (patHoldRes.body as { id: string }).id;

    const custHoldRes = await request(httpServer)
      .post('/api/v1/documents/legal-holds')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        scopeType: 'CUSTOMER',
        targetId: customer.id,
        reason: 'Customer-wide hold',
      })
      .expect(201);
    const custHoldId = (custHoldRes.body as { id: string }).id;

    const invHoldRes = await request(httpServer)
      .post('/api/v1/documents/legal-holds')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        scopeType: 'INVOICE',
        targetId: invoice.id,
        reason: 'Invoice audit hold',
      })
      .expect(201);
    const invHoldId = (invHoldRes.body as { id: string }).id;

    // Newly uploaded document attached to held customer/patient is automatically covered
    const newHeldDocId = await createDeletableDoc(
      tokenA,
      orgAId,
      'lh-new-covered',
      { customerId: customer.id, patientId: patient.id },
    );
    const newHeldDoc = await prisma.document.findUniqueOrThrow({
      where: { id: newHeldDocId },
    });
    expect(newHeldDoc.legalHold).toBe(true);
    await request(httpServer)
      .delete(`/api/v1/documents/${newHeldDocId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ reason: 'Blocked by existing customer/patient hold' })
      .expect(409);

    // Release without valid reason rejected (400)
    await request(httpServer)
      .post(`/api/v1/documents/legal-holds/${docHoldId}/release`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ reason: '' })
      .expect(400);

    // Release DOCUMENT hold -> overlapping PATIENT/CUSTOMER/INVOICE holds keep doc1 protected!
    await request(httpServer)
      .post(`/api/v1/documents/legal-holds/${docHoldId}/release`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ reason: 'Document-level hold lifted' })
      .expect(201);

    const doc1StillHeld = await prisma.document.findUniqueOrThrow({
      where: { id: doc1 },
    });
    expect(doc1StillHeld.legalHold).toBe(true);
    await request(httpServer)
      .delete(`/api/v1/documents/${doc1}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ reason: 'Still blocked by overlapping holds' })
      .expect(409);

    // Verify immutable LegalHoldEvent history & DB-level trigger blocks UPDATE/DELETE
    const eventsRes = await request(httpServer)
      .get(`/api/v1/documents/legal-holds/${docHoldId}/events`)
      .set('Authorization', `Bearer ${viewOnlyTokenA}`)
      .expect(200);
    const actions = (eventsRes.body as Array<{ action: string }>).map(
      (e) => e.action,
    );
    expect(actions).toEqual(['PLACED', 'EXTENDED', 'RELEASED']);

    const firstEventId = (eventsRes.body as Array<{ id: string }>)[0].id;
    await expect(
      prisma.$executeRaw`UPDATE legal_hold_events SET reason = 'tampered' WHERE id = ${firstEventId}::uuid`,
    ).rejects.toThrow();
    await expect(
      prisma.$executeRaw`DELETE FROM legal_hold_events WHERE id = ${firstEventId}::uuid`,
    ).rejects.toThrow();

    // Release remaining holds -> doc1 becomes eligible for soft-delete (200)
    for (const hId of [patHoldId, custHoldId, invHoldId]) {
      await request(httpServer)
        .post(`/api/v1/documents/legal-holds/${hId}/release`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ reason: 'All holds concluded' })
        .expect(201);
    }

    await request(httpServer)
      .delete(`/api/v1/documents/${doc1}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ reason: 'All holds released and retention expired' })
      .expect(200);
  }, 45000);

  it('serializes concurrent Patient/Customer/Organization holds vs soft-delete, overlapping holds, and concurrent releases without races or deadlocks', async () => {
    const suffix = Date.now().toString(36);
    const customer = await prisma.customer.create({
      data: {
        organizationId: orgAId,
        createdBranchId: branchAId,
        customerNumber: `CUS-CONC-${suffix}`,
        firstName: 'Conc',
        lastName: 'Cust',
        displayName: 'Conc Cust',
      },
    });
    const patient = await prisma.patient.create({
      data: {
        organizationId: orgAId,
        customerId: customer.id,
        patientNumber: `PAT-CONC-${suffix}`,
        firstName: 'Conc',
        lastName: 'Pat',
      },
    });

    // 1. Patient-wide hold vs document deletion
    const patDocId = await createDeletableDoc(tokenA, orgAId, 'conc-pat', {
      customerId: customer.id,
      patientId: patient.id,
    });
    const [patHoldRes, patDelRes] = await Promise.all([
      request(httpServer)
        .post('/api/v1/documents/legal-holds')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          scopeType: 'PATIENT',
          targetId: patient.id,
          reason: 'Concurrent patient hold',
        }),
      request(httpServer)
        .delete(`/api/v1/documents/${patDocId}`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ reason: 'Concurrent delete vs patient hold' }),
    ]);
    expect(patHoldRes.status).toBe(201);
    expect([200, 409]).toContain(patDelRes.status);
    // Invariant: if hold won first, delete was 409 and doc is not deleted; if delete won first, doc is DELETED. Never both unheld-deleted & held-active!
    const patDocAfter = await prisma.document.findUniqueOrThrow({
      where: { id: patDocId },
    });
    if (patDelRes.status === 409) {
      expect(patDocAfter.status).not.toBe('DELETED');
      expect(patDocAfter.legalHold).toBe(true);
    }
    await request(httpServer)
      .post(
        `/api/v1/documents/legal-holds/${(patHoldRes.body as { id: string }).id}/release`,
      )
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ reason: 'Cleanup patient hold' })
      .expect(201);

    // 2. Customer-wide hold vs document deletion
    const custDocId = await createDeletableDoc(tokenA, orgAId, 'conc-cust', {
      customerId: customer.id,
    });
    const [custHoldRes, custDelRes] = await Promise.all([
      request(httpServer)
        .post('/api/v1/documents/legal-holds')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          scopeType: 'CUSTOMER',
          targetId: customer.id,
          reason: 'Concurrent customer hold',
        }),
      request(httpServer)
        .delete(`/api/v1/documents/${custDocId}`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ reason: 'Concurrent delete vs customer hold' }),
    ]);
    expect(custHoldRes.status).toBe(201);
    expect([200, 409]).toContain(custDelRes.status);

    // 3. Two concurrent release requests on the same hold -> exactly one 201 and one 409 Conflict
    const custHoldId = (custHoldRes.body as { id: string }).id;
    const [rel1, rel2] = await Promise.all([
      request(httpServer)
        .post(`/api/v1/documents/legal-holds/${custHoldId}/release`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ reason: 'Concurrent release 1' }),
      request(httpServer)
        .post(`/api/v1/documents/legal-holds/${custHoldId}/release`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ reason: 'Concurrent release 2' }),
    ]);
    expect([rel1.status, rel2.status].sort()).toEqual([201, 409]);

    // 4. Organization-wide hold vs document deletion + concurrent overlapping holds
    const orgDocId = await createDeletableDoc(tokenA, orgAId, 'conc-org');
    const [orgHold1, orgHold2, orgDelRes] = await Promise.all([
      request(httpServer)
        .post('/api/v1/documents/legal-holds')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          scopeType: 'ORGANIZATION',
          reason: 'Concurrent org hold 1',
        }),
      request(httpServer)
        .post('/api/v1/documents/legal-holds')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          scopeType: 'DOCUMENT',
          targetId: orgDocId,
          reason: 'Concurrent doc hold 2',
        }),
      request(httpServer)
        .delete(`/api/v1/documents/${orgDocId}`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ reason: 'Concurrent delete vs org hold' }),
    ]);
    expect(orgHold1.status).toBe(201);
    expect(orgHold2.status).toBe(201);
    expect([200, 409]).toContain(orgDelRes.status);

    // Cleanup org & doc holds
    await request(httpServer)
      .post(
        `/api/v1/documents/legal-holds/${(orgHold1.body as { id: string }).id}/release`,
      )
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ reason: 'Cleanup org hold' })
      .expect(201);
    await request(httpServer)
      .post(
        `/api/v1/documents/legal-holds/${(orgHold2.body as { id: string }).id}/release`,
      )
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ reason: 'Cleanup doc hold' })
      .expect(201);
  }, 45000);
});
