import { Inject, Injectable, Optional } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { HealthCheckData } from '@optica/shared';
import { appConfig } from '../config/app.config';
import { PrismaService } from '../database/prisma.service';

@Injectable()
export class HealthService {
  constructor(
    @Inject(appConfig.KEY)
    private readonly config: ConfigType<typeof appConfig>,
    @Optional()
    private readonly prisma?: PrismaService,
  ) {}

  getHealth(): HealthCheckData {
    return {
      status: 'ok',
      service: 'optica-api',
      version: this.config.appVersion,
      environment: this.config.nodeEnv,
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
    };
  }

  async getReadiness(): Promise<
    HealthCheckData & {
      checks: {
        config: 'ok';
        database: 'ok' | 'down' | 'not_configured';
      };
    }
  > {
    const dbStatus = this.prisma
      ? await this.prisma.checkConnection()
      : 'not_configured';

    return {
      ...this.getHealth(),
      status: dbStatus === 'down' ? 'degraded' : 'ok',
      checks: {
        config: 'ok',
        database: dbStatus,
      },
    };
  }
}
