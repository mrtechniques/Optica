import {
  CopyObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { createHash, randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { S3StorageProvider } from './providers/s3-storage.provider';
import {
  StorageAccessDeniedError,
  StorageConfigurationError,
  StorageCrossTenantForbiddenError,
  StorageObjectNotFoundError,
  StorageTimeoutError,
} from './storage-errors';
import { StorageKeyService } from './storage-key.service';

describe('S3StorageProvider (Module 19 Phase 3)', () => {
  const keyService = new StorageKeyService();
  const orgA = randomUUID();
  const orgB = randomUUID();

  function makeProvider(sendImpl: (cmd: unknown) => Promise<unknown>) {
    const mockClient = {
      send: jest.fn(sendImpl),
    } as unknown as S3Client;

    const provider = new S3StorageProvider(
      {
        region: 'ap-south-1',
        bucket: 'optica-private-docs',
        accessKeyId: 'AKIA_TEST_KEY',
        secretAccessKey: 'SECRET_TEST_KEY',
        forcePathStyle: true,
        serverSideEncryption: 'AES256',
      },
      keyService,
      mockClient,
    );
    return { provider, mockClient };
  }

  it('rejects missing S3 configuration', () => {
    expect(
      () =>
        new S3StorageProvider(
          {
            region: '',
            bucket: 'b',
            accessKeyId: 'k',
            secretAccessKey: 's',
            forcePathStyle: false,
          },
          keyService,
        ),
    ).toThrow(StorageConfigurationError);
  });

  it('uploads privately without public ACL and computes SHA-256', async () => {
    const payload = Buffer.from('S3-DOC-BYTES');
    const expectedSha = createHash('sha256').update(payload).digest('hex');
    const key = keyService.generateObjectKey({
      organizationId: orgA,
      extension: 'pdf',
    });

    const sentCommands: unknown[] = [];
    const { provider } = makeProvider((cmd) => {
      sentCommands.push(cmd);
      if (cmd instanceof HeadObjectCommand) {
        return Promise.reject(
          Object.assign(new Error('NotFound'), {
            name: 'NotFound',
            $metadata: { httpStatusCode: 404 },
          }),
        );
      }
      if (cmd instanceof PutObjectCommand) {
        return Promise.resolve({ ETag: '"s3-etag-1"' });
      }
      return Promise.resolve({});
    });

    const res = await provider.putObject({
      key,
      body: payload,
      contentType: 'application/pdf',
      expectedSha256: expectedSha,
    });

    expect(res.provider).toBe('s3');
    expect(res.checksumSha256).toBe(expectedSha);
    expect(res.integrityStatus).toBe('VERIFIED');

    const putCmd = sentCommands.find(
      (c): c is PutObjectCommand => c instanceof PutObjectCommand,
    );
    expect(putCmd).toBeDefined();
    expect(putCmd?.input.ACL).toBeUndefined();
    expect(putCmd?.input.ServerSideEncryption).toBe('AES256');
  });

  it('streams getObject, headObject, deleteObject, and verifyChecksum without trusting ETag', async () => {
    const payload = Buffer.from('STREAMED-FROM-S3');
    const expectedSha = createHash('sha256').update(payload).digest('hex');
    const key = keyService.generateObjectKey({ organizationId: orgA });

    const { provider } = makeProvider((cmd) => {
      if (cmd instanceof HeadObjectCommand) {
        return Promise.resolve({
          ContentLength: payload.length,
          ContentType: 'application/pdf',
          ETag: '"not-a-sha256"',
        });
      }
      if (cmd instanceof GetObjectCommand) {
        return Promise.resolve({
          Body: Readable.from([payload]),
          ContentLength: payload.length,
          ContentType: 'application/pdf',
        });
      }
      if (cmd instanceof DeleteObjectCommand) {
        return Promise.resolve({});
      }
      return Promise.resolve({});
    });

    const head = await provider.headObject(key);
    expect(head.exists).toBe(true);
    expect(head.checksumSha256).toBeUndefined();

    const verified = await provider.verifyChecksum(key, expectedSha);
    expect(verified.status).toBe('VERIFIED');

    await expect(provider.deleteObject(key)).resolves.toBeUndefined();
  });

  it('maps NoSuchKey, AccessDenied, and TimeoutError cleanly', async () => {
    const key = keyService.generateObjectKey({ organizationId: orgA });

    const notFound = makeProvider(() =>
      Promise.reject(
        Object.assign(new Error('NoSuchKey'), {
          Code: 'NoSuchKey',
          $metadata: { httpStatusCode: 404 },
        }),
      ),
    );
    await expect(notFound.provider.getObject(key)).rejects.toThrow(
      StorageObjectNotFoundError,
    );

    const denied = makeProvider(() =>
      Promise.reject(
        Object.assign(new Error('AccessDenied'), {
          Code: 'AccessDenied',
          $metadata: { httpStatusCode: 403 },
        }),
      ),
    );
    await expect(denied.provider.getObject(key)).rejects.toThrow(
      StorageAccessDeniedError,
    );

    const timedOut = makeProvider(() =>
      Promise.reject(
        Object.assign(new Error('TimeoutError'), { name: 'TimeoutError' }),
      ),
    );
    await expect(timedOut.provider.getObject(key)).rejects.toThrow(
      StorageTimeoutError,
    );
  });

  it('blocks cross-tenant copyObject and checks health without leaking credentials', async () => {
    const src = keyService.generateObjectKey({ organizationId: orgA });
    const dstOther = keyService.generateObjectKey({ organizationId: orgB });
    const { provider } = makeProvider((cmd) => {
      if (
        cmd instanceof HeadBucketCommand ||
        cmd instanceof CopyObjectCommand
      ) {
        return Promise.resolve({});
      }
      return Promise.resolve({});
    });

    await expect(
      provider.copyObject({
        organizationId: orgA,
        sourceKey: src,
        destinationKey: dstOther,
      }),
    ).rejects.toThrow(StorageCrossTenantForbiddenError);

    const health = await provider.healthCheck();
    expect(health.healthy).toBe(true);
    expect(JSON.stringify(health)).not.toContain('SECRET_TEST_KEY');
    expect(JSON.stringify(health)).not.toContain('AKIA_TEST_KEY');
  });
});
