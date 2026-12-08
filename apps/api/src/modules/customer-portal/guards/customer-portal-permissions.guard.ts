import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { PortalPermission } from '@optica/shared';
import {
  IS_PORTAL_PUBLIC_KEY,
  PORTAL_PERMISSIONS_KEY,
  PortalRequestUser,
} from '../decorators/portal-security.decorators';

@Injectable()
export class CustomerPortalPermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(
      IS_PORTAL_PUBLIC_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (isPublic) {
      return true;
    }

    const required = this.reflector.getAllAndOverride<PortalPermission[]>(
      PORTAL_PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!required || required.length === 0) {
      return true;
    }

    const request = context
      .switchToHttp()
      .getRequest<Request & { portalUser?: PortalRequestUser }>();
    const user = request.portalUser;
    if (!user) {
      throw new ForbiddenException('Customer portal identity required');
    }

    const missing = required.filter((perm) => !user.permissions.includes(perm));
    if (missing.length > 0) {
      throw new ForbiddenException(
        `Missing customer portal permission(s): ${missing.join(', ')}`,
      );
    }

    return true;
  }
}
