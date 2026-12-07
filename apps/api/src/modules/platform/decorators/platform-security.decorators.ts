import { SetMetadata } from '@nestjs/common';
import { PlatformPermission, PlatformRole } from '@optica/shared';

export const IS_PLATFORM_PUBLIC_KEY = 'isPlatformPublic';
export const PLATFORM_ROLES_KEY = 'platformRoles';
export const PLATFORM_PERMISSIONS_KEY = 'platformPermissions';

export const PlatformPublic = () => SetMetadata(IS_PLATFORM_PUBLIC_KEY, true);

export const RequirePlatformRoles = (...roles: PlatformRole[]) =>
  SetMetadata(PLATFORM_ROLES_KEY, roles);

export const RequirePlatformPermissions = (
  ...permissions: PlatformPermission[]
) => SetMetadata(PLATFORM_PERMISSIONS_KEY, permissions);

export interface PlatformRequestUser {
  id: string;
  email: string;
  fullName: string;
  role: PlatformRole;
  permissions: string[];
  sessionId: string;
  tokenScope: 'PLATFORM';
}
