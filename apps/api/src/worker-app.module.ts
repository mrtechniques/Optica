import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { StructuredLoggerService } from './common/logger/structured-logger.service';
import { appConfig } from './config/app.config';
import { authConfig } from './config/auth.config';
import { validateEnv } from './config/env.validation';
import { DatabaseModule } from './database/database.module';
import { QueueModule } from './infrastructure/queue/queue.module';

/**
 * Dedicated background worker application context (no HTTP server or controllers).
 */
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      envFilePath: ['.env.local', '.env', '../../.env'],
      load: [appConfig, authConfig],
      validate: validateEnv,
    }),
    DatabaseModule,
    QueueModule,
  ],
  providers: [StructuredLoggerService],
  exports: [StructuredLoggerService],
})
export class WorkerAppModule {}
