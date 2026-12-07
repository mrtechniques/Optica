import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PlatformRole } from '@optica/shared';
import type { Request } from 'express';
import {
  IS_PLATFORM_PUBLIC_KEY,
  PLATFORM_ROLES_KEY,
  PlatformRequestUser,
} from '../decorators/platform-security.decorators';

@Injectable()
export class PlatformRolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(
      IS_PLATFORM_PUBLIC_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (isPublic) {
      return true;
    }

    const requiredRoles = this.reflector.getAllAndOverride<PlatformRole[]>(
      PLATFORM_ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    const request = context
      .switchToHttp()
      .getRequest<Request & { platformAdmin?: PlatformRequestUser }>();
    const admin = request.platformAdmin;
    if (!admin) {
      throw new ForbiddenException('Platform administrator identity required');
    }

    if (!requiredRoles.includes(admin.role)) {
      throw new ForbiddenException(
        `Platform role ${admin.role} is not permitted for this operation`,
      );
    }

    return true;
  }
}
