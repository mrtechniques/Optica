import {
  CopyObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { ConfigService } from '@nestjs/config';
import { createHash, randomUUID } from 'node:crypto';
import { PassThrough, Readable } from 'node:stream';
import {
  DEFAULT_S3_REQUEST_TIMEOUT_MS,
  S3StorageProvider,
} from './providers/s3-storage.provider';
import { StorageConfigService } from './storage-config.service';
import {
  StorageAccessDeniedError,
  StorageChecksumMismatchError,
  StorageConfigurationError,
  StorageCrossTenantForbiddenError,
  StorageError,
  StorageObjectAlreadyExistsError,
  StorageObjectNotFoundError,
  StorageProviderUnavailableError,
  StorageTimeoutError,
} from './storage-errors';
import { classifyStorageIoOutcome } from './storage-io-outcome.util';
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

  it('L-01: sends IfNoneMatch="*" when overwrite=false and maps 412 PreconditionFailed to StorageObjectAlreadyExistsError', async () => {
    const payload = Buffer.from('CONDITIONAL-PUT');
    const key = keyService.generateObjectKey({ organizationId: orgA });
    const sentCommands: unknown[] = [];

    const { provider: okProvider } = makeProvider((cmd) => {
      sentCommands.push(cmd);
      if (cmd instanceof PutObjectCommand) {
        return Promise.resolve({ ETag: '"etag-cond"' });
      }
      return Promise.resolve({});
    });

    await okProvider.putObject({
      key,
      body: payload,
      contentType: 'application/pdf',
      overwrite: false,
    });
    const putCmd = sentCommands.find(
      (c): c is PutObjectCommand => c instanceof PutObjectCommand,
    );
    expect(putCmd?.input.IfNoneMatch).toBe('*');

    const { provider: conflictProvider } = makeProvider((cmd) => {
      if (cmd instanceof PutObjectCommand) {
        return Promise.reject(
          Object.assign(new Error('PreconditionFailed'), {
            name: 'PreconditionFailed',
            $metadata: { httpStatusCode: 412 },
          }),
        );
      }
      return Promise.resolve({});
    });

    await expect(
      conflictProvider.putObject({
        key,
        body: payload,
        contentType: 'application/pdf',
        overwrite: false,
      }),
    ).rejects.toThrow(StorageObjectAlreadyExistsError);
  });

  it('M-02: deletes object on checksum mismatch and surfaces cleanupDeleteFailed without leaking credentials if delete fails', async () => {
    const payload = Buffer.from('MISMATCH-BYTES');
    const wrongSha = '0'.repeat(64);
    const key = keyService.generateObjectKey({ organizationId: orgA });

    const deletedKeys: string[] = [];
    const { provider: cleanProvider } = makeProvider((cmd) => {
      if (cmd instanceof PutObjectCommand) {
        return Promise.resolve({ ETag: '"etag-bad"' });
      }
      if (cmd instanceof DeleteObjectCommand) {
        deletedKeys.push(cmd.input.Key ?? '');
        return Promise.resolve({});
      }
      return Promise.resolve({});
    });

    try {
      await cleanProvider.putObject({
        key,
        body: payload,
        contentType: 'application/pdf',
        expectedSha256: wrongSha,
      });
      throw new Error('Expected mismatch');
    } catch (err) {
      expect(err).toBeInstanceOf(StorageChecksumMismatchError);
      expect((err as StorageChecksumMismatchError).cleanupDeleteFailed).toBe(
        false,
      );
    }
    expect(deletedKeys).toEqual([key]);

    const { provider: failingDeleteProvider } = makeProvider((cmd) => {
      if (cmd instanceof PutObjectCommand) {
        return Promise.resolve({ ETag: '"etag-bad-2"' });
      }
      if (cmd instanceof DeleteObjectCommand) {
        return Promise.reject(
          Object.assign(new Error('ServiceUnavailable'), {
            name: 'ServiceUnavailable',
            $metadata: { httpStatusCode: 503 },
          }),
        );
      }
      return Promise.resolve({});
    });

    try {
      await failingDeleteProvider.putObject({
        key,
        body: payload,
        contentType: 'application/pdf',
        expectedSha256: wrongSha,
      });
      throw new Error('Expected mismatch');
    } catch (err) {
      expect(err).toBeInstanceOf(StorageChecksumMismatchError);
      expect((err as StorageChecksumMismatchError).cleanupDeleteFailed).toBe(
        true,
      );
    }
  });

  describe('Phase 6.4.4.2.5 OCI Readiness Hardening', () => {
    it('supports known-length buffer uploads with ContentLength and IfNoneMatch', async () => {
      const payload = Buffer.from('KNOWN-LEN-BUFFER');
      const expectedSha = createHash('sha256').update(payload).digest('hex');
      const key = keyService.generateObjectKey({
        organizationId: orgA,
        extension: 'pdf',
      });

      let capturedCmd: PutObjectCommand | undefined;
      const { provider } = makeProvider((cmd) => {
        if (cmd instanceof PutObjectCommand) {
          capturedCmd = cmd;
          return Promise.resolve({ ETag: '"buf-etag"' });
        }
        return Promise.resolve({});
      });

      const res = await provider.putObject({
        key,
        body: payload,
        contentType: 'application/pdf',
        contentLength: payload.length,
        expectedSha256: expectedSha,
        overwrite: false,
      });

      expect(res.sizeBytes).toBe(payload.length);
      expect(res.checksumSha256).toBe(expectedSha);
      expect(res.integrityStatus).toBe('VERIFIED');
      expect(capturedCmd?.input.ContentLength).toBe(payload.length);
      expect(capturedCmd?.input.IfNoneMatch).toBe('*');
    });

    it('streams known-length uploads without buffering and preserves SHA-256 and ContentLength', async () => {
      const chunk1 = Buffer.from('OCI-STREAM-PART-1-');
      const chunk2 = Buffer.from('OCI-STREAM-PART-2');
      const fullPayload = Buffer.concat([chunk1, chunk2]);
      const expectedSha = createHash('sha256')
        .update(fullPayload)
        .digest('hex');
      const key = keyService.generateObjectKey({
        organizationId: orgA,
        extension: 'pdf',
      });

      let capturedCmd: PutObjectCommand | undefined;
      const { provider } = makeProvider(async (cmd) => {
        if (cmd instanceof PutObjectCommand) {
          capturedCmd = cmd;
          expect(Buffer.isBuffer(cmd.input.Body)).toBe(false);
          const stream = cmd.input.Body as Readable;
          for await (const chunk of stream) {
            expect(Buffer.isBuffer(chunk) || typeof chunk === 'string').toBe(
              true,
            );
          }
          return { ETag: '"stream-etag"' };
        }
        return {};
      });

      const res = await provider.putObject({
        key,
        body: Readable.from([chunk1, chunk2]),
        contentType: 'application/pdf',
        contentLength: fullPayload.length,
        expectedSha256: expectedSha,
        overwrite: false,
      });

      expect(capturedCmd?.input.ContentLength).toBe(fullPayload.length);
      expect(capturedCmd?.input.IfNoneMatch).toBe('*');
      expect(res.sizeBytes).toBe(fullPayload.length);
      expect(res.checksumSha256).toBe(expectedSha);
      expect(res.integrityStatus).toBe('VERIFIED');
    });

    it('attaches x-amz-decoded-content-length middleware for aws-chunked requests', async () => {
      let registeredMiddleware:
        | ((
            next: (args: unknown) => Promise<unknown>,
          ) => (args: unknown) => Promise<unknown>)
        | undefined;
      const mockClient = {
        send: jest.fn(),
        middlewareStack: {
          add: jest.fn((fn: typeof registeredMiddleware) => {
            registeredMiddleware = fn;
          }),
        },
      } as unknown as S3Client;

      new S3StorageProvider(
        {
          region: 'ap-hyderabad-1',
          bucket: 'optica-docs',
          accessKeyId: 'AKIA_TEST',
          secretAccessKey: 'SECRET_TEST',
          forcePathStyle: true,
        },
        keyService,
        mockClient,
      );

      expect(registeredMiddleware).toBeDefined();
      const nextMock = jest.fn((args: unknown) => Promise.resolve(args));
      const handler = registeredMiddleware!(nextMock);
      const args = {
        input: { ContentLength: 4096 },
        request: {
          headers: {
            'content-encoding': 'aws-chunked',
          } as Record<string, string>,
        },
      };
      await handler(args);
      expect(args.request.headers['x-amz-decoded-content-length']).toBe('4096');
    });

    it('rejects missing or invalid contentLength on S3 uploads', async () => {
      const key = keyService.generateObjectKey({
        organizationId: orgA,
        extension: 'pdf',
      });
      const { provider, mockClient } = makeProvider(() =>
        Promise.resolve({ ETag: '"unused"' }),
      );

      // Missing contentLength on stream
      await expect(
        provider.putObject({
          key,
          body: Readable.from([Buffer.from('abc')]),
          contentType: 'application/pdf',
        }),
      ).rejects.toBeInstanceOf(StorageConfigurationError);

      // Negative contentLength
      await expect(
        provider.putObject({
          key,
          body: Readable.from([Buffer.from('abc')]),
          contentType: 'application/pdf',
          contentLength: -1,
        }),
      ).rejects.toBeInstanceOf(StorageConfigurationError);

      // NaN / non-integer contentLength
      await expect(
        provider.putObject({
          key,
          body: Readable.from([Buffer.from('abc')]),
          contentType: 'application/pdf',
          contentLength: 12.5,
        }),
      ).rejects.toBeInstanceOf(StorageConfigurationError);

      // Buffer length mismatch
      await expect(
        provider.putObject({
          key,
          body: Buffer.from('abc'),
          contentType: 'application/pdf',
          contentLength: 99,
        }),
      ).rejects.toBeInstanceOf(StorageConfigurationError);

      expect((mockClient.send as jest.Mock).mock.calls.length).toBe(0);
    });

    it('propagates stream failure before upload completes and classifies outcome safely', async () => {
      const key = keyService.generateObjectKey({
        organizationId: orgA,
        extension: 'pdf',
      });

      const { provider } = makeProvider(async (cmd) => {
        if (cmd instanceof PutObjectCommand) {
          const stream = cmd.input.Body as Readable;
          for await (const chunk of stream) {
            expect(chunk).toBeDefined();
          }
        }
        return {};
      });

      const failingStream = new PassThrough();
      setImmediate(() => {
        failingStream.destroy(new Error('Premature client stream reset'));
      });

      let caught: unknown;
      try {
        await provider.putObject({
          key,
          body: failingStream,
          contentType: 'application/pdf',
          contentLength: 128,
        });
      } catch (err) {
        caught = err;
      }

      expect(caught).toBeInstanceOf(StorageError);
      expect(classifyStorageIoOutcome(caught)).toBe('UNKNOWN_OUTCOME');
    });

    it('classifies timeout after upload begins as CLIENT_TIMEOUT', async () => {
      const key = keyService.generateObjectKey({
        organizationId: orgA,
        extension: 'pdf',
      });
      const { provider } = makeProvider(() =>
        Promise.reject(
          Object.assign(new Error('Request timed out'), {
            name: 'TimeoutError',
            code: 'ETIMEDOUT',
          }),
        ),
      );

      let caught: unknown;
      try {
        await provider.putObject({
          key,
          body: Buffer.from('TIMEOUT-PAYLOAD'),
          contentType: 'application/pdf',
        });
      } catch (err) {
        caught = err;
      }

      expect(caught).toBeInstanceOf(StorageTimeoutError);
      expect(classifyStorageIoOutcome(caught)).toBe('CLIENT_TIMEOUT');
    });

    it('distinguishes provider-confirmed success, provider-confirmed failure, and uncertain I/O outcomes', async () => {
      const key = keyService.generateObjectKey({
        organizationId: orgA,
        extension: 'pdf',
      });
      const payload = Buffer.from('OUTCOME-TEST');

      // Provider-confirmed success
      const { provider: okProvider } = makeProvider(() =>
        Promise.resolve({ ETag: '"ok-etag"' }),
      );
      const okRes = await okProvider.putObject({
        key,
        body: payload,
        contentType: 'application/pdf',
        expectedSha256: createHash('sha256').update(payload).digest('hex'),
      });
      expect(okRes.integrityStatus).toBe('VERIFIED');

      // Provider-confirmed failure (AccessDenied 403 / PreconditionFailed 412)
      const { provider: deniedProvider } = makeProvider(() =>
        Promise.reject(
          Object.assign(new Error('AccessDenied'), {
            name: 'AccessDenied',
            $metadata: { httpStatusCode: 403 },
          }),
        ),
      );
      let deniedErr: unknown;
      try {
        await deniedProvider.putObject({
          key,
          body: payload,
          contentType: 'application/pdf',
        });
      } catch (err) {
        deniedErr = err;
      }
      expect(deniedErr).toBeInstanceOf(StorageAccessDeniedError);
      expect(classifyStorageIoOutcome(deniedErr)).toBe(
        'PROVIDER_CONFIRMED_FAILURE',
      );

      // Uncertain I/O: CONNECTION_LOST (ECONNRESET)
      const { provider: resetProvider } = makeProvider(() =>
        Promise.reject(
          Object.assign(new Error('socket hang up'), { code: 'ECONNRESET' }),
        ),
      );
      let resetErr: unknown;
      try {
        await resetProvider.putObject({
          key,
          body: payload,
          contentType: 'application/pdf',
        });
      } catch (err) {
        resetErr = err;
      }
      expect(resetErr).toBeInstanceOf(StorageProviderUnavailableError);
      expect(classifyStorageIoOutcome(resetErr)).toBe('CONNECTION_LOST');

      // Uncertain I/O: UNKNOWN_OUTCOME (500 InternalError)
      const { provider: unknownProvider } = makeProvider(() =>
        Promise.reject(
          Object.assign(new Error('InternalError'), {
            name: 'InternalError',
            $metadata: { httpStatusCode: 500 },
          }),
        ),
      );
      let unknownErr: unknown;
      try {
        await unknownProvider.putObject({
          key,
          body: payload,
          contentType: 'application/pdf',
        });
      } catch (err) {
        unknownErr = err;
      }
      expect(unknownErr).toBeInstanceOf(StorageError);
      expect(classifyStorageIoOutcome(unknownErr)).toBe('UNKNOWN_OUTCOME');
    });

    it('wires DOCUMENT_S3_REQUEST_TIMEOUT_MS with validation and safe default', () => {
      const baseEnv: Record<string, string | undefined> = {
        DOCUMENT_S3_REGION: 'ap-hyderabad-1',
        DOCUMENT_S3_BUCKET: 'optica-bucket',
        DOCUMENT_S3_ACCESS_KEY_ID: 'AKIA_KEY',
        DOCUMENT_S3_SECRET_ACCESS_KEY: 'SECRET_KEY',
        DOCUMENT_S3_FORCE_PATH_STYLE: 'true',
      };

      const defaultCfg = new StorageConfigService({
        get: (k: string) => baseEnv[k],
      } as unknown as ConfigService);
      expect(defaultCfg.getS3Config().requestTimeoutMs).toBe(
        DEFAULT_S3_REQUEST_TIMEOUT_MS,
      );

      const customCfg = new StorageConfigService({
        get: (k: string) =>
          k === 'DOCUMENT_S3_REQUEST_TIMEOUT_MS' ? '45000' : baseEnv[k],
      } as unknown as ConfigService);
      expect(customCfg.getS3Config().requestTimeoutMs).toBe(45000);

      const invalidLowCfg = new StorageConfigService({
        get: (k: string) =>
          k === 'DOCUMENT_S3_REQUEST_TIMEOUT_MS' ? '100' : baseEnv[k],
      } as unknown as ConfigService);
      expect(() => invalidLowCfg.getS3Config()).toThrow(
        StorageConfigurationError,
      );

      const invalidNanCfg = new StorageConfigService({
        get: (k: string) =>
          k === 'DOCUMENT_S3_REQUEST_TIMEOUT_MS' ? 'not-a-number' : baseEnv[k],
      } as unknown as ConfigService);
      expect(() => invalidNanCfg.getS3Config()).toThrow(
        StorageConfigurationError,
      );

      const s3Default = new S3StorageProvider(
        defaultCfg.getS3Config(),
        keyService,
      );
      expect(s3Default.requestTimeoutMs).toBe(DEFAULT_S3_REQUEST_TIMEOUT_MS);

      expect(
        () =>
          new S3StorageProvider(
            { ...defaultCfg.getS3Config(), requestTimeoutMs: 50 },
            keyService,
          ),
      ).toThrow(StorageConfigurationError);
    });

    it('preserves overwrite:false conditional write protection (IfNoneMatch: *)', async () => {
      const key = keyService.generateObjectKey({
        organizationId: orgA,
        extension: 'pdf',
      });
      let seenIfNoneMatch: string | undefined;
      const { provider } = makeProvider((cmd) => {
        if (cmd instanceof PutObjectCommand) {
          seenIfNoneMatch = cmd.input.IfNoneMatch;
          return Promise.reject(
            Object.assign(new Error('PreconditionFailed'), {
              name: 'PreconditionFailed',
              $metadata: { httpStatusCode: 412 },
            }),
          );
        }
        return Promise.resolve({});
      });

      await expect(
        provider.putObject({
          key,
          body: Buffer.from('NO-OVERWRITE'),
          contentType: 'application/pdf',
          overwrite: false,
        }),
      ).rejects.toBeInstanceOf(StorageObjectAlreadyExistsError);
      expect(seenIfNoneMatch).toBe('*');
    });

    it('rejects short and oversized streams and deletes uploaded object', async () => {
      const key = keyService.generateObjectKey({
        organizationId: orgA,
        extension: 'pdf',
      });
      const deletedKeys: string[] = [];
      const { provider } = makeProvider(async (cmd) => {
        if (cmd instanceof PutObjectCommand) {
          const stream = cmd.input.Body as Readable;
          for await (const chunk of stream) {
            expect(chunk).toBeDefined();
          }
          return { ETag: '"len-mismatch"' };
        }
        if (cmd instanceof DeleteObjectCommand && cmd.input.Key) {
          deletedKeys.push(cmd.input.Key);
        }
        return {};
      });

      // Short stream: declared 20 bytes, actually 5 bytes
      await expect(
        provider.putObject({
          key,
          body: Readable.from([Buffer.from('SHORT')]),
          contentType: 'application/pdf',
          contentLength: 20,
          overwrite: false,
        }),
      ).rejects.toBeInstanceOf(StorageConfigurationError);

      // Oversized stream: declared 4 bytes, actually 9 bytes
      await expect(
        provider.putObject({
          key,
          body: Readable.from([Buffer.from('OVERSIZED')]),
          contentType: 'application/pdf',
          contentLength: 4,
          overwrite: false,
        }),
      ).rejects.toBeInstanceOf(StorageConfigurationError);

      // Unsafe integer contentLength rejected pre-upload
      await expect(
        provider.putObject({
          key,
          body: Readable.from([Buffer.from('SAFE')]),
          contentType: 'application/pdf',
          contentLength: Number.MAX_SAFE_INTEGER + 1,
          overwrite: false,
        }),
      ).rejects.toBeInstanceOf(StorageConfigurationError);

      expect(deletedKeys).toEqual([key, key]);
    });

    it('verifies real AWS SDK v3 middleware ordering, x-amz-decoded-content-length before SigV4 signing, checksums, and If-None-Match', async () => {
      const payload = Buffer.from('REAL-AWS-SDK-STREAMED-PAYLOAD');
      const expectedSha = createHash('sha256').update(payload).digest('hex');
      const key = keyService.generateObjectKey({
        organizationId: orgA,
        extension: 'pdf',
      });

      let capturedRequest:
        | {
            method?: string;
            headers: Record<string, string>;
            body?: unknown;
          }
        | undefined;

      const realClient = new S3Client({
        region: 'ap-hyderabad-1',
        endpoint:
          'https://testns.compat.objectstorage.ap-hyderabad-1.oci.customer-oci.com',
        forcePathStyle: true,
        credentials: {
          accessKeyId: 'AKIA_TEST_KEY',
          secretAccessKey: 'SECRET_TEST_KEY',
        },
        requestHandler: {
          handle: async (httpRequest: {
            method?: string;
            headers: Record<string, string>;
            body?: unknown;
          }) => {
            if (
              httpRequest.body &&
              typeof (httpRequest.body as Readable)[Symbol.asyncIterator] ===
                'function'
            ) {
              for await (const chunk of httpRequest.body as AsyncIterable<unknown>) {
                expect(chunk).toBeDefined();
              }
            }
            capturedRequest = {
              method: httpRequest.method,
              headers: { ...httpRequest.headers },
            };
            return {
              response: {
                statusCode: 200,
                headers: { etag: '"real-sdk-etag"' },
                body: Readable.from([]),
              },
            };
          },
        },
      });

      const provider = new S3StorageProvider(
        {
          endpoint:
            'https://testns.compat.objectstorage.ap-hyderabad-1.oci.customer-oci.com',
          region: 'ap-hyderabad-1',
          bucket: 'optica-private-docs',
          accessKeyId: 'AKIA_TEST_KEY',
          secretAccessKey: 'SECRET_TEST_KEY',
          forcePathStyle: true,
        },
        keyService,
        realClient,
      );

      const res = await provider.putObject({
        key,
        body: Readable.from([payload]),
        contentType: 'application/pdf',
        contentLength: payload.length,
        expectedSha256: expectedSha,
        overwrite: false,
      });

      expect(res.integrityStatus).toBe('VERIFIED');
      expect(res.sizeBytes).toBe(payload.length);
      expect(capturedRequest).toBeDefined();

      const lowerHeaders: Record<string, string> = {};
      for (const [k, v] of Object.entries(capturedRequest!.headers)) {
        lowerHeaders[k.toLowerCase()] = v;
      }

      // 1. If-None-Match: * intact
      expect(lowerHeaders['if-none-match']).toBe('*');

      // 2. Checksum middleware (WHEN_SUPPORTED) intact
      expect(
        lowerHeaders['x-amz-sdk-checksum-algorithm'] ??
          lowerHeaders['x-amz-trailer'],
      ).toBeDefined();

      // 3. aws-chunked + x-amz-decoded-content-length matches ContentLength and is signed
      expect(lowerHeaders['content-encoding']).toContain('aws-chunked');
      expect(lowerHeaders['x-amz-decoded-content-length']).toBe(
        String(payload.length),
      );
      expect(lowerHeaders['authorization']).toContain('SignedHeaders=');
      const signedHeadersMatch = lowerHeaders['authorization'].match(
        /SignedHeaders=([^,\s]+)/,
      );
      expect(signedHeadersMatch?.[1]?.split(';')).toContain(
        'x-amz-decoded-content-length',
      );
    });
  });
});
