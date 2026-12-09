import { Global, Module } from '@nestjs/common';
import { DistributedLockService } from './distributed-lock.service';
import { QueueHealthService } from './queue-health.service';
import { QueueRegistryService } from './queue-registry.service';
import { QueueConfigService } from './queue.config';
import { QueueConnectionService } from './queue.connection';

@Global()
@Module({
  providers: [
    QueueConfigService,
    QueueConnectionService,
    DistributedLockService,
    QueueRegistryService,
    QueueHealthService,
  ],
  exports: [
    QueueConfigService,
    QueueConnectionService,
    DistributedLockService,
    QueueRegistryService,
    QueueHealthService,
  ],
})
export class QueueModule {}
