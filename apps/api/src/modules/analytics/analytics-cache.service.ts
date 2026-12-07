import { Injectable } from '@nestjs/common';

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

@Injectable()
export class AnalyticsCacheService {
  private readonly store = new Map<string, CacheEntry<unknown>>();
  private readonly ttlMs = 60_000;

  buildKey(parts: {
    organizationId: string;
    reportKey: string;
    branchScope: string;
    fromIso: string;
    toIso: string;
    scopeFlag?: string;
  }): string {
    return [
      parts.organizationId,
      parts.reportKey,
      parts.branchScope,
      parts.fromIso,
      parts.toIso,
      parts.scopeFlag ?? 'default',
    ].join(':');
  }

  async getOrCompute<T>(key: string, compute: () => Promise<T>): Promise<T> {
    const now = Date.now();
    const existing = this.store.get(key);
    if (existing && existing.expiresAt > now) {
      return existing.value as T;
    }
    const value = await compute();
    this.store.set(key, { value, expiresAt: now + this.ttlMs });
    return value;
  }

  invalidateOrganization(organizationId: string): void {
    const prefix = `${organizationId}:`;
    for (const key of this.store.keys()) {
      if (key.startsWith(prefix)) {
        this.store.delete(key);
      }
    }
  }
}
