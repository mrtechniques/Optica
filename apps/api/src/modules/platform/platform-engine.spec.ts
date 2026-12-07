import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PLATFORM_PERMISSIONS } from '@optica/shared';
import { PlatformAuthGuard } from './guards/platform-auth.guard';
import { PlatformPermissionsGuard } from './guards/platform-permissions.guard';
import { PlatformRolesGuard } from './guards/platform-roles.guard';
import { PlatformAuthService } from './platform-auth.service';

function makeContext(request: Record<string, unknown>) {
  return {
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({
      getRequest: () => request,
    }),
  } as never;
}

describe('Module 14 Platform Security & Engine', () => {
  it('hashes and verifies platform passwords with scrypt timing-safe check', () => {
    const service = new PlatformAuthService(
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );
    const hash = service.hashPassword('StrongPlatformPass#2026');
    expect(hash).toContain(':');
    expect(service.verifyPassword('StrongPlatformPass#2026', hash)).toBe(true);
    expect(service.verifyPassword('WrongPassword!', hash)).toBe(false);
  });

  it('rejects requests without bearer token in PlatformAuthGuard', async () => {
    const reflector = {
      getAllAndOverride: jest.fn().mockReturnValue(false),
    } as unknown as Reflector;
    const guard = new PlatformAuthGuard(
      reflector,
      {} as never,
      { get: jest.fn().mockReturnValue('secret') } as never,
      {} as never,
    );

    await expect(
      guard.canActivate(makeContext({ headers: {} })),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('rejects tenant/non-platform JWT payloads in PlatformAuthGuard', async () => {
    const reflector = {
      getAllAndOverride: jest.fn().mockReturnValue(false),
    } as unknown as Reflector;
    const guard = new PlatformAuthGuard(
      reflector,
      {
        verify: jest.fn().mockReturnValue({
          sub: 'user-1',
          email: 'owner@shop.in',
          tokenScope: 'TENANT',
          type: 'access',
        }),
      } as never,
      { get: jest.fn().mockReturnValue('secret') } as never,
      {} as never,
    );

    await expect(
      guard.canActivate(
        makeContext({ headers: { authorization: 'Bearer tenant.jwt.token' } }),
      ),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('enforces PlatformRolesGuard and PlatformPermissionsGuard', () => {
    const reflector = {
      getAllAndOverride: jest
        .fn()
        .mockReturnValueOnce(false)
        .mockReturnValueOnce(['SUPER_ADMIN']),
    } as unknown as Reflector;

    const rolesGuard = new PlatformRolesGuard(reflector);
    expect(() =>
      rolesGuard.canActivate(
        makeContext({
          platformAdmin: { role: 'PLATFORM_VIEWER', permissions: [] },
        }),
      ),
    ).toThrow(ForbiddenException);

    const permReflector = {
      getAllAndOverride: jest
        .fn()
        .mockReturnValueOnce(false)
        .mockReturnValueOnce([PLATFORM_PERMISSIONS.ORGANIZATIONS_SUSPEND]),
    } as unknown as Reflector;
    const permGuard = new PlatformPermissionsGuard(permReflector);
    expect(() =>
      permGuard.canActivate(
        makeContext({
          platformAdmin: {
            role: 'PLATFORM_VIEWER',
            permissions: [PLATFORM_PERMISSIONS.ORGANIZATIONS_VIEW],
          },
        }),
      ),
    ).toThrow(ForbiddenException);
  });
});
