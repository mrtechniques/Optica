import { HttpException } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { IStorageProvider } from '../interfaces/storage-provider.interface';
import type {
  CopyObjectInput,
  GetObjectResult,
  HeadObjectResult,
  ListedStorageObject,
  ListObjectsPageOptions,
  ListObjectsPageResult,
  PutObjectInput,
  PutObjectResult,
  StorageHealthResult,
  VerifyChecksumResult,
} from '../interfaces/storage.types';
import {
  StorageAccessDeniedError,
  StorageChecksumMismatchError,
  StorageConfigurationError,
  StorageError,
  StorageInsufficientSpaceError,
  StorageObjectAlreadyExistsError,
  StorageObjectNotFoundError,
  StoragePathTraversalError,
} from '../storage-errors';
import { StorageKeyService } from '../storage-key.service';

export class LocalStorageProvider implements IStorageProvider {
  readonly providerName = 'local' as const;
  private readonly resolvedRoot: string;

  constructor(
    rootDir: string,
    private readonly keyService: StorageKeyService,
  ) {
    if (!rootDir || !rootDir.trim()) {
      throw new StorageConfigurationError(
        'DOCUMENT_LOCAL_STORAGE_ROOT must not be empty',
      );
    }
    this.resolvedRoot = path.resolve(rootDir.trim());
  }

