import { BadRequestException, ForbiddenException } from '@nestjs/common';
import type { FullTenantContext } from '../../common/decorators/security.decorators';
import { AnalyticsCacheService } from './analytics-cache.service';
import {
  resolveAuthorizedBranchIds,
  resolveDateRange,
  toNum,
} from './analytics-helpers';

describe('Analytics Helpers & Cache Isolation', () => {
  it('resolves date presets and rejects invalid custom ranges', () => {
    const last7 = resolveDateRange({ preset: 'LAST_7_DAYS' });
    expect(last7.from <= last7.to).toBe(true);
    expect(last7.prevTo < last7.from).toBe(true);

    const custom = resolveDateRange({
      preset: 'CUSTOM',
      fromDate: '2026-04-01',
      toDate: '2026-04-30',
    });
    expect(custom.fromIso).toBe('2026-04-01');
    expect(custom.toIso).toBe('2026-04-30');

    expect(() =>
      resolveDateRange({
        preset: 'CUSTOM',
        fromDate: '2026-05-01',
        toDate: '2026-04-01',
      }),
    ).toThrow(BadRequestException);
  });

  it('enforces branch authorization boundaries', () => {
    const ownerCtx = {
      isOwner: true,
      isSuperAdmin: false,
      authorizedBranchIds: ['b1'],
    } as FullTenantContext;
    expect(resolveAuthorizedBranchIds(ownerCtx).branchIds).toBeNull();

    const mgrCtx = {
      isOwner: false,
      isSuperAdmin: false,
      authorizedBranchIds: ['b1'],
    } as FullTenantContext;
    expect(resolveAuthorizedBranchIds(mgrCtx, 'b1').branchIds).toEqual(['b1']);
    expect(() => resolveAuthorizedBranchIds(mgrCtx, 'b2')).toThrow(
      ForbiddenException,
    );
  });

  it('isolates cache keys by organization and invalidates cleanly', async () => {
    const cache = new AnalyticsCacheService();
    const keyA = cache.buildKey({
      organizationId: 'org-a',
      reportKey: 'executive',
      branchScope: 'ALL',
      fromIso: '2026-04-01',
      toIso: '2026-04-30',
    });
    const keyB = cache.buildKey({
      organizationId: 'org-b',
      reportKey: 'executive',
      branchScope: 'ALL',
      fromIso: '2026-04-01',
      toIso: '2026-04-30',
    });

    await cache.getOrCompute(keyA, () => Promise.resolve({ org: 'A' }));
    await cache.getOrCompute(keyB, () => Promise.resolve({ org: 'B' }));

    cache.invalidateOrganization('org-a');
    const recomputedA = await cache.getOrCompute(keyA, () =>
      Promise.resolve({ org: 'A2' }),
    );
    const cachedB = await cache.getOrCompute(keyB, () =>
      Promise.resolve({ org: 'B2' }),
    );

    expect(recomputedA.org).toBe('A2');
    expect(cachedB.org).toBe('B');
    expect(toNum('123.456')).toBe(123.46);
  });
});
