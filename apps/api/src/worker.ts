import { NestFactory } from '@nestjs/core';
import { StructuredLoggerService } from './common/logger/structured-logger.service';
import { QueueConfigService } from './infrastructure/queue/queue.config';
import { WorkerAppModule } from './worker-app.module';

async function bootstrapWorker(): Promise<void> {
  process.env.QUEUE_WORKER_MODE = process.env.QUEUE_WORKER_MODE || 'worker';

  const logger = new StructuredLoggerService();
  const app = await NestFactory.createApplicationContext(WorkerAppModule, {
    logger,
    bufferLogs: true,
  });

  app.enableShutdownHooks();

  const queueConfig = app.get(QueueConfigService);
  logger.log(
    `OPTICA worker runtime started (mode=${queueConfig.getWorkerMode()}, concurrency=${queueConfig.getConcurrency()})`,
    'WorkerBootstrap',
  );

  const shutdown = async (signal: string) => {
    logger.log(
      `Received ${signal}; shutting down worker gracefully (grace=${queueConfig.getShutdownGraceMs()}ms)`,
      'WorkerBootstrap',
    );
    await app.close();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

void bootstrapWorker();
