import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import {
  ALL_OPTICA_PERMISSIONS,
  PERMISSION_CATALOGUE,
  PERMISSION_MODULE_MAP,
  RECOMMENDED_ROLE_TEMPLATES,
  VALID_PERMISSION_KEYS,
} from '@optica/shared';
import { FullTenantContext } from '../../common/decorators/security.decorators';

@Injectable()
export class PermissionsService {
  getCatalogue() {
    const groupsMap = new Map<
      string,
      {
        moduleKey: string;
        moduleLabel: string;
        permissions: (typeof PERMISSION_CATALOGUE)[number][];
      }
    >();

    for (const def of PERMISSION_CATALOGUE) {
      const existing = groupsMap.get(def.moduleKey);
      if (existing) {
        existing.permissions.push(def);
      } else {
        groupsMap.set(def.moduleKey, {
          moduleKey: def.moduleKey,
          moduleLabel: def.moduleLabel,
          permissions: [def],
        });
      }
    }

    return {
      totalPermissions: PERMISSION_CATALOGUE.length,
      modules: Array.from(groupsMap.values()),
      permissions: PERMISSION_CATALOGUE,
      recommendedTemplates: RECOMMENDED_ROLE_TEMPLATES,
    };
  }

  validatePermissionKeys(permissionKeys: string[]): string[] {
    const unique = Array.from(new Set(permissionKeys.map((k) => k.trim())));
    const invalid = unique.filter((k) => !VALID_PERMISSION_KEYS.has(k));
    if (invalid.length > 0) {
      throw new BadRequestException(
        `Invalid permission keys: ${invalid.join(', ')}`,
      );
    }
    return unique;
  }

  assertWithinDelegationScope(
    actorContext: FullTenantContext,
    targetPermissions: string[],
  ): void {
    if (actorContext.isSuperAdmin || actorContext.isOwner) {
      return;
    }

    const actorPerms = new Set(actorContext.permissions);
    const escalated = targetPermissions.filter((perm) => !actorPerms.has(perm));

    if (escalated.length > 0) {
      throw new ForbiddenException(
        `Privilege escalation denied: cannot delegate permissions outside your authority (${escalated.join(', ')})`,
      );
    }
  }

  getModuleForPermission(permissionKey: string): string | undefined {
    return PERMISSION_MODULE_MAP[permissionKey];
  }

  getAllPermissions(): readonly string[] {
    return ALL_OPTICA_PERMISSIONS;
  }
}
