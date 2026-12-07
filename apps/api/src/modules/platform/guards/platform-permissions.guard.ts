import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PlatformPermission } from '@optica/shared';
import type { Request } from 'express';
import {
  IS_PLATFORM_PUBLIC_KEY,
  PLATFORM_PERMISSIONS_KEY,
  PlatformRequestUser,
} from '../decorators/platform-security.decorators';

@Injectable()
export class PlatformPermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(
      IS_PLATFORM_PUBLIC_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (isPublic) {
      return true;
    }

    const requiredPermissions = this.reflector.getAllAndOverride<
      PlatformPermission[]
    >(PLATFORM_PERMISSIONS_KEY, [context.getHandler(), context.getClass()]);

    if (!requiredPermissions || requiredPermissions.length === 0) {
      return true;
    }

    const request = context
      .switchToHttp()
      .getRequest<Request & { platformAdmin?: PlatformRequestUser }>();
    const admin = request.platformAdmin;
    if (!admin) {
      throw new ForbiddenException('Platform administrator identity required');
    }

    if (admin.role === 'SUPER_ADMIN') {
      return true;
    }

    const missing = requiredPermissions.filter(
      (permission) => !admin.permissions.includes(permission),
    );
    if (missing.length > 0) {
      throw new ForbiddenException(
        `Missing platform permission(s): ${missing.join(', ')}`,
      );
    }

    return true;
  }
}
