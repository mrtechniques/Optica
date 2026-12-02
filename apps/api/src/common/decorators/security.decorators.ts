import {
  createParamDecorator,
  ExecutionContext,
  SetMetadata,
} from '@nestjs/common';
import { OpticaModuleKey, ResolvedTenantContext } from '@optica/shared';

export const IS_PUBLIC_KEY = 'optica:isPublic';
export const SKIP_ORG_CHECK_KEY = 'optica:skipOrgCheck';
export const REQUIRE_BRANCH_KEY = 'optica:requireBranch';
export const REQUIRE_MODULE_KEY = 'optica:requireModule';
export const REQUIRE_PERMISSIONS_KEY = 'optica:requirePermissions';
export const REQUIRE_SUPER_ADMIN_KEY = 'optica:requireSuperAdmin';

export interface AuthenticatedUser {
  userId: string;
  email: string;
  isSuperAdmin: boolean;
  sessionId?: string;
}

export interface FullTenantContext extends ResolvedTenantContext {
  organizationName: string;
  organizationSlug: string;
  activeBranchName: string | null;
  authorizedBranches: Array<{
    id: string;
    code: string;
    name: string;
    isHeadquarters: boolean;
    isManager: boolean;
  }>;
  roles: Array<{
    id: string;
    code: string;
    name: string;
    branchId: string | null;
  }>;
  enabledModules: string[];
  subscriptionStatus: string | null;
  planCode: string | null;
  maxBranches: number | null;
}

export interface SecurityRequestContext {
  authUser?: AuthenticatedUser;
  tenantContext?: FullTenantContext;
  requestId?: string;
  headers: Record<string, string | string[] | undefined>;
  cookies?: Record<string, string | undefined>;
  ip?: string;
  socket?: { remoteAddress?: string };
}

export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

export const SkipOrganizationCheck = () =>
  SetMetadata(SKIP_ORG_CHECK_KEY, true);

export const RequireBranch = () => SetMetadata(REQUIRE_BRANCH_KEY, true);

export const RequireModule = (moduleKey: OpticaModuleKey) =>
  SetMetadata(REQUIRE_MODULE_KEY, moduleKey);

export const RequirePermissions = (...permissions: string[]) =>
  SetMetadata(REQUIRE_PERMISSIONS_KEY, permissions);

export const RequireSuperAdmin = () =>
  SetMetadata(REQUIRE_SUPER_ADMIN_KEY, true);

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedUser | undefined => {
    const request = ctx.switchToHttp().getRequest<SecurityRequestContext>();
    return request.authUser;
  },
);

export const TenantContext = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): FullTenantContext | undefined => {
    const request = ctx.switchToHttp().getRequest<SecurityRequestContext>();
    return request.tenantContext;
  },
);
