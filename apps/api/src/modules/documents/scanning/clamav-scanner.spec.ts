import { ConfigService } from '@nestjs/config';
import { Job } from 'bullmq';
import { createHash, randomUUID } from 'node:crypto';
import * as net from 'node:net';
import { PassThrough, Readable } from 'node:stream';
import { PrismaService } from '../../../database/prisma.service';
import { QueueRegistryService } from '../../../infrastructure/queue/queue-registry.service';
import { DocumentAuditService } from '../audit/document-audit.service';
import { StorageConfigService } from '../storage/storage-config.service';
import { DocumentStorageService } from '../storage/storage.service';
import { ClamavScannerAdapter } from './clamav-scanner.adapter';
import { MalwareScanProcessor } from './malware-scan.processor';
import { MalwareScanService } from './malware-scan.service';
import {
  DOCUMENT_MALWARE_SCAN_JOB,
  type MalwareScanJobPayload,
} from './malware-scan.types';

const EICAR_SIGNATURE =
  'X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*';

function makeClamConfig(overrides: Record<string, unknown> = {}) {
  const values: Record<string, unknown> = {
    DOCUMENT_SCANNER_PROVIDER: 'clamav',
    DOCUMENT_CLAMAV_HOST: '127.0.0.1',
    DOCUMENT_CLAMAV_PORT: 3310,
    DOCUMENT_CLAMAV_CONNECT_TIMEOUT_MS: 2000,
    DOCUMENT_CLAMAV_SCAN_TIMEOUT_MS: 2000,
    DOCUMENT_CLAMAV_MAX_STREAM_BYTES: 1024 * 1024,
    ...overrides,
  };
  return new StorageConfigService({
    get: (k: string) => values[k],
  } as unknown as ConfigService);
}

async function startMockClamdServer(
  handler: (
    command: string,
    body: Buffer,
    socket: net.Socket,
  ) => void | Promise<void>,
): Promise<{ port: number; close: () => Promise<void> }> {
  const sockets = new Set<net.Socket>();
  const server = net.createServer((socket) => {
    sockets.add(socket);
    socket.once('close', () => sockets.delete(socket));
    let buffer = Buffer.alloc(0);
    let inInstream = false;
    let instreamChunks: Buffer[] = [];

    const tryProcessInstream = () => {
      while (buffer.length >= 4) {
        const len = buffer.readUInt32BE(0);
        if (len === 0) {
          buffer = buffer.subarray(4);
          const fullBody = Buffer.concat(instreamChunks);
          instreamChunks = [];
          inInstream = false;
          void handler('INSTREAM', fullBody, socket);
          return;
        }
        if (buffer.length < 4 + len) {
          return;
        }
        instreamChunks.push(buffer.subarray(4, 4 + len));
        buffer = buffer.subarray(4 + len);
      }
    };

    socket.on('data', (chunk) => {
      buffer = Buffer.concat([buffer, chunk]);
      if (!inInstream) {
        const nullIdx = buffer.indexOf(0);
        if (nullIdx === -1) return;
        const cmd = buffer.subarray(0, nullIdx).toString('utf8');
        buffer = buffer.subarray(nullIdx + 1);
        if (cmd === 'zINSTREAM') {
          inInstream = true;
          tryProcessInstream();
        } else {
          void handler(cmd, Buffer.alloc(0), socket);
        }
      } else {
        tryProcessInstream();
      }
    });
  });

  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address() as net.AddressInfo;
  return {
    port: addr.port,
    close: () =>
      new Promise<void>((resolve) => {
        for (const s of sockets) {
          s.destroy();
        }
        server.close(() => resolve());
      }),
  };
}

