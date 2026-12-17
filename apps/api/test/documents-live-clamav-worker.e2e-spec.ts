import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { createHash, randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/database/prisma.service';
import { CustomerPortalDocumentsService } from '../src/modules/customer-portal/customer-portal-documents.service';
import { QUEUE_NAMES } from '../src/infrastructure/queue/queue.constants';
import { QueueRegistryService } from '../src/infrastructure/queue/queue-registry.service';
import { MalwareScanService } from '../src/modules/documents/scanning/malware-scan.service';
import { ScanBackfillService } from '../src/modules/documents/scanning/scan-backfill.service';
import { DocumentStorageService } from '../src/modules/documents/storage/storage.service';

type HttpServer = Parameters<typeof request>[0];

const runLiveClamav = process.env.RUN_LIVE_CLAMAV_E2E === 'true';
const describeLive = runLiveClamav ? describe : describe.skip;

const EICAR_BYTES = Buffer.from(
  'X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*',
);

describeLive(
  'Module 19 Phase 6.4.5.1.1 — Live ClamAV + BullMQ DocumentOperationsProcessor Acceptance (E2E)',
  () => {
    let app: INestApplication;
    let httpServer: HttpServer;
    let prisma: PrismaService;
    let malwareScanService: MalwareScanService;
    let backfillService: ScanBackfillService;
    let storageService: DocumentStorageService;
    let portalDocsService: CustomerPortalDocumentsService;
    let queueRegistry: QueueRegistryService;

    let orgId: string;
    let branchId: string;
    let ownerToken: string;
    let customerId: string;
    let portalToken: string;

    const cleanPdf = Buffer.from(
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
          forbidNonWhitelisted: true,
          transform: true,
        }),
      );
      await app.init();

      httpServer = app.getHttpServer() as HttpServer;
      prisma = app.get(PrismaService);
      malwareScanService = app.get(MalwareScanService);
      backfillService = app.get(ScanBackfillService);
      storageService = app.get(DocumentStorageService);
      portalDocsService = app.get(CustomerPortalDocumentsService);
      queueRegistry = app.get(QueueRegistryService);

      const suffix = `${Date.now().toString(36)}-liveclam`;
      const regRes = await request(httpServer)
        .post('/api/v1/auth/register')
        .send({
          email: `live-clam-${suffix}@optica.test`,
          password: 'Password123!',
          firstName: 'Live',
          lastName: 'Clam',
          organizationName: `Live Clam Clinic ${suffix}`,
          branchName: 'Main Branch',
        })
        .expect(201);

      const regBody = regRes.body as {
        data?: {
          accessToken?: string;
          context?: { organizationId: string; activeBranchId?: string };
        };
        accessToken?: string;
        context?: { organizationId: string; activeBranchId?: string };
      };
      orgId =
        regBody.data?.context?.organizationId ??
        regBody.context?.organizationId ??
        '';
      branchId =
        regBody.data?.context?.activeBranchId ??
        regBody.context?.activeBranchId ??
        '';
      ownerToken = regBody.data?.accessToken ?? regBody.accessToken ?? '';

      const cust = await prisma.customer.create({
        data: {
          organizationId: orgId,
          createdBranchId: branchId,
          customerNumber: `LC-CUS-${suffix}`,
          firstName: 'Live',
          lastName: 'Portal',
          displayName: 'Live Portal',
        },
      });
      customerId = cust.id;

      const regPortal = await request(httpServer)
        .post('/api/v1/portal/auth/register')
        .send({
          email: `portal-liveclam-${suffix}@optica.test`,
          password: 'PortalPass#2026Secure',
          fullName: 'Live Portal',
        })
        .expect(201);
      const portalBody = regPortal.body as {
        data?: { accessToken?: string };
        accessToken?: string;
      };
      portalToken =
        portalBody.data?.accessToken ?? portalBody.accessToken ?? '';
      const portalAcc = await prisma.customerPortalAccount.findFirst({
        where: { email: `portal-liveclam-${suffix}@optica.test` },
      });
      await prisma.customerPortalLink.create({
        data: {
          portalAccountId: portalAcc!.id,
          organizationId: orgId,
          customerId,
          isVerified: true,
        },
      });
    }, 30000);

    afterAll(async () => {
      if (app) {
        await app.close();
      }
    });

    it('processes clean PDF and EICAR payload through real BullMQ DocumentOperationsProcessor and live clamd', async () => {
      try {
        // 1. Clean PDF upload -> PENDING_SCAN -> BullMQ worker + live clamd -> CLEAN / AVAILABLE
        const sClean = await request(httpServer)
          .post('/api/v1/documents/upload-sessions')
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({
            title: 'Live Clean PDF',
            categoryCode: 'GENERAL_DOCUMENT',
            documentType: 'OTHER',
            originalFileName: 'live-clean.pdf',
            declaredMimeType: 'application/pdf',
            declaredSizeBytes: cleanPdf.length,
            visibility: 'PORTAL_SHARED',
            customerId,
          })
          .expect(201);

        const upClean = await request(httpServer)
          .post(
            `/api/v1/documents/upload-sessions/${(sClean.body as { id: string }).id}/upload`,
          )
          .set('Authorization', `Bearer ${ownerToken}`)
          .set('Content-Type', 'application/pdf')
          .send(cleanPdf)
          .expect(201);

        const cleanDocId = (upClean.body as { documentId: string }).documentId;
        expect((upClean.body as { status: string }).status).toBe(
          'PENDING_SCAN',
        );

        let cleanDoc = await prisma.document.findUnique({
          where: { id: cleanDocId },
        });
        for (let i = 0; i < 40 && cleanDoc?.status === 'PENDING_SCAN'; i += 1) {
          await new Promise((r) => setTimeout(r, 250));
          cleanDoc = await prisma.document.findUnique({
            where: { id: cleanDocId },
          });
        }
        expect(cleanDoc?.status).toBe('AVAILABLE');
        expect(cleanDoc?.scanStatus).toBe('CLEAN');

        const cleanV1 = await prisma.documentVersion.findUnique({
          where: {
            documentId_versionNumber: {
              documentId: cleanDocId,
              versionNumber: 1,
            },
          },
        });
        expect(cleanV1?.scanStatus).toBe('CLEAN');
        expect(cleanV1?.scannerProvider).toBe('clamav');
        expect(cleanV1?.scannerEngineVersion).toContain('ClamAV');
        expect(cleanV1?.scannedChecksumSha256).toBe(
          createHash('sha256').update(cleanPdf).digest('hex'),
        );

        // Staff download succeeds for CLEAN document
        await request(httpServer)
          .get(`/api/v1/documents/${cleanDocId}/download`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .expect(200);

        // Duplicate scan job enqueue is idempotent
        const dupQueued = await malwareScanService.enqueueVersionScan({
          organizationId: orgId,
          documentId: cleanDocId,
          versionId: cleanV1!.id,
          versionNumber: 1,
          expectedChecksumSha256: cleanV1!.checksumSha256,
        });
        expect(dupQueued).toBe(true);

        // 2. EICAR upload -> BullMQ worker + live clamd -> INFECTED / QUARANTINED
        // Note: Windows Defender may quarantine raw EICAR bytes on local NTFS before clamd reads them;
        // serve EICAR_BYTES in-memory for this key if needed so live clamd always receives the exact payload.
        const origGetObject = storageService.getObject.bind(storageService);
        const getObjSpy = jest
          .spyOn(storageService, 'getObject')
          .mockImplementation(async (key: string) => {
            if (key.endsWith('.txt')) {
              return {
                stream: Readable.from([EICAR_BYTES]),
                contentType: 'text/plain',
                sizeBytes: EICAR_BYTES.length,
              };
            }
            return origGetObject(key);
          });

        const sEicar = await request(httpServer)
          .post('/api/v1/documents/upload-sessions')
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({
            title: 'Live EICAR Test',
            categoryCode: 'GENERAL_DOCUMENT',
            documentType: 'OTHER',
            originalFileName: 'eicar.txt',
            declaredMimeType: 'text/plain',
            declaredSizeBytes: EICAR_BYTES.length,
            visibility: 'PORTAL_SHARED',
            customerId,
          })
          .expect(201);

        const upEicar = await request(httpServer)
          .post(
            `/api/v1/documents/upload-sessions/${(sEicar.body as { id: string }).id}/upload`,
          )
          .set('Authorization', `Bearer ${ownerToken}`)
          .set('Content-Type', 'text/plain')
          .send(EICAR_BYTES)
          .expect(201);

        const eicarDocId = (upEicar.body as { documentId: string }).documentId;
        await prisma.documentShare.create({
          data: {
            organizationId: orgId,
            documentId: eicarDocId,
            sharedWithCustomerId: customerId,
            allowPortalDownload: true,
          },
        });

        let eicarDoc = await prisma.document.findUnique({
          where: { id: eicarDocId },
        });
        for (let i = 0; i < 40 && eicarDoc?.status === 'PENDING_SCAN'; i += 1) {
          await new Promise((r) => setTimeout(r, 250));
          eicarDoc = await prisma.document.findUnique({
            where: { id: eicarDocId },
          });
        }
        getObjSpy.mockRestore();
        expect(eicarDoc?.status).toBe('QUARANTINED');
        expect(eicarDoc?.scanStatus).toBe('INFECTED');

        const eicarV1 = await prisma.documentVersion.findUnique({
          where: {
            documentId_versionNumber: {
              documentId: eicarDocId,
              versionNumber: 1,
            },
          },
        });
        expect(eicarV1?.scanStatus).toBe('INFECTED');

        // Staff download & preview blocked (403)
        await request(httpServer)
          .get(`/api/v1/documents/${eicarDocId}/download`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .expect(403);
        await request(httpServer)
          .get(`/api/v1/documents/${eicarDocId}/preview`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .expect(403);

        // Customer portal blocked (403)
        await request(httpServer)
          .get(`/api/v1/portal/documents/${eicarDocId}/access`)
          .set('Authorization', `Bearer ${portalToken}`)
          .set('x-organization-id', orgId)
          .expect(403);
        await expect(
          portalDocsService.requestDocumentAccess(
            orgId,
            customerId,
            eicarDocId,
          ),
        ).rejects.toThrow();
      } finally {
        // Real worker cleaned up via app.close() in afterAll
      }
    }, 30000);

    it('executes historical ScanBackfillService through live Redis/BullMQ and live clamd', async () => {
      const sha = createHash('sha256').update(cleanPdf).digest('hex');
      const key = `${orgId}/2026/12/hist-bf-${randomUUID()}.pdf`;
      await storageService.putObject({
        key,
        body: cleanPdf,
        contentType: 'application/pdf',
        contentLength: cleanPdf.length,
      });

      const histDoc = await prisma.document.create({
        data: {
          organizationId: orgId,
          branchId,
          documentNumber: `HIST-LIVE-${Date.now().toString(36)}`,
          title: 'Live Historical Backfill PDF',
          categoryCode: 'GENERAL_DOCUMENT',
          documentType: 'OTHER',
          mimeType: 'application/pdf',
          originalFileName: 'hist-live.pdf',
          storedFileName: 'hist-live.pdf',
          storageProvider: 'local',
          storageKey: key,
          fileSizeBytes: BigInt(cleanPdf.length),
          checksumSha256: sha,
          scanStatus: 'SCAN_NOT_CONFIGURED',
          status: 'SCAN_NOT_CONFIGURED',
          integrityStatus: 'VERIFIED',
          currentVersionNumber: 1,
        },
      });
      await prisma.documentVersion.create({
        data: {
          documentId: histDoc.id,
          versionNumber: 1,
          storageProvider: 'local',
          storageKey: key,
          originalFileName: 'hist-live.pdf',
          mimeType: 'application/pdf',
          fileSizeBytes: BigInt(cleanPdf.length),
          checksumSha256: sha,
          scanStatus: 'SCAN_NOT_CONFIGURED',
        },
      });

      const superAdmin = await prisma.platformAdministrator.findFirstOrThrow({
        where: { role: 'SUPER_ADMIN', status: 'ACTIVE' },
      });

      const execRes = await backfillService.executeBackfill({
        organizationId: orgId,
        confirmBackfill: true,
        reason: 'Live Redis/BullMQ + ClamAV backfill acceptance',
        batchSize: 10,
        actor: {
          id: superAdmin.id,
          email: superAdmin.email,
          fullName: superAdmin.fullName,
          role: 'SUPER_ADMIN',
          permissions: [],
          tokenScope: 'PLATFORM',
          sessionId: randomUUID(),
        },
      });
      expect(execRes.enqueuedCount).toBe(1);

      let afterDoc = await prisma.document.findUnique({
        where: { id: histDoc.id },
      });
      for (let i = 0; i < 40 && afterDoc?.status === 'PENDING_SCAN'; i += 1) {
        await new Promise((r) => setTimeout(r, 250));
        afterDoc = await prisma.document.findUnique({
          where: { id: histDoc.id },
        });
      }
      expect(afterDoc?.status).toBe('AVAILABLE');
      expect(afterDoc?.scanStatus).toBe('CLEAN');
    }, 30000);

    it('recovers orphaned PENDING claims, retries failed/completed deterministic job IDs, and protects active jobs in live Redis/BullMQ', async () => {
      const superAdmin = await prisma.platformAdministrator.findFirstOrThrow({
        where: { role: 'SUPER_ADMIN', status: 'ACTIVE' },
      });
      const actor = {
        id: superAdmin.id,
        email: superAdmin.email,
        fullName: superAdmin.fullName,
        role: 'SUPER_ADMIN' as const,
        permissions: [],
        tokenScope: 'PLATFORM' as const,
        sessionId: randomUUID(),
      };

      const createDocWithState = async (
        label: string,
        scanStatus: 'PENDING' | 'FAILED' | 'SCAN_NOT_CONFIGURED',
        docStatus: 'PENDING_SCAN' | 'SCAN_NOT_CONFIGURED',
      ) => {
        const bytes = Buffer.from(
          `%PDF-1.4\n% ${label}-${randomUUID()}\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF`,
        );
        const sha = createHash('sha256').update(bytes).digest('hex');
        const key = `${orgId}/2026/12/rec-${label}-${randomUUID()}.pdf`;
        await storageService.putObject({
          key,
          body: bytes,
          contentType: 'application/pdf',
          contentLength: bytes.length,
        });
        const doc = await prisma.document.create({
          data: {
            organizationId: orgId,
            branchId,
            documentNumber: `HIST-REC-${label}-${Date.now().toString(36)}`,
            title: `Recovery ${label}`,
            categoryCode: 'GENERAL_DOCUMENT',
            documentType: 'OTHER',
            mimeType: 'application/pdf',
            originalFileName: `${label}.pdf`,
            storedFileName: `${label}.pdf`,
            storageProvider: 'local',
            storageKey: key,
            fileSizeBytes: BigInt(bytes.length),
            checksumSha256: sha,
            scanStatus,
            status: docStatus,
            integrityStatus: 'VERIFIED',
            currentVersionNumber: 1,
          },
        });
        const version = await prisma.documentVersion.create({
          data: {
            documentId: doc.id,
            versionNumber: 1,
            storageProvider: 'local',
            storageKey: key,
            originalFileName: `${label}.pdf`,
            mimeType: 'application/pdf',
            fileSizeBytes: BigInt(bytes.length),
            checksumSha256: sha,
            scanStatus,
          },
        });
        return { doc, version, sha };
      };

      // 1. Orphaned PENDING (simulates crash between DB claim and Redis enqueue: no job in Redis)
      const orphan = await createDocWithState(
        'orphan-pending',
        'PENDING',
        'PENDING_SCAN',
      );
      const recoverRes = await backfillService.executeBackfill({
        organizationId: orgId,
        confirmBackfill: true,
        reason: 'Recover orphaned PENDING after crash',
        batchSize: 20,
        actor,
      });
      expect(recoverRes.recoveredPendingCount).toBeGreaterThanOrEqual(1);

      let orphanAfter = await prisma.document.findUnique({
        where: { id: orphan.doc.id },
      });
      for (
        let i = 0;
        i < 40 && orphanAfter?.status === 'PENDING_SCAN';
        i += 1
      ) {
        await new Promise((r) => setTimeout(r, 250));
        orphanAfter = await prisma.document.findUnique({
          where: { id: orphan.doc.id },
        });
      }
      expect(orphanAfter?.status).toBe('AVAILABLE');
      expect(orphanAfter?.scanStatus).toBe('CLEAN');

      // 2. Duplicate completed job: reset DB version to FAILED while completed job still exists in Redis
      await prisma.documentVersion.update({
        where: { id: orphan.version.id },
        data: { scanStatus: 'FAILED', scannedChecksumSha256: null },
      });
      await prisma.document.update({
        where: { id: orphan.doc.id },
        data: { status: 'PENDING_SCAN', scanStatus: 'FAILED' },
      });
      const retryCompletedRes = await backfillService.executeBackfill({
        organizationId: orgId,
        confirmBackfill: true,
        includeFailed: true,
        reason: 'Retry despite stale completed jobId in Redis',
        batchSize: 20,
        actor,
      });
      expect(retryCompletedRes.enqueuedCount).toBeGreaterThanOrEqual(1);

      let retryCompletedDoc = await prisma.document.findUnique({
        where: { id: orphan.doc.id },
      });
      for (
        let i = 0;
        i < 40 && retryCompletedDoc?.status === 'PENDING_SCAN';
        i += 1
      ) {
        await new Promise((r) => setTimeout(r, 250));
        retryCompletedDoc = await prisma.document.findUnique({
          where: { id: orphan.doc.id },
        });
      }
      expect(retryCompletedDoc?.status).toBe('AVAILABLE');
      expect(retryCompletedDoc?.scanStatus).toBe('CLEAN');

      // 3. Duplicate failed job protection & authorized retry
      const failedItem = await createDocWithState(
        'failed-retry',
        'FAILED',
        'PENDING_SCAN',
      );
      const failedJobId = malwareScanService.buildDeterministicJobId({
        organizationId: orgId,
        versionId: failedItem.version.id,
        expectedChecksumSha256: failedItem.sha,
      });
      const queue = queueRegistry.getQueue(QUEUE_NAMES.DOCUMENT_OPERATIONS)!;
      // Enqueue a permanent-failure job by omitting required payload fields so BullMQ moves it to failed
      const badJob = await queue.add(
        'document-malware-scan',
        {},
        { jobId: failedJobId, attempts: 1, removeOnFail: { count: 100 } },
      );
      for (let i = 0; i < 30; i += 1) {
        const s = await badJob.getState();
        if (s === 'failed') break;
        await new Promise((r) => setTimeout(r, 100));
      }
      expect(await badJob.getState()).toBe('failed');

      // Unauthorized retry (allowRetryFailed: false) must refuse
      const deniedRetry = await malwareScanService.enqueueVersionScan(
        {
          organizationId: orgId,
          documentId: failedItem.doc.id,
          versionId: failedItem.version.id,
          versionNumber: 1,
          expectedChecksumSha256: failedItem.sha,
        },
        { allowRetryFailed: false },
      );
      expect(deniedRetry).toBe(false);

      // Authorized backfill retry (includeFailed: true) removes failed job & scans CLEAN
      const authRetry = await backfillService.executeBackfill({
        organizationId: orgId,
        confirmBackfill: true,
        includeFailed: true,
        reason: 'Authorized retry of permanently failed job',
        batchSize: 20,
        actor,
      });
      expect(authRetry.enqueuedCount).toBeGreaterThanOrEqual(1);

      let failedItemAfter = await prisma.document.findUnique({
        where: { id: failedItem.doc.id },
      });
      for (
        let i = 0;
        i < 40 && failedItemAfter?.status === 'PENDING_SCAN';
        i += 1
      ) {
        await new Promise((r) => setTimeout(r, 250));
        failedItemAfter = await prisma.document.findUnique({
          where: { id: failedItem.doc.id },
        });
      }
      expect(failedItemAfter?.status).toBe('AVAILABLE');
      expect(failedItemAfter?.scanStatus).toBe('CLEAN');

      // 4. Active/delayed job protection: delayed job with deterministic jobId is not duplicated
      const activeItem = await createDocWithState(
        'delayed-prot',
        'PENDING',
        'PENDING_SCAN',
      );
      const activeJobId = malwareScanService.buildDeterministicJobId({
        organizationId: orgId,
        versionId: activeItem.version.id,
        expectedChecksumSha256: activeItem.sha,
      });
      const delayedJob = await queue.add(
        'document-malware-scan',
        {
          organizationId: orgId,
          documentId: activeItem.doc.id,
          versionId: activeItem.version.id,
          versionNumber: 1,
          expectedChecksumSha256: activeItem.sha,
        },
        { jobId: activeJobId, delay: 60_000 },
      );
      const protRes = await backfillService.executeBackfill({
        organizationId: orgId,
        confirmBackfill: true,
        reason: 'Should not duplicate delayed/active job',
        batchSize: 20,
        actor,
      });
      expect(protRes.recoveredPendingCount).toBe(0);
      expect(await delayedJob.getState()).toBe('delayed');
      await delayedJob.remove();
    }, 30000);
  },
);
