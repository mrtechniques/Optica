import { Global, Module } from '@nestjs/common';
import { StructuredLoggerService } from '../common/logger/structured-logger.service';
import { PrismaService } from './prisma.service';

@Global()
@Module({
  providers: [StructuredLoggerService, PrismaService],
  exports: [PrismaService],
})
export class DatabaseModule {}
