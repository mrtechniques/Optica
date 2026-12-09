import { ServiceUnavailableException } from '@nestjs/common';
import { OoxmlValidationSemaphore } from './ooxml-validation-semaphore';

describe('OoxmlValidationSemaphore (Module 19 Phase 4.2)', () => {
  it('enforces maxConcurrent limit and releases permits on completion', async () => {
    const sem = new OoxmlValidationSemaphore({
      maxConcurrent: 2,
      maxQueueSize: 5,
      queueTimeoutMs: 1000,
    });

    const r1 = await sem.acquire();
    const r2 = await sem.acquire();
    expect(sem.getStats()).toEqual({ active: 2, queued: 0, maxConcurrent: 2 });

    let thirdAcquired = false;
    const p3 = sem.acquire().then((rel) => {
      thirdAcquired = true;
      return rel;
    });
    expect(sem.getStats().queued).toBe(1);
    expect(thirdAcquired).toBe(false);

    r1();
    const r3 = await p3;
    expect(thirdAcquired).toBe(true);
    expect(sem.getStats()).toEqual({ active: 2, queued: 0, maxConcurrent: 2 });

    r2();
    r3();
    expect(sem.getStats()).toEqual({ active: 0, queued: 0, maxConcurrent: 2 });
  });

  it('rejects when queue capacity is exhausted and when queue wait times out', async () => {
    const sem = new OoxmlValidationSemaphore({
      maxConcurrent: 1,
      maxQueueSize: 1,
      queueTimeoutMs: 40,
    });

    const r1 = await sem.acquire();
    const queuedPromise = sem.acquire();

    await expect(sem.acquire()).rejects.toThrow(ServiceUnavailableException);
    await expect(queuedPromise).rejects.toThrow(ServiceUnavailableException);

    r1();
    expect(sem.getStats().active).toBe(0);
  });

  it('releases queued waiter cleanly when AbortSignal fires', async () => {
    const sem = new OoxmlValidationSemaphore({
      maxConcurrent: 1,
      maxQueueSize: 2,
      queueTimeoutMs: 1000,
    });

    const r1 = await sem.acquire();
    const controller = new AbortController();
    const p2 = sem.acquire(controller.signal);

    controller.abort();
    await expect(p2).rejects.toThrow(ServiceUnavailableException);
    expect(sem.getStats()).toEqual({ active: 1, queued: 0, maxConcurrent: 1 });

    r1();
    expect(sem.getStats().active).toBe(0);
  });
});
