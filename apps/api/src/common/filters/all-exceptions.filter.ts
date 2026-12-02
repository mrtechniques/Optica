import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { ApiErrorDetail, ApiErrorResponse } from '@optica/shared';
import { Response } from 'express';
import { StructuredLoggerService } from '../logger/structured-logger.service';
import { RequestWithId } from '../middleware/request-id.middleware';

interface HttpExceptionBody {
  message?: string | string[];
  error?: string;
  statusCode?: number;
}

function statusToErrorCode(statusCode: number): string {
  const statusMap: Record<number, string> = {
    400: 'BAD_REQUEST',
    401: 'UNAUTHORIZED',
    403: 'FORBIDDEN',
    404: 'NOT_FOUND',
    409: 'CONFLICT',
    422: 'UNPROCESSABLE_ENTITY',
    429: 'TOO_MANY_REQUESTS',
    500: 'INTERNAL_SERVER_ERROR',
    503: 'SERVICE_UNAVAILABLE',
  };
  return statusMap[statusCode] ?? `HTTP_${statusCode}`;
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  constructor(private readonly logger: StructuredLoggerService) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<RequestWithId>();

    const isHttpException = exception instanceof HttpException;
    const statusCode = isHttpException
      ? exception.getStatus()
      : HttpStatus.INTERNAL_SERVER_ERROR;

    let message = 'An unexpected internal error occurred';
    let details: ApiErrorDetail[] | undefined;

    if (isHttpException) {
      const rawResponse = exception.getResponse();
      if (typeof rawResponse === 'string') {
        message = rawResponse;
      } else if (typeof rawResponse === 'object' && rawResponse !== null) {
        const body = rawResponse as HttpExceptionBody;
        if (Array.isArray(body.message)) {
          message = 'Request validation failed';
          details = body.message.map((item) => ({ message: String(item) }));
        } else if (typeof body.message === 'string') {
          message = body.message;
        } else if (typeof body.error === 'string') {
          message = body.error;
        }
      }
    }

    const path = request.originalUrl ?? request.url;
    const code = statusToErrorCode(statusCode);

    if (statusCode >= 500) {
      const errorMessage =
        exception instanceof Error
          ? exception.message
          : 'Unknown internal error';
      const stack = exception instanceof Error ? exception.stack : undefined;
      this.logger.error(
        `${request.method} ${path} -> ${statusCode}: ${errorMessage}`,
        stack,
        'AllExceptionsFilter',
      );
    } else {
      this.logger.warn(
        `${request.method} ${path} -> ${statusCode} (${code}): ${message}`,
        'AllExceptionsFilter',
      );
    }

    const errorPayload: ApiErrorResponse = {
      success: false,
      error: {
        code,
        message,
        statusCode,
        ...(details ? { details } : {}),
      },
      timestamp: new Date().toISOString(),
      path,
      ...(request.requestId ? { requestId: request.requestId } : {}),
    };

    response.status(statusCode).json(errorPayload);
  }
}
