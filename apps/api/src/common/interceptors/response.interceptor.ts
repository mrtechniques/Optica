import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { ApiSuccessResponse } from '@optica/shared';
import { Observable, map } from 'rxjs';
import { RequestWithId } from '../middleware/request-id.middleware';

function isAlreadyEnveloped(
  value: unknown,
): value is ApiSuccessResponse<unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    'success' in value &&
    (value as { success?: unknown }).success === true &&
    'data' in value &&
    'timestamp' in value
  );
}

@Injectable()
export class ResponseInterceptor<T> implements NestInterceptor<
  T,
  ApiSuccessResponse<T>
> {
  intercept(
    context: ExecutionContext,
    next: CallHandler<T>,
  ): Observable<ApiSuccessResponse<T>> {
    const request = context.switchToHttp().getRequest<RequestWithId>();

    return next.handle().pipe(
      map((payload) => {
        if (isAlreadyEnveloped(payload)) {
          return payload as ApiSuccessResponse<T>;
        }

        return {
          success: true,
          data: payload,
          timestamp: new Date().toISOString(),
          ...(request.requestId ? { requestId: request.requestId } : {}),
        };
      }),
    );
  }
}
