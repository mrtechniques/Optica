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
  timezone: string;
}

export function toNum(
  value: Prisma.Decimal | number | string | null | undefined,
): number {
  if (value === null || value === undefined) return 0;
  return Number(new Prisma.Decimal(value).toFixed(2));
}

function normalizeTimezone(tz?: string): string {
  if (!tz) return 'UTC';
  try {
    Intl.DateTimeFormat('en-US', { timeZone: tz }).format(new Date());
    return tz;
  } catch {
    return 'UTC';
  }
}

function getZonedDateParts(
  date: Date,
  timeZone: string,
): {
  year: number;
  month: number; // 1-12
  day: number;
  weekday: number; // 0=Sun..6=Sat
} {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
  });
  const parts = fmt.formatToParts(date);
  const map = new Map(parts.map((p) => [p.type, p.value]));
  const year = Number(map.get('year') ?? date.getUTCFullYear());
  const month = Number(map.get('month') ?? date.getUTCMonth() + 1);
  const day = Number(map.get('day') ?? date.getUTCDate());
  const wk = (map.get('weekday') ?? '').toLowerCase();
  const wkMap: Record<string, number> = {
    sun: 0,
    mon: 1,
    tue: 2,
    wed: 3,
    thu: 4,
    fri: 5,
    sat: 6,
  };
  return { year, month, day, weekday: wkMap[wk] ?? date.getUTCDay() };
}

function getTimeZoneOffsetMs(utcDate: Date, timeZone: string): number {
  if (timeZone === 'UTC') return 0;
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  const parts = fmt.formatToParts(utcDate);
  const get = (t: string) =>
    Number(parts.find((p) => p.type === t)?.value ?? '0');
  const asUtc = Date.UTC(
    get('year'),
    get('month') - 1,
    get('day'),
    get('hour') === 24 ? 0 : get('hour'),
    get('minute'),
    get('second'),
    0,
  );
  return asUtc - utcDate.getTime();
}

function zonedDayBoundary(
  year: number,
  month1Based: number,
  day: number,
  endOfDay: boolean,
  timeZone: string,
): Date {
  const approxUtc = Date.UTC(
    year,
    month1Based - 1,
    day,
    endOfDay ? 23 : 0,
    endOfDay ? 59 : 0,
    endOfDay ? 59 : 0,
    endOfDay ? 999 : 0,
  );
  const offset = getTimeZoneOffsetMs(new Date(approxUtc), timeZone);
  return new Date(approxUtc - offset);
}

