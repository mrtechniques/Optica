import { createHash, randomUUID } from 'node:crypto';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { Readable } from 'node:stream';
import { LocalStorageProvider } from './providers/local-storage.provider';
import {
  StorageChecksumMismatchError,
  StorageConfigurationError,
  StorageCrossTenantForbiddenError,
  StorageObjectAlreadyExistsError,
  StorageObjectNotFoundError,
  StoragePathTraversalError,
} from './storage-errors';
import { StorageKeyService } from './storage-key.service';

async function streamToBuffer(stream: Readable): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(
      Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array),
    );
  }
  return Buffer.concat(chunks);
}

describe('LocalStorageProvider (Module 19 Phase 3)', () => {
  let tempRoot: string;
  let keyService: StorageKeyService;
  let provider: LocalStorageProvider;
  const orgA = randomUUID();
  const orgB = randomUUID();

  beforeEach(async () => {
    tempRoot = await fs.mkdtemp(
      path.join(os.tmpdir(), 'optica-local-storage-'),
    );
    keyService = new StorageKeyService();
    provider = new LocalStorageProvider(tempRoot, keyService);
  });

  afterEach(async () => {
    await fs.rm(tempRoot, { recursive: true, force: true });
  });

  it('rejects empty storage root', () => {
    expect(() => new LocalStorageProvider('   ', keyService)).toThrow(
      StorageConfigurationError,
    );
  });

  it('streams write, reads back object, computes and verifies SHA-256', async () => {
    const payload = Buffer.from('OPTICA-LOCAL-STORAGE-TEST-PAYLOAD');
    const expectedSha = createHash('sha256').update(payload).digest('hex');
    const key = keyService.generateObjectKey({
      organizationId: orgA,
      extension: 'pdf',
    });

    const putRes = await provider.putObject({
      key,
      body: Readable.from([payload.subarray(0, 10), payload.subarray(10)]),
      contentType: 'application/pdf',
      expectedSha256: expectedSha,
    });

    expect(putRes.provider).toBe('local');
    expect(putRes.sizeBytes).toBe(payload.length);
    expect(putRes.checksumSha256).toBe(expectedSha);
    expect(putRes.integrityStatus).toBe('VERIFIED');

    const head = await provider.headObject(key);
    expect(head.exists).toBe(true);
    expect(head.sizeBytes).toBe(payload.length);

    const got = await provider.getObject(key);
    const readBack = await streamToBuffer(got.stream);
    expect(readBack.equals(payload)).toBe(true);

    const verified = await provider.verifyChecksum(key, expectedSha);
    expect(verified.status).toBe('VERIFIED');

    const unverified = await provider.verifyChecksum(key);
    expect(unverified.status).toBe('UNVERIFIED');
    expect(unverified.actualSha256).toBe(expectedSha);
  });

  it('cleans up temp file and throws on checksum mismatch', async () => {
    const key = keyService.generateObjectKey({
      organizationId: orgA,
      extension: 'txt',
    });

    await expect(
      provider.putObject({
        key,
        body: Buffer.from('hello'),
        contentType: 'text/plain',
        expectedSha256: '0'.repeat(64),
      }),
    ).rejects.toThrow(StorageChecksumMismatchError);

    expect(await provider.objectExists(key)).toBe(false);
  });

  it('rejects duplicate object key when overwrite is false', async () => {
    const key = keyService.generateObjectKey({ organizationId: orgA });
    await provider.putObject({
      key,
      body: Buffer.from('first'),
      contentType: 'text/plain',
    });

    await expect(
      provider.putObject({
        key,
        body: Buffer.from('second'),
        contentType: 'text/plain',
      }),
    ).rejects.toThrow(StorageObjectAlreadyExistsError);
  });

  it('throws StorageObjectNotFoundError on missing object and supports idempotent delete', async () => {
    const missingKey = keyService.generateObjectKey({ organizationId: orgA });
    await expect(provider.getObject(missingKey)).rejects.toThrow(
      StorageObjectNotFoundError,
    );
    expect(await provider.headObject(missingKey)).toEqual({ exists: false });
    await expect(provider.deleteObject(missingKey)).resolves.toBeUndefined();
  });

  it('rejects path traversal and absolute path injection', async () => {
    await expect(
      provider.putObject({
        key: `${orgA}/../../etc/passwd`,
        body: Buffer.from('bad'),
        contentType: 'text/plain',
      }),
    ).rejects.toThrow(StoragePathTraversalError);

    await expect(provider.getObject('/abs/path/secret.txt')).rejects.toThrow(
      StoragePathTraversalError,
    );
  });

  it('prevents cross-tenant copyObject and allows same-tenant copy', async () => {
    const srcKey = keyService.generateObjectKey({ organizationId: orgA });
    const dstSame = keyService.generateObjectKey({
      organizationId: orgA,
      versionNumber: 2,
    });
    const dstOther = keyService.generateObjectKey({ organizationId: orgB });

    await provider.putObject({
      key: srcKey,
      body: Buffer.from('tenant-a-data'),
      contentType: 'text/plain',
    });

    await expect(
      provider.copyObject({
        organizationId: orgA,
        sourceKey: srcKey,
        destinationKey: dstOther,
      }),
    ).rejects.toThrow(StorageCrossTenantForbiddenError);

    await provider.copyObject({
      organizationId: orgA,
      sourceKey: srcKey,
      destinationKey: dstSame,
    });
    expect(await provider.objectExists(dstSame)).toBe(true);
  });

  it('handles concurrent writes safely and reports healthy check without exposing paths', async () => {
    const writes = Array.from({ length: 5 }, (_, idx) => {
      const k = keyService.generateObjectKey({
        organizationId: orgA,
        versionNumber: idx + 1,
      });
      return provider.putObject({
        key: k,
        body: Buffer.from(`concurrent-${idx}`),
        contentType: 'text/plain',
      });
    });

    const results = await Promise.all(writes);
    expect(results).toHaveLength(5);

    const health = await provider.healthCheck();
    expect(health.healthy).toBe(true);
    expect(health.message).not.toContain(tempRoot);
  });
});
