import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuditService } from '../../core/audit/audit.service';
import {
  IS_PUBLIC_KEY,
  REQUIRE_PERMISSIONS_KEY,
  SecurityRequestContext,
} from '../decorators/security.decorators';

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly auditService: AuditService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const requiredPermissions = this.reflector.getAllAndOverride<
      string[] | undefined
    >(REQUIRE_PERMISSIONS_KEY, [context.getHandler(), context.getClass()]);

    if (!requiredPermissions || requiredPermissions.length === 0) {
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

    if (tenantContext.isOwner) {
      return true;
    }

    const granted = new Set(tenantContext.permissions);
    const missing = requiredPermissions.filter((perm) => !granted.has(perm));

    if (missing.length > 0) {
      await this.auditService.log({
        organizationId: tenantContext.organizationId,
        branchId: tenantContext.activeBranchId,
        actorUserId: tenantContext.userId,
        action: 'PERMISSION_DENIED',
        entityType: 'Permission',
        entityId: missing.join(','),
        ipAddress: request.ip ?? request.socket?.remoteAddress,
        requestId: request.requestId,
      });
      throw new ForbiddenException(
        `Missing required permissions: ${missing.join(', ')}`,
      );
    }

    return true;
  }
}
