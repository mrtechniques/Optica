import { BadRequestException, ForbiddenException } from '@nestjs/common';
import type { FullTenantContext } from '../../common/decorators/security.decorators';
import { AnalyticsCacheService } from './analytics-cache.service';
import {
  applySortSearchPaginate,
  resolveAuthorizedBranchIds,
  resolveDateRange,
  toNum,
} from './analytics-helpers';
import { EmployeePerformanceService } from './employee-performance.service';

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

  it('computes organization-timezone boundaries and new date presets accurately', () => {
    // 2026-06-15 20:00:00 UTC is 2026-06-16 01:30:00 in Asia/Kolkata (+05:30)
    const now = new Date('2026-06-15T20:00:00.000Z');
    const istToday = resolveDateRange({
      preset: 'TODAY',
      timezone: 'Asia/Kolkata',
      now,
    });
    expect(istToday.fromIso).toBe('2026-06-16');
    expect(istToday.toIso).toBe('2026-06-16');
    expect(istToday.from.toISOString()).toBe('2026-06-15T18:30:00.000Z');

    const fy = resolveDateRange({
      preset: 'FINANCIAL_YEAR',
      timezone: 'Asia/Kolkata',
      financialYearStartMonth: 4,
      now,
    });
    expect(fy.fromIso).toBe('2026-04-01');

    const thisWeek = resolveDateRange({
      preset: 'THIS_WEEK',
      timezone: 'UTC',
      now: new Date('2026-06-17T12:00:00.000Z'), // Wednesday
    });
    expect(thisWeek.fromIso).toBe('2026-06-15'); // Monday
  });

  it('supports server-side search, sorting, and pagination', () => {
    const rows = [
      { name: 'Charlie', netSales: 300 },
      { name: 'Alice', netSales: 500 },
      { name: 'Bob', netSales: 100 },
    ];
    const res = applySortSearchPaginate(rows, {
      search: 'li',
      searchFields: ['name'],
      sortBy: 'netSales',
      sortOrder: 'desc',
      page: 1,
      limit: 1,
    });
    expect(res.total).toBe(2);
    expect(res.totalPages).toBe(2);
    expect(res.items[0].name).toBe('Alice');
  });

  it('attributes employee sales, returns, split payments, credit exposure & unassigned bucket accurately', async () => {
    const mockPrisma = {
      sale: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 's1',
            createdById: 'emp-1',
            grandTotal: '1000.00',
            discountAmount: '50.00',
            taxAmount: '152.54',
            balanceDue: '200.00', // credit balance, not collected cash
          },
          {
            id: 's2',
            createdById: null, // unassigned
            grandTotal: '400.00',
            discountAmount: '0.00',
            taxAmount: '61.02',
            balanceDue: '0.00',
          },
        ]),
      },
      salesReturn: {
        findMany: jest.fn().mockResolvedValue([
          {
            totalReturnAmount: '150.00',
            sale: { createdById: 'emp-1' },
          },
        ]),
      },
      paymentAllocation: {
        findMany: jest.fn().mockResolvedValue([
          // Split payment on s1: 500 CASH + 300 UPI = 800 collected, 200 credit due
          {
            allocatedAmount: '500.00',
            sale: { createdById: 'emp-1' },
            payment: { paymentMethod: 'CASH' },
          },
          {
            allocatedAmount: '300.00',
            sale: { createdById: 'emp-1' },
            payment: { paymentMethod: 'UPI' },
          },
          {
            allocatedAmount: '400.00',
            sale: { createdById: null },
            payment: { paymentMethod: 'CARD' },
          },
        ]),
      },
      appointment: {
        groupBy: jest
          .fn()
          .mockResolvedValue([
            { assignedOptometristId: 'emp-1', _count: { _all: 3 } },
          ]),
      },
      user: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'emp-1',
            firstName: 'Asha',
            lastName: 'Rao',
            email: 'asha@optica.test',
          },
        ]),
      },
    };

    const service = new EmployeePerformanceService(mockPrisma as never);
    const range = resolveDateRange({ preset: 'LAST_30_DAYS', timezone: 'UTC' });
    const result = await service.getEmployeePerformanceReport(
      'org-1',
      null,
      range,
      {},
      true,
    );

    expect(result.totals.totalGrossSales).toBe(1400);
    expect(result.totals.totalReturns).toBe(150);
    expect(result.totals.totalNetSales).toBe(1250);
    expect(result.totals.totalCollections).toBe(1200);
    expect(result.totals.totalCreditDue).toBe(200);

    const emp1 = result.items.find((i) => i.employeeId === 'emp-1')!;
    expect(emp1.netSales).toBe(850); // 1000 - 150
    expect(emp1.cashCollected).toBe(500);
    expect(emp1.upiCollected).toBe(300);
    expect(emp1.collectionsTotal).toBe(800);
    expect(emp1.creditBalanceDue).toBe(200);
    expect(emp1.contributionPct).toBe(68); // 850 / 1250 * 100

    const unassigned = result.items.find((i) => i.employeeId === 'UNASSIGNED')!;
    expect(unassigned.employeeName).toBe('Unassigned');
    expect(unassigned.cardCollected).toBe(400);
  });
});
