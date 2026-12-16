import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { QueueEvents } from 'bullmq';
import { createHash, randomUUID } from 'node:crypto';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { Readable } from 'node:stream';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/database/prisma.service';
import { QueueHealthService } from '../src/infrastructure/queue/queue-health.service';
import { QueueRegistryService } from '../src/infrastructure/queue/queue-registry.service';
import { QueueConnectionService } from '../src/infrastructure/queue/queue.connection';
import {
  QUEUE_NAMES,
  RETRY_PROFILES,
} from '../src/infrastructure/queue/queue.constants';
import { UploadCleanupOrchestratorService } from '../src/modules/documents/cleanup/upload-cleanup-orchestrator.service';
import { UploadCleanupProcessor } from '../src/modules/documents/cleanup/upload-cleanup.processor';
import { DOCUMENT_UPLOAD_CLEANUP_JOB } from '../src/modules/documents/cleanup/upload-cleanup.types';
import { ReconciliationProcessor } from '../src/modules/documents/reconciliation/reconciliation.processor';
import { DOCUMENT_STORAGE_RECONCILIATION_JOB } from '../src/modules/documents/reconciliation/reconciliation.types';
import { DocumentStorageService } from '../src/modules/documents/storage/storage.service';
import { DocumentUploadService } from '../src/modules/documents/upload/document-upload.service';

type HttpServer = Parameters<typeof request>[0];

const runLive = process.env.RUN_LIVE_REDIS_E2E === 'true';
const describeLive = runLive ? describe : describe.skip;

