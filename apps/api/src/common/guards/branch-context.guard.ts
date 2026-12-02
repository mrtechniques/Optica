import {
  BadRequestException,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  IS_PUBLIC_KEY,
  REQUIRE_BRANCH_KEY,
  SecurityRequestContext,
} from '../decorators/security.decorators';

@Injectable()
export class BranchContextGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const requireBranch = this.reflector.getAllAndOverride<boolean>(
      REQUIRE_BRANCH_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!requireBranch) {
      return true;
    }

    const request = context.switchToHttp().getRequest<SecurityRequestContext>();
    const tenantContext = request.tenantContext;

    if (!tenantContext) {
      throw new ForbiddenException('Organization context is required');
    }

    if (!tenantContext.activeBranchId) {
      throw new BadRequestException(
        'Active branch selection (X-Branch-Id) is required',
      );
    }

    if (
      !tenantContext.authorizedBranchIds.includes(tenantContext.activeBranchId)
    ) {
      throw new ForbiddenException('Access to selected branch is denied');
    }

    return true;
  }
}