describe('ClamavScannerAdapter & MalwareScanService (Module 19 Phase 6.4.5.1)', () => {
  it('scans clean file over TCP INSTREAM protocol and retrieves engine version', async () => {
    const payload = Buffer.from('CLEAN-PDF-BYTES');
    let receivedBytes: Buffer = Buffer.alloc(0);

    const mockServer = await startMockClamdServer((cmd, body, socket) => {
      if (cmd === 'INSTREAM') {
        receivedBytes = body;
        socket.end('stream: OK\0');
      } else if (cmd === 'zVERSION') {
        socket.end('ClamAV 1.3.1/27400/Tue Dec 16 00:00:00 2026\0');
      } else if (cmd === 'zPING') {
        socket.end('PONG\0');
      }
    });

    try {
      const adapter = new ClamavScannerAdapter(
        makeClamConfig({ DOCUMENT_CLAMAV_PORT: mockServer.port }),
      );
      expect(await adapter.ping()).toBe(true);

      const res = await adapter.scanStreamDetailed(Readable.from([payload]));
      expect(res.verdict).toBe('CLEAN');
      expect(res.engineVersion).toContain('ClamAV 1.3.1');
      expect(Buffer.compare(receivedBytes, payload)).toBe(0);
    } finally {
      await mockServer.close();
    }
  });

  it('detects infected EICAR payload over TCP INSTREAM protocol', async () => {
    const eicarBuf = Buffer.from(EICAR_SIGNATURE);
    const mockServer = await startMockClamdServer((cmd, _body, socket) => {
      if (cmd === 'INSTREAM') {
        socket.end('stream: Win.Test.EICAR_HDB-1 FOUND\0');
      } else if (cmd === 'zVERSION') {
        socket.end('ClamAV 1.3.1\0');
      }
    });

    try {
      const adapter = new ClamavScannerAdapter(
        makeClamConfig({ DOCUMENT_CLAMAV_PORT: mockServer.port }),
      );
      const res = await adapter.scanStreamDetailed(Readable.from([eicarBuf]));
      expect(res.verdict).toBe('INFECTED');
      expect(res.signature).toBe('Win.Test.EICAR_HDB-1');
    } finally {
      await mockServer.close();
    }
  });

  it('returns SCAN_ERROR (never CLEAN) when daemon is unavailable, times out, stream interrupts, or reply is malformed', async () => {
    // 1. Daemon unavailable (unused port)
    const deadAdapter = new ClamavScannerAdapter(
      makeClamConfig({
        DOCUMENT_CLAMAV_PORT: 65432,
        DOCUMENT_CLAMAV_CONNECT_TIMEOUT_MS: 500,
      }),
    );
    const deadRes = await deadAdapter.scanStreamDetailed(
      Readable.from([Buffer.from('hello')]),
    );
    expect(deadRes.verdict).toBe('SCAN_ERROR');

    // 2. Scanner timeout
    const hangServer = await startMockClamdServer(() => {
      // Intentionally never respond
    });
    try {
      const timeoutAdapter = new ClamavScannerAdapter(
        makeClamConfig({
          DOCUMENT_CLAMAV_PORT: hangServer.port,
          DOCUMENT_CLAMAV_SCAN_TIMEOUT_MS: 1000,
        }),
      );
      const timeoutRes = await timeoutAdapter.scanStreamDetailed(
        Readable.from([Buffer.from('timeout-test')]),
      );
      expect(timeoutRes.verdict).toBe('SCAN_ERROR');
      expect(timeoutRes.message).toMatch(/timed out/i);
    } finally {
      await hangServer.close();
    }

    // 3. Interrupted stream
    const okServer = await startMockClamdServer((cmd, _body, socket) => {
      if (cmd === 'INSTREAM') socket.end('stream: OK\0');
    });
    try {
      const interruptedAdapter = new ClamavScannerAdapter(
        makeClamConfig({ DOCUMENT_CLAMAV_PORT: okServer.port }),
      );
      const broken = new PassThrough();
      setImmediate(() => broken.destroy(new Error('Client stream aborted')));
      const intRes = await interruptedAdapter.scanStreamDetailed(broken);
      expect(intRes.verdict).toBe('SCAN_ERROR');
    } finally {
      await okServer.close();
    }

    // 4. Malformed / empty response
    const badReplyServer = await startMockClamdServer((cmd, _body, socket) => {
      if (cmd === 'INSTREAM') socket.end('GARBAGE_UNEXPECTED_REPLY\0');
    });
    try {
      const badReplyAdapter = new ClamavScannerAdapter(
        makeClamConfig({ DOCUMENT_CLAMAV_PORT: badReplyServer.port }),
      );
      const badRes = await badReplyAdapter.scanStreamDetailed(
        Readable.from([Buffer.from('bad-reply')]),
      );
      expect(badRes.verdict).toBe('SCAN_ERROR');
    } finally {
      await badReplyServer.close();
    }
  });

  it('enforces stale-version guard, checksum mismatch guard, duplicate scan idempotency, and retry on SCAN_ERROR', async () => {
    const orgId = randomUUID();
    const docId = randomUUID();
    const v1Id = randomUUID();
    const payload = Buffer.from('VERSION-1-BYTES');
    const sha = createHash('sha256').update(payload).digest('hex');

    const versionUpdates: unknown[] = [];
    const docUpdates: unknown[] = [];
    const auditLogs: unknown[] = [];

    const mockPrisma = {
      documentVersion: {
        findFirst: jest.fn(),
        updateMany: jest.fn((args: unknown) => {
          versionUpdates.push(args);
          return Promise.resolve({ count: 1 });
        }),
      },
      document: {
        updateMany: jest.fn((args: unknown) => {
          docUpdates.push(args);
          return Promise.resolve({ count: 1 });
        }),
      },
    } as unknown as PrismaService;

    const mockStorage = {
      getObject: jest.fn(() =>
        Promise.resolve({ stream: Readable.from([payload]) }),
      ),
    } as unknown as DocumentStorageService;

    const mockAudit = {
      recordAccess: jest.fn((entry: unknown) => {
        auditLogs.push(entry);
        return Promise.resolve();
      }),
    } as unknown as DocumentAuditService;

    const mockQueue = {
      enqueueJob: jest.fn(() => Promise.resolve()),
    } as unknown as QueueRegistryService;

    const mockAdapter = {
      scanStreamDetailed: jest.fn(async (stream: Readable) => {
        for await (const chunk of stream) {
          expect(chunk).toBeDefined();
        }
        return {
          verdict: 'CLEAN' as const,
          engineVersion: 'ClamAV 1.3.1',
          message: 'ClamAV scan clean',
          scannedAt: new Date(),
        };
      }),
    } as unknown as ClamavScannerAdapter;

    const service = new MalwareScanService(
      mockPrisma,
      mockStorage,
      makeClamConfig(),
      mockAdapter,
      mockAudit,
      mockQueue,
    );

    const jobPayload: MalwareScanJobPayload = {
      organizationId: orgId,
      documentId: docId,
      versionId: v1Id,
      versionNumber: 1,
      expectedChecksumSha256: sha,
    };

    // 1. Stale job when version checksum does not match job expectedChecksumSha256
    (mockPrisma.documentVersion.findFirst as jest.Mock).mockResolvedValueOnce({
      id: v1Id,
      documentId: docId,
      versionNumber: 1,
      storageKey: 'k1',
      checksumSha256: 'different-sha',
      scanStatus: 'PENDING',
      document: {
        id: docId,
        organizationId: orgId,
        status: 'PENDING_SCAN',
        currentVersionNumber: 1,
      },
    });
    const staleRes = await service.scanDocumentVersion(jobPayload);
    expect(staleRes.status).toBe('STALE_CHECKSUM_MISMATCH');

    // 2. Duplicate scan job when version is already CLEAN with matching scannedChecksumSha256
    (mockPrisma.documentVersion.findFirst as jest.Mock).mockResolvedValueOnce({
      id: v1Id,
      documentId: docId,
      versionNumber: 1,
      storageKey: 'k1',
      checksumSha256: sha,
      scannedChecksumSha256: sha,
      scanStatus: 'CLEAN',
      scannerProvider: 'clamav',
      scannerEngineVersion: 'ClamAV 1.3.1',
      document: {
        id: docId,
        organizationId: orgId,
        status: 'AVAILABLE',
        currentVersionNumber: 1,
      },
    });
    const dupRes = await service.scanDocumentVersion(jobPayload);
    expect(dupRes.status).toBe('SKIPPED_ALREADY_CLEAN');

    // 3. Stale v1 scan finishing after v2 created: updates v1, Document updateMany scopes to currentVersionNumber=1
    (mockPrisma.documentVersion.findFirst as jest.Mock).mockResolvedValueOnce({
      id: v1Id,
      documentId: docId,
      versionNumber: 1,
      storageKey: 'k1',
      checksumSha256: sha,
      scanStatus: 'PENDING',
      document: {
        id: docId,
        organizationId: orgId,
        status: 'PENDING_SCAN',
        currentVersionNumber: 2,
      },
    });
    (mockAdapter.scanStreamDetailed as jest.Mock).mockImplementationOnce(
      async (stream: Readable) => {
        for await (const chunk of stream) {
          expect(chunk).toBeDefined();
        }
        return {
          verdict: 'CLEAN',
          engineVersion: 'ClamAV 1.3.1',
          message: 'ClamAV scan clean',
          scannedAt: new Date(),
        };
      },
    );
    const v1CleanRes = await service.scanDocumentVersion(jobPayload);
    expect(v1CleanRes.status).toBe('CLEAN');
    expect(
      (docUpdates[0] as { where?: { currentVersionNumber?: number } })?.where
        ?.currentVersionNumber,
    ).toBe(1);

    // 4. Stored object bytes checksum mismatch during scan -> STALE_CHECKSUM_MISMATCH, never CLEAN
    (mockPrisma.documentVersion.findFirst as jest.Mock).mockResolvedValueOnce({
      id: v1Id,
      documentId: docId,
      versionNumber: 1,
      storageKey: 'k1',
      checksumSha256: sha,
      scanStatus: 'PENDING',
      document: {
        id: docId,
        organizationId: orgId,
        status: 'PENDING_SCAN',
        currentVersionNumber: 1,
      },
    });
    (mockStorage.getObject as jest.Mock).mockResolvedValueOnce({
      stream: Readable.from([Buffer.from('TAMPERED-BYTES')]),
    });
    (mockAdapter.scanStreamDetailed as jest.Mock).mockImplementationOnce(
      async (stream: Readable) => {
        for await (const chunk of stream) {
          expect(chunk).toBeDefined();
        }
        return {
          verdict: 'CLEAN',
          message: 'ClamAV scan clean',
          scannedAt: new Date(),
        };
      },
    );
    const mismatchRes = await service.scanDocumentVersion(jobPayload);
    expect(mismatchRes.status).toBe('STALE_CHECKSUM_MISMATCH');

    // 5. SCAN_ERROR records FAILED on version and throws retryable Error for BullMQ
    (mockPrisma.documentVersion.findFirst as jest.Mock).mockResolvedValueOnce({
      id: v1Id,
      documentId: docId,
      versionNumber: 1,
      storageKey: 'k1',
      checksumSha256: sha,
      scanStatus: 'PENDING',
      document: {
        id: docId,
        organizationId: orgId,
        status: 'PENDING_SCAN',
        currentVersionNumber: 1,
      },
    });
    (mockAdapter.scanStreamDetailed as jest.Mock).mockImplementationOnce(
      async (stream: Readable) => {
        for await (const chunk of stream) {
          expect(chunk).toBeDefined();
        }
        return {
          verdict: 'SCAN_ERROR',
          message: 'ClamAV daemon unavailable',
          scannedAt: new Date(),
        };
      },
    );
    const processor = new MalwareScanProcessor(service);
    const abortCtrl = new AbortController();
    await expect(
      processor.handleJob(
        {
          name: DOCUMENT_MALWARE_SCAN_JOB,
          data: jobPayload,
        } as unknown as Job<MalwareScanJobPayload, never>,
        abortCtrl.signal,
      ),
    ).rejects.toThrow(/Malware scan failed/i);
    expect(versionUpdates.length).toBeGreaterThan(0);
    expect(auditLogs.length).toBeGreaterThan(0);
  });

  const runLiveClamav = process.env.RUN_LIVE_CLAMAV_E2E === 'true';
  (runLiveClamav ? it : it.skip)(
    'live ClamAV daemon acceptance: scans clean payload and detects EICAR test signature',
    async () => {
      const adapter = new ClamavScannerAdapter(
        makeClamConfig({
          DOCUMENT_CLAMAV_HOST: process.env.DOCUMENT_CLAMAV_HOST ?? '127.0.0.1',
          DOCUMENT_CLAMAV_PORT: Number(
            process.env.DOCUMENT_CLAMAV_PORT ?? 3310,
          ),
        }),
      );
      expect(await adapter.ping()).toBe(true);

      const cleanRes = await adapter.scanStreamDetailed(
        Readable.from([Buffer.from('OPTICA-LIVE-CLEAN-TEST-BYTES')]),
      );
      expect(cleanRes.verdict).toBe('CLEAN');

      const eicarRes = await adapter.scanStreamDetailed(
        Readable.from([Buffer.from(EICAR_SIGNATURE)]),
      );
      expect(eicarRes.verdict).toBe('INFECTED');
      expect(eicarRes.signature).toBeTruthy();

      // Multi-chunk streamed file (256 KB) succeeds against live clamd
      const largeClean = Buffer.alloc(256 * 1024, 0x41);
      const largeRes = await adapter.scanStreamDetailed(
        Readable.from([
          largeClean.subarray(0, 128 * 1024),
          largeClean.subarray(128 * 1024),
        ]),
      );
      expect(largeRes.verdict).toBe('CLEAN');

      // Exceeding configured maxStreamBytes returns SCAN_ERROR (never CLEAN)
      const boundedAdapter = new ClamavScannerAdapter(
        makeClamConfig({
          DOCUMENT_CLAMAV_HOST: process.env.DOCUMENT_CLAMAV_HOST ?? '127.0.0.1',
          DOCUMENT_CLAMAV_PORT: Number(
            process.env.DOCUMENT_CLAMAV_PORT ?? 3310,
          ),
          DOCUMENT_CLAMAV_MAX_STREAM_BYTES: 4096,
        }),
      );
      const oversizedRes = await boundedAdapter.scanStreamDetailed(
        Readable.from([Buffer.alloc(8192, 0x42)]),
      );
      expect(oversizedRes.verdict).toBe('SCAN_ERROR');
      expect(oversizedRes.message).toMatch(/max stream size/i);
    },
  );
});
