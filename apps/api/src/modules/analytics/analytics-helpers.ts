import { BadRequestException, ForbiddenException } from '@nestjs/common';
import type { AnalyticsDatePreset } from '@optica/validators';
import { Prisma } from '@prisma/client';
import type { FullTenantContext } from '../../common/decorators/security.decorators';

export interface ResolvedDateRange {
  preset: AnalyticsDatePreset;
  from: Date;
  to: Date;
  prevFrom: Date;
  prevTo: Date;
  fromIso: string;
  toIso: string;
}

export function toNum(
  value: Prisma.Decimal | number | string | null | undefined,
): number {
  if (value === null || value === undefined) return 0;
  return Number(new Prisma.Decimal(value).toFixed(2));
}

export function resolveDateRange(params: {
  preset?: AnalyticsDatePreset;
  fromDate?: string;
  toDate?: string;
}): ResolvedDateRange {
  const now = new Date();
  const todayStart = new Date(
    Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate(),
      0,
      0,
      0,
      0,
    ),
  );
  const todayEnd = new Date(
    Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate(),
      23,
      59,
      59,
      999,
    ),
  );

  const preset: AnalyticsDatePreset = params.preset ?? 'LAST_30_DAYS';
  let from = new Date(todayStart);
  let to = new Date(todayEnd);

  if (preset === 'CUSTOM' || (params.fromDate && params.toDate)) {
    if (!params.fromDate || !params.toDate) {
      throw new BadRequestException(
        'Both fromDate and toDate are required for CUSTOM date range.',
      );
    }
    from = new Date(`${params.fromDate.slice(0, 10)}T00:00:00.000Z`);
    to = new Date(`${params.toDate.slice(0, 10)}T23:59:59.999Z`);
    if (
      Number.isNaN(from.getTime()) ||
      Number.isNaN(to.getTime()) ||
      from > to
    ) {
      throw new BadRequestException('Invalid date range.');
    }
  } else if (preset === 'TODAY') {
    from = todayStart;
    to = todayEnd;
  } else if (preset === 'YESTERDAY') {
    from = new Date(todayStart.getTime() - 86_400_000);
    to = new Date(todayEnd.getTime() - 86_400_000);
  } else if (preset === 'LAST_7_DAYS') {
    from = new Date(todayStart.getTime() - 6 * 86_400_000);
    to = todayEnd;
  } else if (preset === 'LAST_30_DAYS') {
    from = new Date(todayStart.getTime() - 29 * 86_400_000);
    to = todayEnd;
  } else if (preset === 'THIS_MONTH') {
    from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    to = todayEnd;
  } else if (preset === 'PREVIOUS_MONTH') {
    from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
    to = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0, 23, 59, 59, 999),
    );
  } else if (preset === 'THIS_QUARTER') {
    const qStartMonth = Math.floor(now.getUTCMonth() / 3) * 3;
    from = new Date(Date.UTC(now.getUTCFullYear(), qStartMonth, 1));
    to = todayEnd;
  } else if (preset === 'THIS_FY') {
    const fyStartYear =
      now.getUTCMonth() >= 3 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
    from = new Date(Date.UTC(fyStartYear, 3, 1));
    to = todayEnd;
  } else if (preset === 'PREVIOUS_FY') {
    const fyStartYear =
      now.getUTCMonth() >= 3
        ? now.getUTCFullYear() - 1
        : now.getUTCFullYear() - 2;
    from = new Date(Date.UTC(fyStartYear, 3, 1));
    to = new Date(Date.UTC(fyStartYear + 1, 2, 31, 23, 59, 59, 999));
  }

  const spanMs = Math.max(86_400_000, to.getTime() - from.getTime() + 1);
  const prevTo = new Date(from.getTime() - 1);
  const prevFrom = new Date(prevTo.getTime() - spanMs + 1);

  return {
    preset,
    from,
    to,
    prevFrom,
    prevTo,
    fromIso: from.toISOString().slice(0, 10),
    toIso: to.toISOString().slice(0, 10),
  };
}

export function resolveAuthorizedBranchIds(
  ctx: FullTenantContext,
  requestedBranchId?: string,
): { branchIds: string[] | null; singleBranchId?: string } {
  if (requestedBranchId) {
    if (
      !ctx.isOwner &&
      !ctx.isSuperAdmin &&
      !ctx.authorizedBranchIds.includes(requestedBranchId)
    ) {
      throw new ForbiddenException(
        'You are not authorized to view analytics for the requested branch.',
      );
    }
    return {
      branchIds: [requestedBranchId],
      singleBranchId: requestedBranchId,
    };
  }

  if (ctx.isOwner || ctx.isSuperAdmin) {
    return { branchIds: null };
  }

  return {
    branchIds: ctx.authorizedBranchIds,
    ...(ctx.authorizedBranchIds.length === 1
      ? { singleBranchId: ctx.authorizedBranchIds[0] }
      : {}),
  };
}
