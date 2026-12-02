import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { StructuredLoggerService } from '../common/logger/structured-logger.service';

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  constructor(private readonly logger: StructuredLoggerService) {
    super();
  }

  async onModuleInit(): Promise<void> {
    if (!process.env.DATABASE_URL) {
      this.logger.warn(
        'DATABASE_URL not configured; skipping initial Prisma connection',
        'PrismaService',
      );
      return;
    }

    await this.$connect();
    this.logger.log('Connected to PostgreSQL via Prisma', 'PrismaService');
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }

  async checkConnection(): Promise<'ok' | 'down' | 'not_configured'> {
    if (!process.env.DATABASE_URL) {
      return 'not_configured';
    }
    try {
      await this.$queryRaw`SELECT 1`;
      return 'ok';
    } catch {
      return 'down';
    }
  }
}
