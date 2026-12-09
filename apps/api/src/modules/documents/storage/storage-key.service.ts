import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import {
  StorageCrossTenantForbiddenError,
  StoragePathTraversalError,
} from './storage-errors';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SAFE_SEGMENT_REGEX = /^[a-zA-Z0-9._-]+$/;

@Injectable()
export class StorageKeyService {
  generateObjectKey(params: {
    organizationId: string;
    versionNumber?: number;
    extension?: string;
    now?: Date;
  }): string {
    const orgId = params.organizationId.trim().toLowerCase();
    if (!UUID_REGEX.test(orgId)) {
      throw new StoragePathTraversalError(
        'Organization ID must be a valid UUID for storage key generation',
      );
    }

    const now = params.now ?? new Date();
    const year = String(now.getUTCFullYear());
    const month = String(now.getUTCMonth() + 1).padStart(2, '0');
    const version = Math.max(1, Math.trunc(params.versionNumber ?? 1));
    const objectId = randomUUID();

    const rawExt = (params.extension ?? '')
      .trim()
      .replace(/^\.+/, '')
      .toLowerCase();
    const safeExt = /^[a-z0-9]{1,10}$/.test(rawExt) ? `.${rawExt}` : '';

    return `${orgId}/${year}/${month}/v${version}-${objectId}${safeExt}`;
  }

  normalizeAndValidateKey(key: string): string {
    if (!key || typeof key !== 'string') {
      throw new StoragePathTraversalError(
        'Storage key must be a non-empty string',
      );
    }
    if (
      key.includes('\0') ||
      key.includes('\\') ||
      key.startsWith('/') ||
      /^[a-zA-Z]:/.test(key)
    ) {
      throw new StoragePathTraversalError(
        'Absolute paths, backslashes, and null bytes are forbidden in storage keys',
      );
    }

    const segments = key.split('/');
    if (segments.length < 2) {
      throw new StoragePathTraversalError(
        'Storage key must be partitioned by organization ID',
      );
    }

    for (const seg of segments) {
      if (
        !seg ||
        seg === '.' ||
        seg === '..' ||
        !SAFE_SEGMENT_REGEX.test(seg)
      ) {
        throw new StoragePathTraversalError(
          'Storage key contains unsafe path segments',
        );
      }
    }

    return segments.join('/');
  }

  assertKeyBelongsToOrganization(
    organizationId: string,
    storageKey: string,
  ): string {
    const normalized = this.normalizeAndValidateKey(storageKey);
    const orgId = organizationId.trim().toLowerCase();
    if (!UUID_REGEX.test(orgId)) {
      throw new StorageCrossTenantForbiddenError();
    }
    if (!normalized.toLowerCase().startsWith(`${orgId}/`)) {
      throw new StorageCrossTenantForbiddenError();
    }
    return normalized;
  }
}
