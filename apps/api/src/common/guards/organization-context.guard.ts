import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { CONTEXT_HEADERS } from '@optica/shared';
import { TenantContextService } from '../../core/context/tenant-context.service';
import {
  IS_PUBLIC_KEY,
  REQUIRE_BRANCH_KEY,
  REQUIRE_SUPER_ADMIN_KEY,
  SecurityRequestContext,
  SKIP_ORG_CHECK_KEY,
} from '../decorators/security.decorators';

@Injectable()
export class OrganizationContextGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tenantContextService: TenantContextService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<SecurityRequestContext>();
    if (!request.authUser) {
      throw new UnauthorizedException('Authenticated user context missing');
    }

    const requireSuperAdmin = this.reflector.getAllAndOverride<boolean>(
      REQUIRE_SUPER_ADMIN_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (requireSuperAdmin && !request.authUser.isSuperAdmin) {
      throw new ForbiddenException('Super Admin privileges required');
    }

    const skipOrgCheck =
      this.reflector.getAllAndOverride<boolean>(SKIP_ORG_CHECK_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) ?? false;

    const requireBranch =
      this.reflector.getAllAndOverride<boolean>(REQUIRE_BRANCH_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) ?? false;

    const rawOrgHeader = request.headers[CONTEXT_HEADERS.ORGANIZATION_ID];
    const requestedOrganizationId =
      typeof rawOrgHeader === 'string' && rawOrgHeader.trim().length > 0
        ? rawOrgHeader.trim()
        : undefined;

    const rawBranchHeader = request.headers[CONTEXT_HEADERS.BRANCH_ID];
    const requestedBranchId =
      typeof rawBranchHeader === 'string' && rawBranchHeader.trim().length > 0
        ? rawBranchHeader.trim()
        : undefined;

    const resolved = await this.tenantContextService.resolveForRequest({
      authUser: request.authUser,
      requestedOrganizationId,
      requestedBranchId,
      skipOrganizationCheck: skipOrgCheck || Boolean(requireSuperAdmin),
      requireBranch,
      requestId: request.requestId,
      ipAddress: request.ip ?? request.socket?.remoteAddress,
    });

    request.tenantContext = resolved;
    return true;
  }
}