describeLive(
  'Module 19 Phase 6.4.4.2.3.2 Live Application-Level DocumentOperationsProcessor Acceptance (E2E)',
  () => {
    let app: INestApplication;
    let httpServer: HttpServer;
    let prisma: PrismaService;
    let queueRegistry: QueueRegistryService;
    let queueHealth: QueueHealthService;
    let queueConnection: QueueConnectionService;
    let orchestrator: UploadCleanupOrchestratorService;
    let uploadCleanupHandler: UploadCleanupProcessor;
    let reconciliationHandler: ReconciliationProcessor;
    let storageService: DocumentStorageService;
    let uploadService: DocumentUploadService;
    let queueEvents: QueueEvents;

    let tempStorageRoot = '';
    let testKeyPrefix = '';
    let orgAId = '';
    let orgBId = '';
    let branchAId = '';
    let ownerAId = '';
    let ownerAToken = '';
    let platformAdminId = '';

    const pdfBytes = Buffer.from('%PDF-1.7\n<< /LiveBullMQ 1 >>\n%%EOF\n');
    const pdfSha = createHash('sha256').update(pdfBytes).digest('hex');

    beforeAll(async () => {
      tempStorageRoot =
        process.env.DOCUMENT_LOCAL_STORAGE_ROOT ||
        (await fs.mkdtemp(path.join(os.tmpdir(), 'optica-m19-live-e2e-')));
      testKeyPrefix =
        process.env.QUEUE_KEY_PREFIX ||
        `optica:m19-live-e2e:${randomUUID().slice(0, 8)}`;

      process.env.QUEUE_WORKER_MODE = 'integrated';
      process.env.QUEUE_KEY_PREFIX = testKeyPrefix;
      process.env.DOCUMENT_STORAGE_PROVIDER = 'local';
      process.env.DOCUMENT_LOCAL_STORAGE_ROOT = tempStorageRoot;
      process.env.DOCUMENT_UPLOAD_CLEANUP_ENABLED = 'true';
      process.env.DOCUMENT_UPLOAD_CLEANUP_SCHEDULER_ENABLED = 'false';
      process.env.DOCUMENT_STORAGE_RECONCILIATION_ENABLED = 'true';
      process.env.DOCUMENT_STORAGE_RECONCILIATION_SCHEDULER_ENABLED = 'false';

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
      queueRegistry = app.get(QueueRegistryService);
      queueHealth = app.get(QueueHealthService);
      queueConnection = app.get(QueueConnectionService);
      orchestrator = app.get(UploadCleanupOrchestratorService);
      uploadCleanupHandler = app.get(UploadCleanupProcessor);
      reconciliationHandler = app.get(ReconciliationProcessor);
      storageService = app.get(DocumentStorageService);
      uploadService = app.get(DocumentUploadService);

      // Verify DB identity before any test writes
      const dbRows = await prisma.$queryRaw<
        Array<{ current_database: string }>
      >`
        SELECT current_database()
      `;
      expect(dbRows[0]?.current_database).toBe('Optica_test');

      queueEvents = new QueueEvents(QUEUE_NAMES.DOCUMENT_OPERATIONS, {
        connection: queueConnection.getBullMqConnectionOptions(),
        prefix: testKeyPrefix,
      });
      await queueEvents.waitUntilReady();

      const suffix = Date.now().toString(36);
      const regA = await request(httpServer)
        .post('/api/v1/auth/register')
        .send({
          email: `live-m19-a-${suffix}@optica.in`,
          password: 'OwnerPass#2026Secure',
          firstName: 'LiveA',
          lastName: 'Tester',
          organizationName: `Optica LiveM19 A ${suffix}`,
          branchName: 'Live Branch A',
        })
        .expect(201);
      const bodyA = regA.body as {
        data?: {
          accessToken?: string;
          user?: { id: string };
          context?: { organizationId: string; activeBranchId?: string };
        };
        accessToken?: string;
        user?: { id: string };
        context?: { organizationId: string; activeBranchId?: string };
      };
      ownerAToken = bodyA.data?.accessToken ?? bodyA.accessToken ?? '';
      ownerAId = bodyA.data?.user?.id ?? bodyA.user?.id ?? '';
      orgAId =
        bodyA.data?.context?.organizationId ??
        bodyA.context?.organizationId ??
        '';
      branchAId =
        bodyA.data?.context?.activeBranchId ??
        bodyA.context?.activeBranchId ??
        '';

      const regB = await request(httpServer)
        .post('/api/v1/auth/register')
        .send({
          email: `live-m19-b-${suffix}@optica.in`,
          password: 'OwnerPass#2026Secure',
          firstName: 'LiveB',
          lastName: 'Tester',
          organizationName: `Optica LiveM19 B ${suffix}`,
          branchName: 'Live Branch B',
        })
        .expect(201);
      const bodyB = regB.body as {
        data?: { context?: { organizationId: string } };
        context?: { organizationId: string };
      };
      orgBId =
        bodyB.data?.context?.organizationId ??
        bodyB.context?.organizationId ??
        '';

      platformAdminId = randomUUID();
      await prisma.platformAdministrator.create({
        data: {
          id: platformAdminId,
          email: `live-admin-${suffix}@optica.in`,
          passwordHash: 'not-used',
          fullName: 'Live M19 Admin',
          role: 'SUPER_ADMIN',
          status: 'ACTIVE',
        },
      });
    });

    afterAll(async () => {
      try {
        if (queueEvents) {
          await queueEvents.close();
        }
        const q = queueRegistry?.getQueue(QUEUE_NAMES.DOCUMENT_OPERATIONS);
        if (q) {
          await q.obliterate({ force: true }).catch(() => undefined);
        }
        const redis = queueConnection?.getClient();
        if (redis && testKeyPrefix) {
          const keys = await redis.keys(`${testKeyPrefix}:*`);
          if (keys.length > 0) {
            await redis.del(...keys);
          }
        }
      } finally {
        if (app) {
          await app.close();
        }
        if (tempStorageRoot) {
          await fs
            .rm(tempStorageRoot, { recursive: true, force: true })
            .catch(() => undefined);
        }
      }
    });

    it('Phase C — Live DocumentOperationsProcessor routes document-upload-cleanup, cleans expired fixture, releases quota once, protects committed docs, and handles retry/permanent errors', async () => {
      const cleanupSpy = jest.spyOn(uploadCleanupHandler, 'handleJob');
      const reconSpy = jest.spyOn(reconciliationHandler, 'handleJob');

      // Protected committed document in Org A
      const sessRes = await request(httpServer)
        .post('/api/v1/documents/upload-sessions')
        .set('Authorization', `Bearer ${ownerAToken}`)
        .set('x-branch-id', branchAId)
        .send({
          categoryCode: 'GENERAL_DOCUMENT',
          documentType: 'GENERAL',
          title: 'Protected Live Doc',
          originalFileName: 'protected.pdf',
          declaredMimeType: 'application/pdf',
          declaredSizeBytes: pdfBytes.length,
        })
        .expect(201);
      const protSessId = (sessRes.body as { id: string }).id;
      const uploaded = await uploadService.uploadToSession({
        organizationId: orgAId,
        branchId: branchAId,
        actorUserId: ownerAId,
        sessionId: protSessId,
        stream: Readable.from([pdfBytes]),
      });
      const protectedDocId = uploaded.documentId;
      const protectedDoc = await prisma.document.findUniqueOrThrow({
        where: { id: protectedDocId },
      });

      // Unrelated Org B object that must remain untouched
      const orgBKey = storageService.generateKey({
        organizationId: orgBId,
        versionNumber: 1,
        extension: 'pdf',
      });
      await storageService.putObject({
        key: orgBKey,
        body: pdfBytes,
        contentType: 'application/pdf',
      });

      // Expired upload session in Org A with isolated physical object
      const expiredKey = storageService.generateKey({
        organizationId: orgAId,
        versionNumber: 1,
        extension: 'pdf',
      });
      await storageService.putObject({
        key: expiredKey,
        body: pdfBytes,
        contentType: 'application/pdf',
      });
      const expiredSession = await prisma.documentUploadSession.create({
        data: {
          organizationId: orgAId,
          branchId: branchAId,
          storageProvider: 'local',
          storageKey: expiredKey,
          expectedMimeType: 'application/pdf',
          reservedBytes: BigInt(2048),
          status: 'RESERVED',
          expiresAt: new Date(Date.now() - 3_600_000),
          createdAt: new Date(Date.now() - 3_600_000),
          createdById: ownerAId,
        },
      });
      await prisma.documentStorageUsage.update({
        where: { organizationId: orgAId },
        data: { reservedBytes: { increment: BigInt(2048) } },
      });

      const usageBefore = await prisma.documentStorageUsage.findUniqueOrThrow({
        where: { organizationId: orgAId },
      });

      // Enqueue via actual producer -> live Redis -> DocumentOperationsProcessor
      const enq = await orchestrator.enqueueCleanupBatch({
        organizationId: orgAId,
        batchSize: 10,
        gracePeriodMinutes: 1,
        requestedByAdminId: platformAdminId,
      });
      const q = queueRegistry.getQueue(QUEUE_NAMES.DOCUMENT_OPERATIONS)!;
      const job = await q.getJob(enq.jobId);
      expect(job).toBeDefined();
      const result = (await job!.waitUntilFinished(queueEvents, 15_000)) as {
        cleanedSessions: number;
        releasedQuotaBytes: number;
      };

      expect(cleanupSpy).toHaveBeenCalledTimes(1);
      expect(reconSpy).not.toHaveBeenCalled();
      expect(result.cleanedSessions).toBeGreaterThanOrEqual(1);
      expect(result.releasedQuotaBytes).toBe(2048);

      const expiredAfter = await prisma.documentUploadSession.findUniqueOrThrow(
        {
          where: { id: expiredSession.id },
        },
      );
      expect(expiredAfter.status).toBe('EXPIRED');
      expect(expiredAfter.quotaReleased).toBe(true);

      const usageAfter = await prisma.documentStorageUsage.findUniqueOrThrow({
        where: { organizationId: orgAId },
      });
      expect(usageAfter.reservedBytes).toBe(
        usageBefore.reservedBytes - BigInt(2048),
      );

      expect(await storageService.objectExists(expiredKey)).toBe(false);
      expect(await storageService.objectExists(protectedDoc.storageKey)).toBe(
        true,
      );
      expect(await storageService.objectExists(orgBKey)).toBe(true);

      // Duplicate execution does not double-release quota
      const enq2 = await orchestrator.enqueueCleanupBatch({
        organizationId: orgAId,
        batchSize: 10,
        gracePeriodMinutes: 1,
        requestedByAdminId: platformAdminId,
      });
      const job2 = await q.getJob(enq2.jobId);
      await job2!.waitUntilFinished(queueEvents, 15_000);
      const usageAfterDup = await prisma.documentStorageUsage.findUniqueOrThrow(
        {
          where: { organizationId: orgAId },
        },
      );
      expect(usageAfterDup.reservedBytes).toBe(usageAfter.reservedBytes);

      // Permanent error (invalid batchSize) fails without retrying (attemptsMade=1)
      const permEnq = await queueRegistry.enqueueJob(
        QUEUE_NAMES.DOCUMENT_OPERATIONS,
        DOCUMENT_UPLOAD_CLEANUP_JOB,
        { organizationId: orgAId, batchSize: 9999 },
        { retryProfile: RETRY_PROFILES.DB_CONFLICT },
      );
      const permJob = await q.getJob(permEnq.jobId);
      await expect(
        permJob!.waitUntilFinished(queueEvents, 15_000),
      ).rejects.toThrow();
      const permReloaded = await q.getJob(permEnq.jobId);
      expect(permReloaded?.attemptsMade).toBe(1);

      // Retryable error retries and succeeds on attempt 2
      const execSpy = jest
        .spyOn(orchestrator, 'executeCleanupBatch')
        .mockRejectedValueOnce(new Error('Transient Redis/IO hiccup'));
      const retryEnq = await queueRegistry.enqueueJob(
        QUEUE_NAMES.DOCUMENT_OPERATIONS,
        DOCUMENT_UPLOAD_CLEANUP_JOB,
        { organizationId: orgAId, batchSize: 5, gracePeriodMinutes: 1 },
        { retryProfile: RETRY_PROFILES.DB_CONFLICT },
      );
      const retryJob = await q.getJob(retryEnq.jobId);
      await retryJob!.waitUntilFinished(queueEvents, 15_000);
      const retryReloaded = await q.getJob(retryEnq.jobId);
      expect(retryReloaded?.attemptsMade).toBe(2);
      execSpy.mockRestore();

      cleanupSpy.mockRestore();
      reconSpy.mockRestore();
    }, 30_000);

    it('Phase D/E/F — Live DocumentOperationsProcessor routes document-storage-reconciliation read-only, cross-routes without collision, and reports QueueHealth UP', async () => {
      const cleanupSpy = jest.spyOn(uploadCleanupHandler, 'handleJob');
      const reconSpy = jest.spyOn(reconciliationHandler, 'handleJob');

      // Seed missing object doc + orphan object + quota drift in Org A
      const missingKey = storageService.generateKey({
        organizationId: orgAId,
        versionNumber: 1,
        extension: 'pdf',
      });
      const missingDoc = await prisma.document.create({
        data: {
          organizationId: orgAId,
          branchId: branchAId,
          documentNumber: `DOC-MISS-${Date.now()}`,
          title: 'Missing Object Doc',
          categoryCode: 'GENERAL_DOCUMENT',
          documentType: 'GENERAL',
          mimeType: 'application/pdf',
          originalFileName: 'missing.pdf',
          storedFileName: path.basename(missingKey),
          storageProvider: 'local',
          storageKey: missingKey,
          fileSizeBytes: BigInt(pdfBytes.length),
          checksumSha256: pdfSha,
          status: 'SCAN_NOT_CONFIGURED',
          scanStatus: 'SCAN_NOT_CONFIGURED',
          visibility: 'ORGANIZATION',
          currentVersionNumber: 1,
          uploadedById: ownerAId,
        },
      });
      await prisma.documentVersion.create({
        data: {
          documentId: missingDoc.id,
          versionNumber: 1,
          storageProvider: 'local',
          storageKey: missingKey,
          originalFileName: 'missing.pdf',
          mimeType: 'application/pdf',
          fileSizeBytes: BigInt(pdfBytes.length),
          checksumSha256: pdfSha,
          uploadedById: ownerAId,
          changeReason: 'Missing fixture',
        },
      });

      const orphanKey = storageService.generateKey({
        organizationId: orgAId,
        versionNumber: 1,
        extension: 'pdf',
      });
      await storageService.putObject({
        key: orphanKey,
        body: pdfBytes,
        contentType: 'application/pdf',
      });
      const orphanFilePath = path.join(tempStorageRoot, orphanKey);
      const oldTime = new Date(Date.now() - 48 * 3_600_000);
      await fs.utimes(orphanFilePath, oldTime, oldTime);

      const usageBefore = await prisma.documentStorageUsage.findUniqueOrThrow({
        where: { organizationId: orgAId },
      });

      const reconEnq = await queueRegistry.enqueueJob(
        QUEUE_NAMES.DOCUMENT_OPERATIONS,
        DOCUMENT_STORAGE_RECONCILIATION_JOB,
        { organizationId: orgAId, orphanGraceHours: 1 },
        { retryProfile: RETRY_PROFILES.STORAGE_OUTAGE },
      );
      const q = queueRegistry.getQueue(QUEUE_NAMES.DOCUMENT_OPERATIONS)!;
      const reconJob = await q.getJob(reconEnq.jobId);
      await reconJob!.waitUntilFinished(queueEvents, 20_000);

      expect(reconSpy).toHaveBeenCalledTimes(1);
      expect(cleanupSpy).not.toHaveBeenCalled();

      const report = await prisma.storageReconciliationReport.findFirstOrThrow({
        where: { organizationId: orgAId },
        orderBy: { createdAt: 'desc' },
      });
      expect(report.status).toBe('COMPLETED');
      expect(report.dryRun).toBe(true);
      expect(report.missingObjectCount).toBeGreaterThanOrEqual(1);
      expect(report.orphanedObjectCount).toBeGreaterThanOrEqual(1);

      // Read-only guarantees: orphan still exists, quota unchanged
      expect(await storageService.objectExists(orphanKey)).toBe(true);
      const usageAfter = await prisma.documentStorageUsage.findUniqueOrThrow({
        where: { organizationId: orgAId },
      });
      expect(usageAfter.usedBytes).toBe(usageBefore.usedBytes);

      // Phase E: Cross-routing alternating jobs + unsupported job name rejection
      const [cEnq, rEnq, badEnq] = await Promise.all([
        queueRegistry.enqueueJob(
          QUEUE_NAMES.DOCUMENT_OPERATIONS,
          DOCUMENT_UPLOAD_CLEANUP_JOB,
          {
            organizationId: orgAId,
            batchSize: 7,
            gracePeriodMinutes: 2,
            requestedByAdminId: platformAdminId,
          },
          { jobId: `cleanup-cross-${randomUUID()}` },
        ),
        queueRegistry.enqueueJob(
          QUEUE_NAMES.DOCUMENT_OPERATIONS,
          DOCUMENT_STORAGE_RECONCILIATION_JOB,
          { organizationId: orgAId, orphanGraceHours: 1 },
        ),
        queueRegistry.enqueueJob(
          QUEUE_NAMES.DOCUMENT_OPERATIONS,
          'unsupported-live-job',
          {},
        ),
      ]);
      const [cJob, rJob, badJob] = await Promise.all([
        q.getJob(cEnq.jobId),
        q.getJob(rEnq.jobId),
        q.getJob(badEnq.jobId),
      ]);
      await Promise.all([
        cJob!.waitUntilFinished(queueEvents, 15_000),
        rJob!.waitUntilFinished(queueEvents, 20_000),
      ]);
      await expect(
        badJob!.waitUntilFinished(queueEvents, 15_000),
      ).rejects.toThrow();

      expect(cleanupSpy).toHaveBeenCalledTimes(1);
      expect(reconSpy).toHaveBeenCalledTimes(2);

      // Phase F: Queue health
      const health = await queueHealth.getHealthSummary();
      expect(health.status).toBe('UP');
      expect(health.redis.status).toBe('UP');
      expect(health.workersActive).toBe(true);
      const docMetric = health.queues.find(
        (m) => m.queueName === QUEUE_NAMES.DOCUMENT_OPERATIONS,
      );
      expect(docMetric?.lastSuccessfulProcessingAt).toBeTruthy();

      const failed = await queueRegistry.getFailedJobs(
        QUEUE_NAMES.DOCUMENT_OPERATIONS,
        1,
        10,
      );
      expect(failed.total).toBeGreaterThanOrEqual(1);

      cleanupSpy.mockRestore();
      reconSpy.mockRestore();
    }, 30_000);
  },
);
