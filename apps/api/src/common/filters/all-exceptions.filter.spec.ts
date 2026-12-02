import { ArgumentsHost, BadRequestException } from '@nestjs/common';
import { AllExceptionsFilter } from './all-exceptions.filter';
import { StructuredLoggerService } from '../logger/structured-logger.service';

describe('AllExceptionsFilter', () => {
  let filter: AllExceptionsFilter;

  beforeEach(() => {
    filter = new AllExceptionsFilter(
      StructuredLoggerService.withLevel('error'),
    );
  });

  function createMockHost(url = '/api/v1/test', requestId = 'req-123') {
    const json = jest.fn();
    const status = jest.fn().mockReturnValue({ json });
    const host = {
      switchToHttp: () => ({
        getResponse: () => ({ status }),
        getRequest: () => ({
          method: 'GET',
          url,
          originalUrl: url,
          requestId,
        }),
      }),
    } as unknown as ArgumentsHost;

    return { host, status, json };
  }

  it('formats HttpException validation errors consistently', () => {
    const { host, status, json } = createMockHost();
    filter.catch(new BadRequestException(['field must not be empty']), host);

    expect(status).toHaveBeenCalledWith(400);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: false,
        path: '/api/v1/test',
        requestId: 'req-123',
        error: {
          code: 'BAD_REQUEST',
          message: 'Request validation failed',
          statusCode: 400,
          details: [{ message: 'field must not be empty' }],
        },
      }),
    );
  });

  it('masks unexpected non-HTTP errors as 500 without leaking internals', () => {
    const { host, status, json } = createMockHost();
    filter.catch(new Error('sensitive db connection string'), host);

    expect(status).toHaveBeenCalledWith(500);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: false,
        error: {
          code: 'INTERNAL_SERVER_ERROR',
          message: 'An unexpected internal error occurred',
          statusCode: 500,
        },
      }),
    );
  });
});
