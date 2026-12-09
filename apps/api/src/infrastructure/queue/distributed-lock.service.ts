import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { QueueConfigService } from './queue.config';
import { QueueConnectionService } from './queue.connection';
import { DistributedLockError } from './queue.errors';
import type {
  DistributedLockHandle,
  DistributedLockOptions,
} from './queue.types';

const RENEW_LOCK_LUA = `
if redis.call("get", KEYS[1]) == ARGV[1] then
  return redis.call("pexpire", KEYS[1], ARGV[2])
else
  return 0
end
`;

const RELEASE_LOCK_LUA = `
if redis.call("get", KEYS[1]) == ARGV[1] then
  return redis.call("del", KEYS[1])
else
  return 0
end
`;

@Injectable()
export class DistributedLockService {
  constructor(
    private readonly connectionService: QueueConnectionService,
    private readonly queueConfig: QueueConfigService,
  ) {}

  private buildLockKey(resourceKey: string): string {
    const clean = resourceKey.replace(/[^a-zA-Z0-9:_-]/g, '_');
    return `${this.queueConfig.getKeyPrefix()}:lock:${clean}`;
  }

  async tryAcquire(
    resourceKey: string,
    ttlMs = 60_000,
  ): Promise<DistributedLockHandle | null> {
    const redis = await this.connectionService.assertAvailable();
    const key = this.buildLockKey(resourceKey);
    const token = randomUUID();

    const result = await redis.set(key, token, 'PX', ttlMs, 'NX');
    if (result !== 'OK') {
      return null;
    }

    return {
      key,
      token,
      ttlMs,
      acquiredAt: new Date(),
    };
  }

  async acquireWithWait(
    resourceKey: string,
    options?: DistributedLockOptions,
  ): Promise<DistributedLockHandle> {
    const ttlMs = options?.ttlMs ?? 60_000;
    const waitTimeoutMs = options?.waitTimeoutMs ?? 5_000;
    const retryIntervalMs = options?.retryIntervalMs ?? 100;
    const deadline = Date.now() + waitTimeoutMs;

    while (true) {
      const handle = await this.tryAcquire(resourceKey, ttlMs);
      if (handle) {
        return handle;
      }
      if (Date.now() >= deadline) {
        throw new DistributedLockError(
          `Timed out waiting for distributed lock on ${resourceKey}`,
        );
      }
      const jitter = Math.floor(Math.random() * 40);
      await new Promise((r) => setTimeout(r, retryIntervalMs + jitter));
    }
  }

  async renew(
    handle: DistributedLockHandle,
    ttlMs = handle.ttlMs,
  ): Promise<boolean> {
    const redis = await this.connectionService.assertAvailable();
    const res = await redis.eval(
      RENEW_LOCK_LUA,
      1,
      handle.key,
      handle.token,
      String(ttlMs),
    );
    return Number(res) === 1;
  }

  async release(handle: DistributedLockHandle): Promise<boolean> {
    const redis = await this.connectionService.assertAvailable();
    const res = await redis.eval(RELEASE_LOCK_LUA, 1, handle.key, handle.token);
    return Number(res) === 1;
  }

  async withLock<T>(
    resourceKey: string,
    fn: (handle: DistributedLockHandle) => Promise<T>,
    options?: DistributedLockOptions,
  ): Promise<T> {
    const handle = await this.acquireWithWait(resourceKey, options);
    try {
      return await fn(handle);
    } finally {
      await this.release(handle).catch(() => false);
    }
  }
}
