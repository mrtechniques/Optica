import { randomUUID } from 'node:crypto';
import { Injectable, NestMiddleware } from '@nestjs/common';
import { NextFunction, Request, Response } from 'express';

export interface RequestWithId extends Request {
  requestId?: string;
}

@Injectable()
export class RequestIdMiddleware implements NestMiddleware {
  use(req: RequestWithId, res: Response, next: NextFunction): void {
    const incoming = req.headers['x-request-id'];
    const normalized =
      typeof incoming === 'string' &&
      incoming.trim().length > 0 &&
      incoming.trim().length <= 128
        ? incoming.trim()
        : randomUUID();

    req.requestId = normalized;
    res.setHeader('X-Request-Id', normalized);
    next();
  }
}