  private async ensureDirectory(dirPath: string): Promise<void> {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        await fs.mkdir(dirPath, { recursive: true });
        return;
      } catch (err) {
        const code = (err as NodeJS.ErrnoException)?.code;
        if (code === 'EEXIST') return;
        if (code === 'EPERM' && attempt < 2) {
          const stat = await fs.stat(dirPath).catch(() => null);
          if (stat?.isDirectory()) return;
          await new Promise((r) => setTimeout(r, 10 * (attempt + 1)));
          continue;
        }
        throw err;
      }
    }
  }

  private async ensureRootReady(): Promise<string> {
    try {
      await this.ensureDirectory(this.resolvedRoot);
      const stat = await fs.lstat(this.resolvedRoot);
      if (stat.isSymbolicLink() || !stat.isDirectory()) {
        throw new StorageConfigurationError(
          'Local storage root must be a real directory',
        );
      }
      return await fs.realpath(this.resolvedRoot);
    } catch (err) {
      if (err instanceof StorageError) throw err;
      throw this.mapFsError(err, 'storage-root');
    }
  }

  private async resolveSafePath(
    key: string,
    options?: { mustExist?: boolean },
  ): Promise<{ targetPath: string; rootRealPath: string }> {
    const normalizedKey = this.keyService.normalizeAndValidateKey(key);
    const rootRealPath = await this.ensureRootReady();
    const targetPath = path.resolve(rootRealPath, normalizedKey);

    if (
      targetPath !== rootRealPath &&
      !targetPath.startsWith(`${rootRealPath}${path.sep}`)
    ) {
      throw new StoragePathTraversalError();
    }

    // Verify no existing parent directory or target is a symlink escaping rootRealPath
    const segments = normalizedKey.split('/');
    let current = rootRealPath;
    for (let i = 0; i < segments.length; i += 1) {
      current = path.join(current, segments[i]);
      try {
        const stat = await fs.lstat(current);
        if (stat.isSymbolicLink()) {
          throw new StoragePathTraversalError(
            'Symbolic links are not permitted inside local document storage',
          );
        }
        const real = await fs.realpath(current);
        if (
          real !== rootRealPath &&
          !real.startsWith(`${rootRealPath}${path.sep}`)
        ) {
          throw new StoragePathTraversalError(
            'Resolved storage path escapes configured root',
          );
        }
      } catch (err) {
        if (err instanceof StorageError) throw err;
        const code = (err as NodeJS.ErrnoException)?.code;
        if (code === 'ENOENT') {
          if (options?.mustExist) {
            throw new StorageObjectNotFoundError(normalizedKey, err);
          }
          break;
        }
        throw this.mapFsError(err, normalizedKey);
      }
    }

    return { targetPath, rootRealPath };
  }

  private mapFsError(err: unknown, key: string): StorageError {
    if (err instanceof StorageError) return err;
    if (err instanceof HttpException) throw err;
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === 'ENOENT') {
      return new StorageObjectNotFoundError(key, err);
    }
    if (code === 'EACCES' || code === 'EPERM') {
      return new StorageAccessDeniedError(
        'Local storage filesystem permission denied',
        err,
      );
    }
    if (code === 'ENOSPC' || code === 'EDQUOT') {
      return new StorageInsufficientSpaceError(
        'Insufficient disk space in local storage',
        err,
      );
    }
    return new StorageError(
      'STORAGE_IO_ERROR',
      'Local storage I/O operation failed',
      { retryable: false, cause: err },
    );
  }

  async putObject(input: PutObjectInput): Promise<PutObjectResult> {
    const normalizedKey = this.keyService.normalizeAndValidateKey(input.key);
    const { targetPath } = await this.resolveSafePath(normalizedKey);

    if (!input.overwrite) {
      try {
        await fs.lstat(targetPath);
        throw new StorageObjectAlreadyExistsError(normalizedKey);
      } catch (err) {
        if (err instanceof StorageError) throw err;
        if ((err as NodeJS.ErrnoException)?.code !== 'ENOENT') {
          throw this.mapFsError(err, normalizedKey);
        }
      }
    }

    await this.ensureDirectory(path.dirname(targetPath));
    const tempPath = `${targetPath}.tmp-${randomUUID()}`;
    const hash = createHash('sha256');
    let sizeBytes = 0;

    const sourceStream = Buffer.isBuffer(input.body)
      ? Readable.from([input.body])
      : input.body;

    sourceStream.on('data', (chunk: Buffer | string) => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      sizeBytes += buf.length;
      hash.update(buf);
    });

    try {
      await pipeline(
        sourceStream,
        createWriteStream(tempPath, { flags: 'wx', mode: 0o640 }),
      );

      const checksumSha256 = hash.digest('hex');
      if (
        input.expectedSha256 &&
        input.expectedSha256.toLowerCase() !== checksumSha256.toLowerCase()
      ) {
        await fs.unlink(tempPath).catch(() => undefined);
        throw new StorageChecksumMismatchError(normalizedKey);
      }

      if (!input.overwrite) {
        try {
          await fs.lstat(targetPath);
          await fs.unlink(tempPath).catch(() => undefined);
          throw new StorageObjectAlreadyExistsError(normalizedKey);
        } catch (err) {
          if (err instanceof StorageError) throw err;
          if ((err as NodeJS.ErrnoException)?.code !== 'ENOENT') {
            throw this.mapFsError(err, normalizedKey);
          }
        }
      }

      await fs.rename(tempPath, targetPath);

      return {
        provider: this.providerName,
        key: normalizedKey,
        sizeBytes,
        checksumSha256,
        integrityStatus: input.expectedSha256 ? 'VERIFIED' : 'UNVERIFIED',
      };
    } catch (err) {
      await fs.unlink(tempPath).catch(() => undefined);
      throw this.mapFsError(err, normalizedKey);
    }
  }

  async getObject(key: string): Promise<GetObjectResult> {
    const normalizedKey = this.keyService.normalizeAndValidateKey(key);
    const { targetPath } = await this.resolveSafePath(normalizedKey, {
      mustExist: true,
    });
    try {
      const stat = await fs.stat(targetPath);
      return {
        stream: createReadStream(targetPath),
        sizeBytes: stat.size,
      };
    } catch (err) {
      throw this.mapFsError(err, normalizedKey);
    }
  }

  async headObject(key: string): Promise<HeadObjectResult> {
    const normalizedKey = this.keyService.normalizeAndValidateKey(key);
    try {
      const { targetPath } = await this.resolveSafePath(normalizedKey, {
        mustExist: true,
      });
      const stat = await fs.stat(targetPath);
      return {
        exists: true,
        sizeBytes: stat.size,
        lastModified: stat.mtime,
      };
    } catch (err) {
      if (err instanceof StorageObjectNotFoundError) {
        return { exists: false };
      }
      throw err;
    }
  }

  async deleteObject(key: string): Promise<void> {
    const normalizedKey = this.keyService.normalizeAndValidateKey(key);
    try {
      const { targetPath } = await this.resolveSafePath(normalizedKey, {
        mustExist: true,
      });
      await fs.unlink(targetPath);
    } catch (err) {
      if (err instanceof StorageObjectNotFoundError) {
        return;
      }
      throw this.mapFsError(err, normalizedKey);
    }
  }

  async copyObject(input: CopyObjectInput): Promise<void> {
    const srcKey = this.keyService.assertKeyBelongsToOrganization(
      input.organizationId,
      input.sourceKey,
    );
    const dstKey = this.keyService.assertKeyBelongsToOrganization(
      input.organizationId,
      input.destinationKey,
    );

    const source = await this.getObject(srcKey);
    await this.putObject({
      key: dstKey,
      body: source.stream,
      contentType: 'application/octet-stream',
      contentLength: source.sizeBytes,
      overwrite: false,
    });
  }

  async objectExists(key: string): Promise<boolean> {
    const head = await this.headObject(key);
    return head.exists;
  }

  async verifyChecksum(
    key: string,
    expectedSha256?: string,
  ): Promise<VerifyChecksumResult> {
    const normalizedKey = this.keyService.normalizeAndValidateKey(key);
    const { stream } = await this.getObject(normalizedKey);
    const hash = createHash('sha256');
    for await (const chunk of stream) {
      hash.update(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    const actualSha256 = hash.digest('hex');

    if (!expectedSha256) {
      return {
        key: normalizedKey,
        actualSha256,
        status: 'UNVERIFIED',
      };
    }

    const matches =
      actualSha256.toLowerCase() === expectedSha256.trim().toLowerCase();
    return {
      key: normalizedKey,
      expectedSha256: expectedSha256.trim().toLowerCase(),
      actualSha256,
      status: matches ? 'VERIFIED' : 'MISMATCH',
    };
  }

  async listObjects(prefix: string): Promise<ListedStorageObject[]> {
    const cleanPrefix = prefix
      .trim()
      .replace(/\\/g, '/')
      .replace(/^\/+|\/+$/g, '');
    if (
      !cleanPrefix ||
      cleanPrefix.includes('..') ||
      cleanPrefix.includes('\0')
    ) {
      throw new StoragePathTraversalError('Unsafe storage list prefix');
    }

    const rootRealPath = await this.ensureRootReady();
    const startDir = path.resolve(rootRealPath, cleanPrefix);
    if (!startDir.startsWith(`${rootRealPath}${path.sep}`)) {
      throw new StoragePathTraversalError();
    }

    const results: ListedStorageObject[] = [];
    const walk = async (dir: string): Promise<void> => {
      let entries;
      try {
        entries = await fs.readdir(dir, { withFileTypes: true });
      } catch (err) {
        if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') return;
        throw this.mapFsError(err, cleanPrefix);
      }

      for (const entry of entries) {
        if (entry.isSymbolicLink()) continue;
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          await walk(fullPath);
        } else if (entry.isFile() && !entry.name.includes('.tmp-')) {
          const stat = await fs.stat(fullPath);
          const relKey = path
            .relative(rootRealPath, fullPath)
            .replace(/\\/g, '/');
          results.push({
            key: relKey,
            sizeBytes: stat.size,
            lastModified: stat.mtime,
          });
        }
      }
    };

    await walk(startDir);
    return results;
  }

  async listObjectsPage(
    prefix: string,
    options?: ListObjectsPageOptions,
  ): Promise<ListObjectsPageResult> {
    const all = await this.listObjects(prefix);
    all.sort((a, b) => a.key.localeCompare(b.key));
    const limit = Math.min(1000, Math.max(1, options?.limit ?? 200));
    const startIdx = options?.cursor
      ? all.findIndex((item) => item.key > options.cursor!)
      : 0;
    if (startIdx < 0) {
      return { items: [], isTruncated: false };
    }
    const items = all.slice(startIdx, startIdx + limit);
    const hasMore = startIdx + limit < all.length;
    return {
      items,
      nextCursor: hasMore ? items[items.length - 1]?.key : undefined,
      isTruncated: hasMore,
    };
  }

  async healthCheck(): Promise<StorageHealthResult> {
    try {
      const rootRealPath = await this.ensureRootReady();
      await fs.access(rootRealPath, fs.constants.R_OK | fs.constants.W_OK);
      return {
        provider: this.providerName,
        healthy: true,
        checkedAt: new Date().toISOString(),
        message: 'Local storage directory is accessible and writable',
      };
    } catch {
      return {
        provider: this.providerName,
        healthy: false,
        checkedAt: new Date().toISOString(),
        message: 'Local storage directory check failed',
      };
    }
  }
}
