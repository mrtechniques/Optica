import { Global, Module } from '@nestjs/common';
import { StructuredLoggerService } from '../../common/logger/structured-logger.service';
import { AuditService } from './audit.service';

@Global()
@Module({
  providers: [StructuredLoggerService, AuditService],
  exports: [AuditService],
})
export class AuditModule {}
