import { createHash } from 'node:crypto';
import { UnrecoverableError } from 'bullmq';
import { PermanentJobError } from './queue.errors';

/**
 * Builds a deterministic, BullMQ-safe jobId (no colons, no PII, no raw storage keys).
 */
export function buildStableJobId(
  namespace: string,
  parts: ReadonlyArray<string | number>,
): string {
  const safeNamespace = namespace.replace(/[^a-zA-Z0-9_-]/g, '_');
  const digest = createHash('sha256')
    .update(parts.map((p) => String(p)).join('|'))
    .digest('hex')
    .slice(0, 24);
  return `${safeNamespace}_${digest}`;
}

export function isPermanentJobError(err: unknown): boolean {
  return err instanceof PermanentJobError || err instanceof UnrecoverableError;
}

export function wrapPermanentErrorIfNeeded(err: unknown): Error {
  if (err instanceof UnrecoverableError) {
    return err;
  }
  if (err instanceof Error) {
    return err;
  }
  return new Error(String(err));
}

export async function runWithJobTimeout<T>(
  timeoutMs: number,
  fn: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const controller = new AbortController();
  let timer: NodeJS.Timeout | undefined;

  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error(`Background job exceeded timeout of ${timeoutMs}ms`));
    }, timeoutMs);
  });

  try {
    return await Promise.race([fn(controller.signal), timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
