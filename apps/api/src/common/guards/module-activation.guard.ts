import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { OpticaModuleKey } from '@optica/shared';
import {
  IS_PUBLIC_KEY,
  REQUIRE_MODULE_KEY,
  SecurityRequestContext,
} from '../decorators/security.decorators';

@Injectable()
export class ModuleActivationGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const requiredModule = this.reflector.getAllAndOverride<
      OpticaModuleKey | undefined
    >(REQUIRE_MODULE_KEY, [context.getHandler(), context.getClass()]);

    if (!requiredModule) {
      return true;
    }

    const request = context.switchToHttp().getRequest<SecurityRequestContext>();
    if (request.authUser?.isSuperAdmin) {
      return true;
    }

    const tenantContext = request.tenantContext;
    if (!tenantContext) {
      throw new ForbiddenException('Organization context is required');
    }

    if (
      tenantContext.subscriptionStatus &&
      tenantContext.subscriptionStatus !== 'ACTIVE' &&
      tenantContext.subscriptionStatus !== 'TRIAL'
    ) {
      throw new ForbiddenException(
        'An active or trial subscription is required to access this module',
      );
    }

    if (!tenantContext.enabledModules.includes(requiredModule)) {
      throw new ForbiddenException(
        `Module "${requiredModule}" is not enabled for this organization`,
      );
    }

    return true;
  }
}
