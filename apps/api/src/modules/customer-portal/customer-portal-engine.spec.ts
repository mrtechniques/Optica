import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { CustomerPortalAccessService } from './customer-portal-access.service';
import { CustomerPortalAuthService } from './customer-portal-auth.service';
import { CustomerPortalAuthGuard } from './guards/customer-portal-auth.guard';

describe('Module 16 Customer Portal Security & Privacy Engine', () => {
  it('hashes and verifies portal passwords with scrypt timing-safe check', () => {
    const authService = new CustomerPortalAuthService(
      {} as never,
      {} as never,
      {} as never,
    );
    const hash = authService.hashPassword('CustomerPass#2026');
    expect(authService.verifyPassword('CustomerPass#2026', hash)).toBe(true);
    expect(authService.verifyPassword('WrongPass', hash)).toBe(false);
  });

  it('rejects staff/platform JWTs on CustomerPortalAuthGuard', async () => {
    const reflector = {
      getAllAndOverride: jest.fn().mockReturnValue(false),
    } as unknown as Reflector;
    const guard = new CustomerPortalAuthGuard(
      reflector,
      {
        verify: jest.fn().mockReturnValue({
          sub: 'staff-1',
          email: 'staff@shop.in',
          tokenScope: 'PLATFORM',
          type: 'platform_access',
        }),
      } as never,
      { get: jest.fn().mockReturnValue('secret') } as never,
      {} as never,
    );

    const ctx = {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => ({
          headers: { authorization: 'Bearer staff.jwt.token' },
        }),
      }),
    } as never;

    await expect(guard.canActivate(ctx)).rejects.toThrow(UnauthorizedException);
  });

  it('enforces active non-expired PatientRepresentative links and blocks expired ones', async () => {
    const past = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000);
    const future = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000);

    const prismaMock = {
      patient: {
        findFirst: jest.fn().mockResolvedValue({ id: 'pat-own' }),
      },
      patientRepresentative: {
        findMany: jest.fn().mockResolvedValue([
          { patientId: 'pat-valid', validFrom: past, validUntil: future },
          { patientId: 'pat-expired', validFrom: past, validUntil: past },
        ]),
      },
    };

    const access = new CustomerPortalAccessService(prismaMock as never);
    const allowed = await access.getAuthorizedPatientIds('org-1', 'cust-1');

    expect(allowed).toContain('pat-own');
    expect(allowed).toContain('pat-valid');
    expect(allowed).not.toContain('pat-expired');

    await expect(
      access.assertPatientAccess('org-1', 'cust-1', 'pat-expired'),
    ).rejects.toThrow(ForbiddenException);
  });
});
