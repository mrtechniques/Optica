import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createConnection } from 'node:net';
import { PrismaService } from '../../database/prisma.service';
import { QueueHealthService } from '../../infrastructure/queue/queue-health.service';

@Injectable()
export class PlatformHealthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly queueHealthService: QueueHealthService,
  ) {}

  private async pingRedis(): Promise<{
    status: 'UP' | 'DOWN';
    latencyMs: number;
  }> {
    const start = Date.now();
    const redisUrl = this.configService.get<string>('REDIS_URL');
    let host = this.configService.get<string>('REDIS_HOST') ?? '127.0.0.1';
    let port = Number(this.configService.get<string>('REDIS_PORT') ?? '6379');

    if (redisUrl) {
      try {
        const parsed = new URL(redisUrl);
        host = parsed.hostname || host;
        port = Number(parsed.port || port);
      } catch {
        // fallback to host/port
      }
    }

    return new Promise((resolve) => {
      const socket = createConnection({ host, port, timeout: 1500 });
      let settled = false;
      const done = (status: 'UP' | 'DOWN') => {
        if (settled) return;
        settled = true;
        socket.destroy();
        resolve({
          status,
          latencyMs: status === 'UP' ? Date.now() - start : -1,
        });
      };
      socket.on('connect', () => {
        socket.write('PING\r\n');
      });
      socket.on('data', (chunk) => {
        const text = chunk.toString('utf8');
        if (text.includes('PONG')) {
          done('UP');
        } else {
          done('DOWN');
        }
      });
      socket.on('timeout', () => done('DOWN'));
      socket.on('error', () => done('DOWN'));
    });
  }

  async getSystemHealth() {
    const start = Date.now();
    let dbStatus: 'UP' | 'DOWN' = 'DOWN';
    let dbLatencyMs = -1;
    let latestMigration: string | null = null;
    let failedMigrationsCount = 0;

    try {
      const dbStart = Date.now();
      await this.prisma.$queryRaw`SELECT 1`;
      dbLatencyMs = Date.now() - dbStart;
      dbStatus = 'UP';

      const migrations = await this.prisma.$queryRaw<
        Array<{ migration_name: string; finished_at: Date | null }>
      >`SELECT migration_name, finished_at FROM _prisma_migrations ORDER BY started_at DESC LIMIT 5`;
      latestMigration = migrations[0]?.migration_name ?? null;
      failedMigrationsCount = migrations.filter((m) => !m.finished_at).length;
    } catch {
      dbStatus = 'DOWN';
    }

    const [redisCheck, queueHealth] = await Promise.all([
      this.pingRedis(),
      this.queueHealthService.getHealthSummary(),
    ]);

    const [
      failedNotificationsLast24h,
      queuedNotifications,
      failedReportJobsLast24h,
      activeSupportSessions,
      activeOrgCount,
      storageAgg,
    ] = await Promise.all([
      this.prisma.notification.count({
        where: {
          status: 'FAILED',
          createdAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
        },
      }),
      this.prisma.notification.count({
        where: { status: 'QUEUED' },
      }),
      this.prisma.reportExportJob.count({
        where: {
          status: 'FAILED',
          createdAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
        },
      }),
      this.prisma.platformSupportRequest.count({
        where: {
          status: 'APPROVED',
          expiresAt: { gt: new Date() },
        },
      }),
      this.prisma.organization.count({ where: { status: 'ACTIVE' } }),
      this.prisma.documentStorageUsage.aggregate({
        _sum: { usedBytes: true, fileCount: true },
      }),
    ]);

    const memory = process.memoryUsage();
    const overallStatus =
      dbStatus === 'UP' && failedMigrationsCount === 0
        ? redisCheck.status === 'UP'
          ? 'HEALTHY'
          : 'DEGRADED'
        : 'CRITICAL';

    const storageProvider =
      this.configService.get<string>('DOCUMENT_STORAGE_PROVIDER') ?? 'local';

    return {
      status: overallStatus,
      checkedAt: new Date().toISOString(),
      checkDurationMs: Date.now() - start,
      environment: this.configService.get<string>('NODE_ENV') ?? 'development',
      uptimeSeconds: Math.floor(process.uptime()),
      api: {
        status: 'UP',
        nodeVersion: process.version,
        rssMb: Math.round(memory.rss / (1024 * 1024)),
        heapUsedMb: Math.round(memory.heapUsed / (1024 * 1024)),
      },
      database: {
        status: dbStatus,
        latencyMs: dbLatencyMs,
        latestMigration,
        failedMigrationsCount,
      },
      redis: redisCheck,
      queuesAndPipelines: {
        queuedNotifications,
        failedNotificationsLast24h,
        failedReportJobsLast24h,
        bullmq: queueHealth,
      },
      storage: {
        provider: storageProvider,
        status: 'CONFIGURED',
        usedBytes: Number(storageAgg._sum.usedBytes ?? 0),
        fileCount: storageAgg._sum.fileCount ?? 0,
      },
      backup: {
        status: 'NOT_CONFIGURED',
        lastSuccessfulBackupAt: null,
        message:
          'Automated backup verification is not configured in this environment.',
      },
      platformSummary: {
        activeOrganizations: activeOrgCount,
        activeSupportSessions,
      },
    };
  }
}
