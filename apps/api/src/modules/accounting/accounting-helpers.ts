import { Prisma } from '@prisma/client';

export const SYSTEM_LEDGER_CODES = {
  CASH_IN_HAND: 'CASH_IN_HAND',
  PETTY_CASH: 'PETTY_CASH',
  BANK_DEFAULT: 'BANK_DEFAULT',
  SUNDRY_DEBTORS: 'SUNDRY_DEBTORS',
  SUNDRY_CREDITORS: 'SUNDRY_CREDITORS',
  SALES_REVENUE: 'SALES_REVENUE',
  PURCHASE_ACCOUNT: 'PURCHASE_ACCOUNT',
  STOCK_IN_HAND: 'STOCK_IN_HAND',
  COGS: 'COGS',
  OUTPUT_CGST: 'OUTPUT_CGST',
  OUTPUT_SGST: 'OUTPUT_SGST',
  OUTPUT_IGST: 'OUTPUT_IGST',
  INPUT_CGST: 'INPUT_CGST',
  INPUT_SGST: 'INPUT_SGST',
  INPUT_IGST: 'INPUT_IGST',
  OPENING_BALANCE_EQUITY: 'OPENING_BALANCE_EQUITY',
  DEPRECIATION_EXPENSE: 'DEPRECIATION_EXPENSE',
  ACCUMULATED_DEPRECIATION: 'ACCUMULATED_DEPRECIATION',
  LAB_EXPENSES: 'LAB_EXPENSES',
  SHOP_EXPENSES: 'SHOP_EXPENSES',
  ROUND_OFF: 'ROUND_OFF',
  CASH_SHORT_EXCESS: 'CASH_SHORT_EXCESS',
  FIXED_ASSETS_DEFAULT: 'FIXED_ASSETS_DEFAULT',
} as const;

export function toDecimal(
  value: Prisma.Decimal.Value | null | undefined,
): Prisma.Decimal {
  if (value === null || value === undefined) {
    return new Prisma.Decimal(0);
  }
  return new Prisma.Decimal(value).toDecimalPlaces(
    2,
    Prisma.Decimal.ROUND_HALF_UP,
  );
}

export function toNum(
  value: Prisma.Decimal | number | string | null | undefined,
): number {
  if (value === null || value === undefined) {
    return 0;
  }
  return Number(new Prisma.Decimal(value).toFixed(2));
}

export function parseDateOnly(value: string | Date): Date {
  if (value instanceof Date) {
    return new Date(
      Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()),
    );
  }
  const iso = value.slice(0, 10);
  const [y, m, d] = iso.split('-').map((n) => Number(n));
  return new Date(Date.UTC(y, m - 1, d));
}

export async function nextAccountingSequence(
  tx: Prisma.TransactionClient,
  organizationId: string,
  sequenceKey: string,
  prefix: string,
): Promise<string> {
  const seq = await tx.accountingNumberSequence.upsert({
    where: {
      organizationId_sequenceKey: { organizationId, sequenceKey },
    },
    create: {
      organizationId,
      sequenceKey,
      prefix,
      lastValue: 1,
    },
    update: {
      lastValue: { increment: 1 },
    },
  });
  return `${seq.prefix}-${String(seq.lastValue).padStart(5, '0')}`;
}
