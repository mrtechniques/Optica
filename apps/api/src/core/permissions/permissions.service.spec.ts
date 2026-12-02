import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { OPTICA_PERMISSIONS } from '@optica/shared';
import { FullTenantContext } from '../../common/decorators/security.decorators';
import { PermissionsService } from './permissions.service';

describe('PermissionsService', () => {
  let service: PermissionsService;

  beforeEach(() => {
    service = new PermissionsService();
  });

  it('returns grouped permission catalogue and templates', () => {
    const catalogue = service.getCatalogue();
    expect(catalogue.totalPermissions).toBeGreaterThan(25);
    expect(catalogue.modules.length).toBeGreaterThan(5);
    expect(catalogue.recommendedTemplates.length).toBeGreaterThanOrEqual(4);
  });

  it('rejects unknown permission keys', () => {
    expect(() =>
      service.validatePermissionKeys([
        OPTICA_PERMISSIONS.SALES_READ,
        'unknown.fake_perm',
      ]),
    ).toThrow(BadRequestException);
  });

  it('prevents non-owners from delegating permissions they do not hold', () => {
    const managerCtx = {
      isSuperAdmin: false,
      isOwner: false,
      permissions: [
        OPTICA_PERMISSIONS.ROLES_CREATE,
        OPTICA_PERMISSIONS.SALES_READ,
      ],
    } as FullTenantContext;

    expect(() =>
      service.assertWithinDelegationScope(managerCtx, [
        OPTICA_PERMISSIONS.SALES_READ,
      ]),
    ).not.toThrow();

    expect(() =>
      service.assertWithinDelegationScope(managerCtx, [
        OPTICA_PERMISSIONS.ACCOUNTING_APPROVE,
      ]),
    ).toThrow(ForbiddenException);
  });
});
