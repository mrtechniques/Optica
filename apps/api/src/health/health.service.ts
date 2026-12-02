import { Inject, Injectable } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { HealthCheckData } from '@optica/shared';
import { appConfig } from '../config/app.config';

@Injectable()
export class HealthService {
  constructor(
    @Inject(appConfig.KEY)
    private readonly config: ConfigType<typeof appConfig>,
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

  getReadiness(): HealthCheckData & { checks: { config: 'ok' } } {
    return {
      ...this.getHealth(),
      checks: {
        config: 'ok',
      },
    };
  }
}
