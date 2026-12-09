import {
  Injectable,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';

export interface SemaphoreOptions {
  maxConcurrent?: number;
  maxQueueSize?: number;
  queueTimeoutMs?: number;
}

@Injectable()
export class OoxmlValidationSemaphore {
  private readonly maxConcurrent: number;
  private readonly maxQueueSize: number;
  private readonly queueTimeoutMs: number;

  private active = 0;
  private readonly queue: Array<{
    resolve: (release: () => void) => void;
    reject: (err: Error) => void;
    timer: NodeJS.Timeout;
    cleanupAbort?: () => void;
  }> = [];

  constructor(@Optional() options?: SemaphoreOptions) {
    this.maxConcurrent = options?.maxConcurrent ?? 4;
    this.maxQueueSize = options?.maxQueueSize ?? 16;
    this.queueTimeoutMs = options?.queueTimeoutMs ?? 10_000;
  }

  getStats(): { active: number; queued: number; maxConcurrent: number } {
    return {
      active: this.active,
      queued: this.queue.length,
      maxConcurrent: this.maxConcurrent,
    };
  }

  acquire(signal?: AbortSignal): Promise<() => void> {
    if (signal?.aborted) {
      return Promise.reject(
        new ServiceUnavailableException({
          code: 'OOXML_VALIDATION_ABORTED',
          message: 'Upload aborted before OOXML validation started',
        }),
      );
    }

    if (this.active < this.maxConcurrent) {
      this.active += 1;
      return Promise.resolve(this.createReleaseFn());
    }

    if (this.queue.length >= this.maxQueueSize) {
      return Promise.reject(
        new ServiceUnavailableException({
          code: 'OOXML_VALIDATION_OVERLOADED',
          message: 'OOXML validation capacity exceeded; please retry shortly',
        }),
      );
    }

    return new Promise<() => void>((resolve, reject) => {
      const entry: (typeof this.queue)[number] = {
        resolve,
        reject,
        timer: setTimeout(() => {
          const idx = this.queue.indexOf(entry);
          if (idx !== -1) {
            this.queue.splice(idx, 1);
            entry.cleanupAbort?.();
            reject(
              new ServiceUnavailableException({
                code: 'OOXML_VALIDATION_TIMEOUT',
                message: 'OOXML validation queue wait timed out',
              }),
            );
          }
        }, this.queueTimeoutMs),
      };

      if (signal) {
        const onAbort = () => {
          const idx = this.queue.indexOf(entry);
          if (idx !== -1) {
            this.queue.splice(idx, 1);
            clearTimeout(entry.timer);
            reject(
              new ServiceUnavailableException({
                code: 'OOXML_VALIDATION_ABORTED',
                message: 'Upload aborted while waiting for OOXML validation',
              }),
            );
          }
        };
        signal.addEventListener('abort', onAbort, { once: true });
        entry.cleanupAbort = () => signal.removeEventListener('abort', onAbort);
      }

      this.queue.push(entry);
    });
  }

  private createReleaseFn(): () => void {
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.active = Math.max(0, this.active - 1);
      const next = this.queue.shift();
      if (next) {
        clearTimeout(next.timer);
        next.cleanupAbort?.();
        this.active += 1;
        next.resolve(this.createReleaseFn());
      }
    };
  }
}
