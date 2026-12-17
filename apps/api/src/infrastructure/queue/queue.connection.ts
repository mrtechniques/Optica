import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import type { ConnectionOptions } from 'bullmq';
import Redis from 'ioredis';
import { QueueConfigService, sanitizeRedisUrlForLogs } from './queue.config';
import { QueueUnavailableError } from './queue.errors';

@Injectable()
export class QueueConnectionService implements OnModuleDestroy {
  private readonly logger = new Logger(QueueConnectionService.name);
  private client: Redis | null = null;
  private ready = false;
  private lastConnectedAt: Date | null = null;
  private lastErrorAt: Date | null = null;

  constructor(private readonly queueConfig: QueueConfigService) {
    if (this.queueConfig.isQueueEnabled()) {
      this.initializeClient();
    }
  }

  private initializeClient(): void {
    const redisUrl = this.queueConfig.getRedisUrl();
    if (!redisUrl) return;

    const safeTarget = sanitizeRedisUrlForLogs(redisUrl);
    this.client = new Redis(redisUrl, {
      maxRetriesPerRequest: null,
      enableReadyCheck: true,
      connectTimeout: 5_000,
      lazyConnect: true,
      retryStrategy: (times: number) => Math.min(times * 500, 15_000),
    });

    this.client.on('ready', () => {
      this.ready = true;
      this.lastConnectedAt = new Date();
      this.logger.log(`Redis queue connection ready (${safeTarget})`);
    });

    this.client.on('close', () => {
      this.ready = false;
    });

    this.client.on('error', () => {
      this.ready = false;
      this.lastErrorAt = new Date();
      // Never log raw error objects or URLs that could contain credentials
      this.logger.warn(`Redis queue connection error (${safeTarget})`);
    });
  }

  getClient(): Redis | null {
    return this.client;
  }

  getBullMqConnectionOptions(): ConnectionOptions {
    const redisUrl = this.queueConfig.getRedisUrl();
    if (!redisUrl) {
      throw new QueueUnavailableError(
        'REDIS_URL is not configured for queue operations',
      );
    }

    const parsed = new URL(redisUrl);
    return {
      host: parsed.hostname || '127.0.0.1',
      port: Number(parsed.port || 6379),
      username: parsed.username
        ? decodeURIComponent(parsed.username)
        : undefined,
      password: parsed.password
        ? decodeURIComponent(parsed.password)
        : undefined,
      db:
        parsed.pathname && parsed.pathname.length > 1
          ? Number(parsed.pathname.slice(1)) || 0
          : 0,
      tls: parsed.protocol === 'rediss:' ? {} : undefined,
      maxRetriesPerRequest: null,
      enableReadyCheck: true,
      connectTimeout: 5_000,
    };
  }

  async ping(): Promise<{
    status: 'UP' | 'DOWN' | 'DISABLED';
    latencyMs: number | null;
    lastConnectedAt: string | null;
    lastErrorAt: string | null;
  }> {
    if (!this.queueConfig.isQueueEnabled() || !this.client) {
      return {
        status: 'DISABLED',
        latencyMs: null,
        lastConnectedAt: null,
        lastErrorAt: null,
      };
    }

    const start = Date.now();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const pingPromise = (async () => {
        if (this.client!.status === 'wait') {
          await this.client!.connect();
        }
        return this.client!.ping();
      })();

      const res = await Promise.race([
        pingPromise,
        new Promise<null>((resolve) => {
          timer = setTimeout(() => resolve(null), 1_500);
        }),
      ]);

      if (res === 'PONG') {
        this.ready = true;
        this.lastConnectedAt = new Date();
        return {
          status: 'UP',
          latencyMs: Date.now() - start,
          lastConnectedAt: this.lastConnectedAt.toISOString(),
          lastErrorAt: this.lastErrorAt?.toISOString() ?? null,
        };
      }
    } catch {
      this.ready = false;
      this.lastErrorAt = new Date();
    } finally {
      if (timer) clearTimeout(timer);
    }

    this.ready = false;
    this.lastErrorAt = new Date();
    return {
      status: 'DOWN',
      latencyMs: null,
      lastConnectedAt: this.lastConnectedAt?.toISOString() ?? null,
      lastErrorAt: this.lastErrorAt?.toISOString() ?? null,
    };
  }

  async assertAvailable(): Promise<Redis> {
    if (!this.queueConfig.isQueueEnabled() || !this.client) {
      throw new QueueUnavailableError(
        'Queue infrastructure is disabled or REDIS_URL is unconfigured',
      );
    }

    const health = await this.ping();
    if (health.status !== 'UP') {
      throw new QueueUnavailableError(
        'Redis queue backend is currently unavailable',
      );
    }
    return this.client;
  }

  isReady(): boolean {
    return this.ready;
  }

  async onModuleDestroy(): Promise<void> {
    if (this.client) {
      if (this.ready && this.client.status === 'ready') {
        let timer: ReturnType<typeof setTimeout> | undefined;
        try {
          await Promise.race([
            this.client.quit(),
            new Promise<void>((resolve) => {
              timer = setTimeout(resolve, 1_000);
            }),
          ]);
        } catch {
          this.client.disconnect();
        } finally {
          if (timer) clearTimeout(timer);
        }
      } else {
        this.client.disconnect();
      }
      this.ready = false;
    }
  }
}
