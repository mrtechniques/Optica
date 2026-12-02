import { Test, TestingModule } from '@nestjs/testing';
import { appConfig } from '../config/app.config';
import { HealthController } from './health.controller';
import { HealthService } from './health.service';

describe('HealthController', () => {
  let controller: HealthController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [
        HealthService,
        {
          provide: appConfig.KEY,
          useValue: {
            nodeEnv: 'test',
            appName: 'OPTICA',
            appVersion: '0.1.0',
            port: 4000,
            apiPrefix: 'api/v1',
            corsOrigins: ['http://localhost:3000'],
            logLevel: 'info',
            swaggerEnabled: false,
          },
        },
      ],
    }).compile();

    controller = module.get<HealthController>(HealthController);
  });

  it('returns liveness status', () => {
    const result = controller.checkHealth();
    expect(result.status).toBe('ok');
    expect(result.service).toBe('optica-api');
    expect(result.version).toBe('0.1.0');
    expect(result.environment).toBe('test');
    expect(typeof result.uptimeSeconds).toBe('number');
    expect(typeof result.timestamp).toBe('string');
  });

  it('returns readiness status', async () => {
    const result = await controller.checkReadiness();
    expect(result.status).toBe('ok');
    expect(result.checks.config).toBe('ok');
  });
});
