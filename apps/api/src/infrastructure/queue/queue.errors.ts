import {
  BadRequestException,
  ConflictException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { UnrecoverableError } from 'bullmq';

export class QueueUnavailableError extends ServiceUnavailableException {
  constructor(message = 'Background job queue is unavailable') {
    super({
      code: 'QUEUE_UNAVAILABLE',
      message,
    });
  }
}

export class InvalidQueueNameError extends BadRequestException {
  constructor(queueName: string) {
    super({
      code: 'INVALID_QUEUE_NAME',
      message: `Unregistered or disallowed queue name: ${queueName}`,
    });
  }
}

export class PermanentJobError extends UnrecoverableError {
  readonly code: string;

  constructor(message: string, code = 'PERMANENT_JOB_FAILURE') {
    super(message);
    this.name = 'PermanentJobError';
    this.code = code;
  }
}

export class DistributedLockError extends ConflictException {
  constructor(message: string) {
    super({
      code: 'DISTRIBUTED_LOCK_ERROR',
      message,
    });
  }
}
