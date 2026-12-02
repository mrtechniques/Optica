import { Injectable, LoggerService } from '@nestjs/common';

export type LogLevelName = 'debug' | 'info' | 'warn' | 'error';

const LOG_LEVEL_WEIGHT: Record<LogLevelName, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

function resolveLogLevel(value?: string): LogLevelName {
  if (
    value === 'debug' ||
    value === 'info' ||
    value === 'warn' ||
    value === 'error'
  ) {
    return value;
  }
  return 'info';
}

@Injectable()
export class StructuredLoggerService implements LoggerService {
  private minLevel: LogLevelName;
  private readonly silent: boolean;

  constructor() {
    this.minLevel = resolveLogLevel(process.env.LOG_LEVEL);
    this.silent = process.env.NODE_ENV === 'test';
  }

  static withLevel(level: LogLevelName): StructuredLoggerService {
    const logger = new StructuredLoggerService();
    logger.minLevel = level;
    return logger;
  }

  log(message: unknown, context?: string): void {
    this.write('info', message, context);
  }

  error(message: unknown, trace?: string, context?: string): void {
    this.write('error', message, context, trace ? { trace } : undefined);
  }

  warn(message: unknown, context?: string): void {
    this.write('warn', message, context);
  }

  debug(message: unknown, context?: string): void {
    this.write('debug', message, context);
  }

  verbose(message: unknown, context?: string): void {
    this.write('debug', message, context);
  }

  fatal(message: unknown, trace?: string, context?: string): void {
    this.write('error', message, context, {
      fatal: true,
      ...(trace ? { trace } : {}),
    });
  }

  logHttp(entry: {
    requestId?: string;
    method: string;
    path: string;
    statusCode: number;
    durationMs: number;
  }): void {
    this.write('info', 'HTTP request completed', 'HTTP', entry);
  }

  private write(
    level: LogLevelName,
    message: unknown,
    context?: string,
    meta?: Record<string, unknown>,
  ): void {
    if (this.silent) {
      return;
    }

    if (LOG_LEVEL_WEIGHT[level] < LOG_LEVEL_WEIGHT[this.minLevel]) {
      return;
    }

    const payload: Record<string, unknown> = {
      timestamp: new Date().toISOString(),
      level,
      service: 'optica-api',
      context: context ?? 'Application',
      message: typeof message === 'string' ? message : JSON.stringify(message),
      ...meta,
    };

    const line = JSON.stringify(payload);
    if (level === 'error') {
      process.stderr.write(`${line}\n`);
    } else {
      process.stdout.write(`${line}\n`);
    }
  }
}
