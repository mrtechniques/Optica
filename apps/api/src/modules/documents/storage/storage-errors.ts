export type StorageErrorCode =
  | 'STORAGE_CONFIGURATION_ERROR'
  | 'STORAGE_OBJECT_NOT_FOUND'
  | 'STORAGE_OBJECT_ALREADY_EXISTS'
  | 'STORAGE_PATH_TRAVERSAL'
  | 'STORAGE_CHECKSUM_MISMATCH'
  | 'STORAGE_ACCESS_DENIED'
  | 'STORAGE_PROVIDER_UNAVAILABLE'
  | 'STORAGE_TIMEOUT'
  | 'STORAGE_INSUFFICIENT_SPACE'
  | 'STORAGE_CROSS_TENANT_FORBIDDEN'
  | 'STORAGE_IO_ERROR';

export class StorageError extends Error {
  readonly code: StorageErrorCode;
  readonly retryable: boolean;

  constructor(
    code: StorageErrorCode,
    message: string,
    options?: { retryable?: boolean; cause?: unknown },
  ) {
    super(message, { cause: options?.cause });
    this.name = this.constructor.name;
    this.code = code;
    this.retryable = options?.retryable ?? false;
  }
}

export class StorageConfigurationError extends StorageError {
  constructor(message: string, cause?: unknown) {
    super('STORAGE_CONFIGURATION_ERROR', message, {
      retryable: false,
      cause,
    });
  }
}

export class StorageObjectNotFoundError extends StorageError {
  constructor(key: string, cause?: unknown) {
    super('STORAGE_OBJECT_NOT_FOUND', `Storage object not found: ${key}`, {
      retryable: false,
      cause,
    });
  }
}

export class StorageObjectAlreadyExistsError extends StorageError {
  constructor(key: string, cause?: unknown) {
    super(
      'STORAGE_OBJECT_ALREADY_EXISTS',
      `Storage object already exists: ${key}`,
      { retryable: false, cause },
    );
  }
}

export class StoragePathTraversalError extends StorageError {
  constructor(message = 'Invalid or unsafe storage key path') {
    super('STORAGE_PATH_TRAVERSAL', message, { retryable: false });
  }
}

export class StorageChecksumMismatchError extends StorageError {
  readonly cleanupDeleteFailed: boolean;

  constructor(
    key: string,
    cause?: unknown,
    options?: { cleanupDeleteFailed?: boolean },
  ) {
    super(
      'STORAGE_CHECKSUM_MISMATCH',
      `SHA-256 checksum mismatch for storage object: ${key}`,
      { retryable: false, cause },
    );
    this.cleanupDeleteFailed = options?.cleanupDeleteFailed ?? false;
  }
}

export class StorageAccessDeniedError extends StorageError {
  constructor(message = 'Access denied by storage provider', cause?: unknown) {
    super('STORAGE_ACCESS_DENIED', message, { retryable: false, cause });
  }
}

export class StorageProviderUnavailableError extends StorageError {
  constructor(
    message = 'Storage provider is temporarily unavailable',
    cause?: unknown,
  ) {
    super('STORAGE_PROVIDER_UNAVAILABLE', message, {
      retryable: true,
      cause,
    });
  }
}

export class StorageTimeoutError extends StorageError {
  constructor(message = 'Storage provider request timed out', cause?: unknown) {
    super('STORAGE_TIMEOUT', message, { retryable: true, cause });
  }
}

export class StorageInsufficientSpaceError extends StorageError {
  constructor(message = 'Insufficient storage space', cause?: unknown) {
    super('STORAGE_INSUFFICIENT_SPACE', message, { retryable: false, cause });
  }
}

export class StorageCrossTenantForbiddenError extends StorageError {
  constructor(message = 'Cross-tenant storage key operation is forbidden') {
    super('STORAGE_CROSS_TENANT_FORBIDDEN', message, { retryable: false });
  }
}
