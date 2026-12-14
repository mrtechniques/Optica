import { BadRequestException, PayloadTooLargeException } from '@nestjs/common';
import {
  StorageError,
  StorageProviderUnavailableError,
  StorageTimeoutError,
} from './storage-errors';

export type StorageIoOutcome =
  | 'IN_FLIGHT'
  | 'PROVIDER_CONFIRMED_SUCCESS'
  | 'PROVIDER_CONFIRMED_FAILURE'
  | 'CLIENT_TIMEOUT'
  | 'CLIENT_ABORT'
  | 'CONNECTION_LOST'
  | 'UNKNOWN_OUTCOME';

export const DEFINITIVE_STORAGE_IO_OUTCOMES: ReadonlySet<string> = new Set([
  'PROVIDER_CONFIRMED_SUCCESS',
  'PROVIDER_CONFIRMED_FAILURE',
]);

export const AMBIGUOUS_STORAGE_IO_OUTCOMES: ReadonlySet<string> = new Set([
  'IN_FLIGHT',
  'CLIENT_TIMEOUT',
  'CLIENT_ABORT',
  'CONNECTION_LOST',
  'UNKNOWN_OUTCOME',
]);

/**
 * Classifies storage operation errors into definitive vs ambiguous provider outcomes.
 * Walks the error cause chain so wrapped timeouts, aborts, or connection losses
 * are never misclassified as definitive provider failures.
 */
export function classifyStorageIoOutcome(err: unknown): StorageIoOutcome {
  const chain: unknown[] = [];
  const seen = new Set<unknown>();
  let current: unknown = err;
  while (current && !seen.has(current) && chain.length < 8) {
    seen.add(current);
    chain.push(current);
    current =
      typeof current === 'object' && current !== null && 'cause' in current
        ? (current as { cause?: unknown }).cause
        : undefined;
  }

  for (const item of chain) {
    if (item instanceof StorageTimeoutError) {
      return 'CLIENT_TIMEOUT';
    }
    if (item instanceof StorageProviderUnavailableError) {
      return 'CONNECTION_LOST';
    }
    const errObj = item as {
      name?: string;
      code?: string;
      Code?: string;
    } | null;
    const errName = errObj?.name ?? '';
    const errCode = errObj?.code ?? errObj?.Code ?? '';

    if (
      errName === 'TimeoutError' ||
      errCode === 'TimeoutError' ||
      errCode === 'ETIMEDOUT' ||
      errCode === 'RequestTimeout'
    ) {
      return 'CLIENT_TIMEOUT';
    }
    if (errName === 'AbortError' || errCode === 'ABORT_ERR') {
      return 'CLIENT_ABORT';
    }
    if (
      errCode === 'ECONNRESET' ||
      errCode === 'ECONNREFUSED' ||
      errCode === 'EPIPE' ||
      errCode === 'ENOTFOUND' ||
      errCode === 'UND_ERR_SOCKET'
    ) {
      return 'CONNECTION_LOST';
    }
  }

  for (const item of chain) {
    if (item instanceof StorageError) {
      return item.retryable ? 'UNKNOWN_OUTCOME' : 'PROVIDER_CONFIRMED_FAILURE';
    }
  }

  if (
    err instanceof BadRequestException ||
    err instanceof PayloadTooLargeException
  ) {
    return 'PROVIDER_CONFIRMED_FAILURE';
  }

  return 'UNKNOWN_OUTCOME';
}