function formatYmd(year: number, month1Based: number, day: number): string {
  return `${year}-${String(month1Based).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function resolveDateRange(params: {
  preset?: AnalyticsDatePreset;
  fromDate?: string;
  toDate?: string;
  timezone?: string;
  financialYearStartMonth?: number;
  now?: Date;
}): ResolvedDateRange {
  const timezone = normalizeTimezone(params.timezone);
  const fyStartMonth =
    params.financialYearStartMonth &&
    params.financialYearStartMonth >= 1 &&
    params.financialYearStartMonth <= 12
      ? params.financialYearStartMonth
      : 4;
  const now = params.now ?? new Date();
  const zonedNow = getZonedDateParts(now, timezone);

  const todayStart = zonedDayBoundary(
    zonedNow.year,
    zonedNow.month,
    zonedNow.day,
    false,
    timezone,
  );
  const todayEnd = zonedDayBoundary(
    zonedNow.year,
    zonedNow.month,
    zonedNow.day,
    true,
    timezone,
  );

  const preset: AnalyticsDatePreset = params.preset ?? 'LAST_30_DAYS';
  let from = new Date(todayStart);
  let to = new Date(todayEnd);
  let fromIso = formatYmd(zonedNow.year, zonedNow.month, zonedNow.day);
  let toIso = fromIso;

  const shiftDays = (
    y: number,
    m: number,
    d: number,
    deltaDays: number,
  ): { year: number; month: number; day: number } => {
    const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
    return {
      year: dt.getUTCFullYear(),
      month: dt.getUTCMonth() + 1,
      day: dt.getUTCDate(),
    };
  };

  if (preset === 'CUSTOM' || (params.fromDate && params.toDate)) {
    if (!params.fromDate || !params.toDate) {
      throw new BadRequestException(
        'Both fromDate and toDate are required for CUSTOM date range.',
      );
    }
    const fStr = params.fromDate.slice(0, 10);
    const tStr = params.toDate.slice(0, 10);
    const [fy, fm, fd] = fStr.split('-').map(Number);
    const [ty, tm, td] = tStr.split('-').map(Number);
    if (!fy || !fm || !fd || !ty || !tm || !td) {
      throw new BadRequestException('Invalid date range.');
    }
    from = zonedDayBoundary(fy, fm, fd, false, timezone);
    to = zonedDayBoundary(ty, tm, td, true, timezone);
    if (
      Number.isNaN(from.getTime()) ||
      Number.isNaN(to.getTime()) ||
      from > to
    ) {
      throw new BadRequestException('Invalid date range.');
    }
    fromIso = fStr;
    toIso = tStr;
  } else if (preset === 'TODAY') {
    from = todayStart;
    to = todayEnd;
  } else if (preset === 'YESTERDAY') {
    const yest = shiftDays(zonedNow.year, zonedNow.month, zonedNow.day, -1);
    from = zonedDayBoundary(yest.year, yest.month, yest.day, false, timezone);
    to = zonedDayBoundary(yest.year, yest.month, yest.day, true, timezone);
    fromIso = formatYmd(yest.year, yest.month, yest.day);
    toIso = fromIso;
  } else if (preset === 'THIS_WEEK') {
    const daysSinceMonday = (zonedNow.weekday + 6) % 7;
    const mon = shiftDays(
      zonedNow.year,
      zonedNow.month,
      zonedNow.day,
      -daysSinceMonday,
    );
    from = zonedDayBoundary(mon.year, mon.month, mon.day, false, timezone);
    to = todayEnd;
    fromIso = formatYmd(mon.year, mon.month, mon.day);
  } else if (preset === 'LAST_WEEK') {
    const daysSinceMonday = (zonedNow.weekday + 6) % 7;
    const lastMon = shiftDays(
      zonedNow.year,
      zonedNow.month,
      zonedNow.day,
      -daysSinceMonday - 7,
    );
    const lastSun = shiftDays(
      zonedNow.year,
      zonedNow.month,
      zonedNow.day,
      -daysSinceMonday - 1,
    );
    from = zonedDayBoundary(
      lastMon.year,
      lastMon.month,
      lastMon.day,
      false,
      timezone,
    );
    to = zonedDayBoundary(
      lastSun.year,
      lastSun.month,
      lastSun.day,
      true,
      timezone,
    );
    fromIso = formatYmd(lastMon.year, lastMon.month, lastMon.day);
    toIso = formatYmd(lastSun.year, lastSun.month, lastSun.day);
  } else if (preset === 'LAST_7_DAYS') {
    const s = shiftDays(zonedNow.year, zonedNow.month, zonedNow.day, -6);
    from = zonedDayBoundary(s.year, s.month, s.day, false, timezone);
    to = todayEnd;
    fromIso = formatYmd(s.year, s.month, s.day);
  } else if (preset === 'LAST_30_DAYS') {
    const s = shiftDays(zonedNow.year, zonedNow.month, zonedNow.day, -29);
    from = zonedDayBoundary(s.year, s.month, s.day, false, timezone);
    to = todayEnd;
    fromIso = formatYmd(s.year, s.month, s.day);
  } else if (preset === 'THIS_MONTH') {
    from = zonedDayBoundary(zonedNow.year, zonedNow.month, 1, false, timezone);
    to = todayEnd;
    fromIso = formatYmd(zonedNow.year, zonedNow.month, 1);
  } else if (preset === 'LAST_MONTH' || preset === 'PREVIOUS_MONTH') {
    const prevMonthEndUtc = new Date(
      Date.UTC(zonedNow.year, zonedNow.month - 1, 0),
    );
    const pmYear = prevMonthEndUtc.getUTCFullYear();
    const pmMonth = prevMonthEndUtc.getUTCMonth() + 1;
    const pmLastDay = prevMonthEndUtc.getUTCDate();
    from = zonedDayBoundary(pmYear, pmMonth, 1, false, timezone);
    to = zonedDayBoundary(pmYear, pmMonth, pmLastDay, true, timezone);
    fromIso = formatYmd(pmYear, pmMonth, 1);
    toIso = formatYmd(pmYear, pmMonth, pmLastDay);
  } else if (preset === 'THIS_QUARTER') {
    const qStartMonth = Math.floor((zonedNow.month - 1) / 3) * 3 + 1;
    from = zonedDayBoundary(zonedNow.year, qStartMonth, 1, false, timezone);
    to = todayEnd;
    fromIso = formatYmd(zonedNow.year, qStartMonth, 1);
  } else if (preset === 'THIS_YEAR') {
    from = zonedDayBoundary(zonedNow.year, 1, 1, false, timezone);
    to = todayEnd;
    fromIso = formatYmd(zonedNow.year, 1, 1);
  } else if (preset === 'LAST_YEAR') {
    const ly = zonedNow.year - 1;
    from = zonedDayBoundary(ly, 1, 1, false, timezone);
    to = zonedDayBoundary(ly, 12, 31, true, timezone);
    fromIso = formatYmd(ly, 1, 1);
    toIso = formatYmd(ly, 12, 31);
  } else if (preset === 'FINANCIAL_YEAR' || preset === 'THIS_FY') {
    const fyStartYear =
      zonedNow.month >= fyStartMonth ? zonedNow.year : zonedNow.year - 1;
    from = zonedDayBoundary(fyStartYear, fyStartMonth, 1, false, timezone);
    to = todayEnd;
    fromIso = formatYmd(fyStartYear, fyStartMonth, 1);
  } else if (preset === 'PREVIOUS_FY') {
    const fyStartYear =
      zonedNow.month >= fyStartMonth ? zonedNow.year - 1 : zonedNow.year - 2;
    const fyEndDateUtc = new Date(
      Date.UTC(fyStartYear + 1, fyStartMonth - 1, 0),
    );
    from = zonedDayBoundary(fyStartYear, fyStartMonth, 1, false, timezone);
    to = zonedDayBoundary(
      fyEndDateUtc.getUTCFullYear(),
      fyEndDateUtc.getUTCMonth() + 1,
      fyEndDateUtc.getUTCDate(),
      true,
      timezone,
    );
    fromIso = formatYmd(fyStartYear, fyStartMonth, 1);
    toIso = formatYmd(
      fyEndDateUtc.getUTCFullYear(),
      fyEndDateUtc.getUTCMonth() + 1,
      fyEndDateUtc.getUTCDate(),
    );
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
    fromIso,
    toIso,
    timezone,
  };
}

export interface PaginatedResult<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export function applySortSearchPaginate<T extends Record<string, unknown>>(
  rows: T[],
  options: {
    search?: string;
    searchFields?: Array<keyof T>;
    sortBy?: string;
    sortOrder?: 'asc' | 'desc';
    page?: number;
    limit?: number;
    defaultSortBy?: keyof T;
    defaultSortOrder?: 'asc' | 'desc';
  },
): PaginatedResult<T> {
  let filtered = rows;
  const q = options.search?.trim().toLowerCase();
  if (q && options.searchFields && options.searchFields.length > 0) {
    filtered = rows.filter((row) =>
      options.searchFields!.some((field) => {
        const v = row[field];
        return (
          v !== null && v !== undefined && String(v).toLowerCase().includes(q)
        );
      }),
    );
  }

  const sortField = (options.sortBy || options.defaultSortBy) as
    keyof T | undefined;
  const order = options.sortOrder ?? options.defaultSortOrder ?? 'desc';
  if (sortField) {
    filtered = [...filtered].sort((a, b) => {
      const av = a[sortField];
      const bv = b[sortField];
      if (av === bv) return 0;
      if (av === null || av === undefined) return 1;
      if (bv === null || bv === undefined) return -1;
      const cmp =
        typeof av === 'number' && typeof bv === 'number'
          ? av - bv
          : String(av).localeCompare(String(bv), undefined, { numeric: true });
      return order === 'asc' ? cmp : -cmp;
    });
  }

  const page = Math.max(1, options.page ?? 1);
  const limit = Math.min(200, Math.max(1, options.limit ?? 50));
  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const start = (page - 1) * limit;

  return {
    items: filtered.slice(start, start + limit),
    total,
    page,
    limit,
    totalPages,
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
