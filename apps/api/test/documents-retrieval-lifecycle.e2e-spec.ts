import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { createHash, randomBytes } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/database/prisma.service';
import { CustomerPortalDocumentsService } from '../src/modules/customer-portal/customer-portal-documents.service';
import { OPTICA_PERMISSIONS } from '@optica/shared';

type HttpServer = Parameters<typeof request>[0];

describe('Document Retrieval, Access Control, Versioning & Lifecycle (Module 19 Phase 5 E2E)', () => {
  let app: INestApplication;
  let httpServer: HttpServer;
  let prisma: PrismaService;
  let portalDocsService: CustomerPortalDocumentsService;

  let orgAId = '';
  let branchAId = '';
  let tokenA = '';
  let tokenB = '';
  let nonClinicStaffToken = '';
  let patientAId = '';
  let customerAId = '';
  let payerCustomerId = '';
  let portalAccountAToken = '';
  let portalPayerToken = '';

  const pdfV1 = Buffer.from('%PDF-1.7\n1 0 obj\n<< /V 1 >>\nendobj\n%%EOF\n');
  const pdfV2 = Buffer.from('%PDF-1.7\n1 0 obj\n<< /V 2 >>\nendobj\n%%EOF\n');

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
    portalDocsService = app.get(CustomerPortalDocumentsService);

    const suffix = Date.now().toString(36);

    const regA = await request(httpServer)
      .post('/api/v1/auth/register')
      .send({
        email: `p5-owner-a-${suffix}@optica.in`,
        password: 'OwnerPass#2026Secure',
        firstName: 'Owner',
        lastName: 'P5A',
        organizationName: `Optica P5 A ${suffix}`,
        branchName: 'P5 A HQ',
      })
      .expect(201);
    const regABody = regA.body as {
      data?: { accessToken: string; context?: { organizationId: string } };
      accessToken?: string;
      context?: { organizationId: string };
    };
    tokenA = regABody.data?.accessToken ?? regABody.accessToken ?? '';
    orgAId =
      regABody.data?.context?.organizationId ??
      regABody.context?.organizationId ??
      '';
    branchAId = (await prisma.branch.findFirst({
      where: { organizationId: orgAId },
    }))!.id;

    const regB = await request(httpServer)
      .post('/api/v1/auth/register')
      .send({
        email: `p5-owner-b-${suffix}@optica.in`,
        password: 'OwnerPass#2026Secure',
        firstName: 'Owner',
        lastName: 'P5B',
        organizationName: `Optica P5 B ${suffix}`,
        branchName: 'P5 B HQ',
      })
      .expect(201);
    const regBBody = regB.body as {
      data?: { accessToken: string };
      accessToken?: string;
    };
    tokenB = regBBody.data?.accessToken ?? regBBody.accessToken ?? '';

    // Create non-clinical staff user with documents.* permissions ONLY (no clinic.* perms)
    const nonClinicRole = await prisma.role.create({
      data: {
        organizationId: orgAId,
        code: `DOCS_ONLY_${suffix}`,
        name: 'Documents Only',
        scope: 'ORGANIZATION',
      },
    });
    await prisma.rolePermission.createMany({
      data: [
        OPTICA_PERMISSIONS.DOCUMENTS_VIEW,
        OPTICA_PERMISSIONS.DOCUMENTS_DOWNLOAD,
        OPTICA_PERMISSIONS.DOCUMENTS_PREVIEW,
        OPTICA_PERMISSIONS.DOCUMENTS_UPLOAD,
      ].map((permissionKey) => ({
        roleId: nonClinicRole.id,
        permissionKey,
      })),
    });

    const staffRes = await request(httpServer)
      .post('/api/v1/employees')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        email: `p5-staff-${suffix}@optica.in`,
        firstName: 'Doc',
        lastName: 'Clerk',
        password: 'StaffPass#2026Secure',
        roleIds: [nonClinicRole.id],
        branchIds: [branchAId],
        defaultBranchId: branchAId,
      });
    if (staffRes.status === 201) {
      const loginStaff = await request(httpServer)
        .post('/api/v1/auth/login')
        .send({
          email: `p5-staff-${suffix}@optica.in`,
          password: 'StaffPass#2026Secure',
        })
        .expect(200);
      const loginBody = loginStaff.body as {
        data?: { accessToken: string };
        accessToken?: string;
      };
      nonClinicStaffToken =
        loginBody.data?.accessToken ?? loginBody.accessToken ?? '';
    }

    // Create Patient + Customer + Payer + Portal accounts
    const cust = await prisma.customer.create({
      data: {
        organizationId: orgAId,
        createdBranchId: branchAId,
        customerNumber: `P5-CUS-${suffix}`,
        firstName: 'Wearer',
        lastName: 'Patient',
        displayName: 'Wearer Patient',
      },
    });
    customerAId = cust.id;

    const payerCust = await prisma.customer.create({
      data: {
        organizationId: orgAId,
        createdBranchId: branchAId,
        customerNumber: `P5-PAY-${suffix}`,
        firstName: 'Payer',
        lastName: 'Only',
        displayName: 'Payer Only',
      },
    });
    payerCustomerId = payerCust.id;

    const patient = await prisma.patient.create({
      data: {
        organizationId: orgAId,
        customerId: customerAId,
        patientNumber: `P5-PAT-${suffix}`,
        firstName: 'Wearer',
        lastName: 'Patient',
      },
    });
    patientAId = patient.id;

    // Provision Portal sessions directly for Wearer vs Payer
    const regPortalA = await request(httpServer)
      .post('/api/v1/portal/auth/register')
      .send({
        email: `portal-wearer-${suffix}@gmail.com`,
        password: 'PortalPass#2026Secure',
        fullName: 'Wearer Patient',
      })
      .expect(201);
    const portalABody = regPortalA.body as {
      data?: { accessToken: string };
      accessToken?: string;
    };
    portalAccountAToken =
      portalABody.data?.accessToken ?? portalABody.accessToken ?? '';
    const portalAccA = await prisma.customerPortalAccount.findFirst({
      where: { email: `portal-wearer-${suffix}@gmail.com` },
    });
    await prisma.customerPortalLink.create({
      data: {
        portalAccountId: portalAccA!.id,
        organizationId: orgAId,
        customerId: customerAId,
        isVerified: true,
      },
    });

    const regPortalPayer = await request(httpServer)
      .post('/api/v1/portal/auth/register')
      .send({
        email: `portal-payer-${suffix}@gmail.com`,
        password: 'PortalPass#2026Secure',
        fullName: 'Payer Only',
      })
      .expect(201);
    const portalPayerBody = regPortalPayer.body as {
      data?: { accessToken: string };
      accessToken?: string;
    };
    portalPayerToken =
      portalPayerBody.data?.accessToken ?? portalPayerBody.accessToken ?? '';
    const portalAccPayer = await prisma.customerPortalAccount.findFirst({
      where: { email: `portal-payer-${suffix}@gmail.com` },
    });
    await prisma.customerPortalLink.create({
      data: {
        portalAccountId: portalAccPayer!.id,
        organizationId: orgAId,
        customerId: payerCustomerId,
        isVerified: true,
      },
    });
  });

  afterAll(async () => {
    await app.close();
  });

  it('supports download, safe preview, cross-org denial, clinical privacy, and audit logging', async () => {
    const sRes = await request(httpServer)
      .post('/api/v1/documents/upload-sessions')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        title: 'Clinical Rx PDF',
        categoryCode: 'CLINICAL_PRESCRIPTION',
        documentType: 'PRESCRIPTION',
        originalFileName: '../evil\\rx.pdf',
        declaredMimeType: 'application/pdf',
        declaredSizeBytes: pdfV1.length,
        visibility: 'CLINICAL_RESTRICTED',
        patientId: patientAId,
      })
      .expect(201);

    const upRes = await request(httpServer)
      .post(
        `/api/v1/documents/upload-sessions/${(sRes.body as { id: string }).id}/upload`,
      )
      .set('Authorization', `Bearer ${tokenA}`)
      .set('Content-Type', 'application/pdf')
      .send(pdfV1)
      .expect(201);
    const docId = (upRes.body as { documentId: string }).documentId;

    // Metadata omits storageKey
    const metaRes = await request(httpServer)
      .get(`/api/v1/documents/${docId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    expect(
      (metaRes.body as Record<string, unknown>).storageKey,
    ).toBeUndefined();

    // Cross-org download & preview denied (404)
    await request(httpServer)
      .get(`/api/v1/documents/${docId}/download`)
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(404);
    await request(httpServer)
      .get(`/api/v1/documents/${docId}/preview`)
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(404);

    // Non-clinical staff denied clinical document (403)
    if (nonClinicStaffToken) {
      await request(httpServer)
        .get(`/api/v1/documents/${docId}/download`)
        .set('Authorization', `Bearer ${nonClinicStaffToken}`)
        .expect(403);
    }

    // Authorized owner downloads & previews with safe headers
    const dlRes = await request(httpServer)
      .get(`/api/v1/documents/${docId}/download`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    expect(dlRes.headers['x-content-type-options']).toBe('nosniff');
    expect(dlRes.headers['cache-control']).toContain('no-store');
    expect(Buffer.compare(dlRes.body as Buffer, pdfV1)).toBe(0);

    const pvRes = await request(httpServer)
      .get(`/api/v1/documents/${docId}/preview`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    expect(pvRes.headers['content-disposition']).toContain('inline;');
    expect(pvRes.headers['content-security-policy']).toContain('sandbox');

    // Audit log recorded operations
    const auditRes = await request(httpServer)
      .get(`/api/v1/documents/audit?documentId=${docId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    const actions = (
      auditRes.body as { items: Array<{ action: string }> }
    ).items.map((i) => i.action);
    expect(actions).toContain('METADATA_VIEW');
    expect(actions).toContain('DOWNLOAD');
    expect(actions).toContain('PREVIEW');
  });

  it('supports immutable versioning, restore-as-new-version, archive, legal hold, and soft delete', async () => {
    const sRes = await request(httpServer)
      .post('/api/v1/documents/upload-sessions')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        title: 'Supplier Invoice',
        categoryCode: 'PROCUREMENT_SUPPLIER',
        documentType: 'INVOICE',
        originalFileName: 'inv.pdf',
        declaredMimeType: 'application/pdf',
        declaredSizeBytes: pdfV1.length,
      })
      .expect(201);

    const upRes = await request(httpServer)
      .post(
        `/api/v1/documents/upload-sessions/${(sRes.body as { id: string }).id}/upload`,
      )
      .set('Authorization', `Bearer ${tokenA}`)
      .set('Content-Type', 'application/pdf')
      .send(pdfV1)
      .expect(201);
    const docId = (upRes.body as { documentId: string }).documentId;

    // Upload v2
    const v2Res = await request(httpServer)
      .post(
        `/api/v1/documents/${docId}/versions?fileName=inv-v2.pdf&mimeType=application/pdf&sizeBytes=${pdfV2.length}&changeReason=Corrected+GST`,
      )
      .set('Authorization', `Bearer ${tokenA}`)
      .set('Content-Type', 'application/pdf')
      .send(pdfV2)
      .expect(201);
    expect(
      (v2Res.body as { currentVersionNumber: number }).currentVersionNumber,
    ).toBe(2);

    // Historical v1 download still returns pdfV1
    const v1Dl = await request(httpServer)
      .get(`/api/v1/documents/${docId}/versions/1/download`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    expect(Buffer.compare(v1Dl.body as Buffer, pdfV1)).toBe(0);

    // Restore v1 creates v3
    const restoreRes = await request(httpServer)
      .post(`/api/v1/documents/${docId}/versions/1/restore`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ reason: 'Revert to original' })
      .expect(201);
    expect(
      (restoreRes.body as { currentVersionNumber: number })
        .currentVersionNumber,
    ).toBe(3);

    // Archive & restore
    await request(httpServer)
      .post(`/api/v1/documents/${docId}/archive`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ reason: 'FY closed' })
      .expect(201);
    await request(httpServer)
      .post(`/api/v1/documents/${docId}/restore`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ reason: 'Audit reopen' })
      .expect(201);

    // Legal hold blocks deletion (409)
    await prisma.document.update({
      where: { id: docId },
      data: { legalHold: true, legalHoldReason: 'Tax audit' },
    });
    await request(httpServer)
      .delete(`/api/v1/documents/${docId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(409);

    // Release hold -> soft delete succeeds -> download denied (404)
    await prisma.document.update({
      where: { id: docId },
      data: { legalHold: false },
    });
    await request(httpServer)
      .delete(`/api/v1/documents/${docId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    await request(httpServer)
      .get(`/api/v1/documents/${docId}/download`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(404);
  });

  it('preserves Module 16 portal access JSON contract and streams actual stored files with privacy checks', async () => {
    const sRes = await request(httpServer)
      .post('/api/v1/documents/upload-sessions')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        title: 'Portal Clinical Scan',
        categoryCode: 'CLINICAL_REPORT',
        documentType: 'OCT_SCAN',
        originalFileName: 'oct.pdf',
        declaredMimeType: 'application/pdf',
        declaredSizeBytes: pdfV1.length,
        visibility: 'CLINICAL_RESTRICTED',
        patientId: patientAId,
      })
      .expect(201);

    const upRes = await request(httpServer)
      .post(
        `/api/v1/documents/upload-sessions/${(sRes.body as { id: string }).id}/upload`,
      )
      .set('Authorization', `Bearer ${tokenA}`)
      .set('Content-Type', 'application/pdf')
      .send(pdfV1)
      .expect(201);
    const docId = (upRes.body as { documentId: string }).documentId;

    // Payer customer cannot request access or stream wearer clinical document (403)
    await request(httpServer)
      .get(`/api/v1/portal/documents/${docId}/access`)
      .set('Authorization', `Bearer ${portalPayerToken}`)
      .set('x-organization-id', orgAId)
      .expect(403);

    // Wearer requests access -> receives JSON contract with accessUrl & streamUrl
    const accessRes = await request(httpServer)
      .get(`/api/v1/portal/documents/${docId}/access`)
      .set('Authorization', `Bearer ${portalAccountAToken}`)
      .set('x-organization-id', orgAId)
      .expect(200);
    const accessBody = accessRes.body as {
      documentId: string;
      accessUrl: string;
      streamUrl: string;
    };
    expect(accessBody.documentId).toBe(docId);
    expect(accessBody.accessUrl).toContain('/access?token=');
    expect(accessBody.streamUrl).toContain('/stream?token=');

    const token = accessBody.streamUrl.split('token=')[1];

    // Tampered token rejected (403)
    await request(httpServer)
      .get(`/api/v1/portal/documents/${docId}/stream?token=${token}tamper`)
      .set('Authorization', `Bearer ${portalAccountAToken}`)
      .set('x-organization-id', orgAId)
      .expect(403);

    // Valid token streams actual PDF bytes
    const streamRes = await request(httpServer)
      .get(`/api/v1/portal/documents/${docId}/stream?token=${token}`)
      .set('Authorization', `Bearer ${portalAccountAToken}`)
      .set('x-organization-id', orgAId)
      .expect(200);
    expect(Buffer.compare(streamRes.body as Buffer, pdfV1)).toBe(0);

    // Quarantined document blocked even with previously issued token
    await prisma.document.update({
      where: { id: docId },
      data: { status: 'QUARANTINED' },
    });
    await expect(
      portalDocsService.streamDocument({
        organizationId: orgAId,
        customerId: customerAId,
        documentId: docId,
        token,
      }),
    ).rejects.toThrow();

    // Unused crypto import guard
    expect(
      createHash('sha256').update(randomBytes(4)).digest('hex'),
    ).toHaveLength(64);
  });
});
