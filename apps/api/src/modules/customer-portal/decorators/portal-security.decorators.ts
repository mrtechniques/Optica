import { SetMetadata } from '@nestjs/common';
import { PortalPermission } from '@optica/shared';

export const IS_PORTAL_PUBLIC_KEY = 'isPortalPublic';
export const PORTAL_PERMISSIONS_KEY = 'portalPermissions';
export const REQUIRE_PORTAL_ORG_KEY = 'requirePortalOrg';

export const PortalPublic = () => SetMetadata(IS_PORTAL_PUBLIC_KEY, true);

export const RequirePortalPermissions = (...permissions: PortalPermission[]) =>
  SetMetadata(PORTAL_PERMISSIONS_KEY, permissions);

export const SkipPortalOrgCheck = () =>
  SetMetadata(REQUIRE_PORTAL_ORG_KEY, false);

export interface PortalRequestUser {
  portalAccountId: string;
  email: string;
  fullName: string;
  sessionId: string;
  organizationId: string | null;
  customerId: string | null;
  permissions: readonly string[];
  tokenScope: 'PORTAL';
}
