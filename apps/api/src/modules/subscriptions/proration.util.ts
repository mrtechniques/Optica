import { Prisma } from '@prisma/client';

export interface ProrationInput {
  currentPrice: Prisma.Decimal;
  targetPrice: Prisma.Decimal;
  periodStart: Date;
  periodEnd: Date;
  now: Date;
}

export interface ProrationResult {
  remainingDays: number;
  totalDays: number;
  unusedCredit: Prisma.Decimal;
  newCharge: Prisma.Decimal;
  netTaxableAmount: Prisma.Decimal;
  isUpgrade: boolean;
}

export interface GstCalculationResult {
  taxableAmount: Prisma.Decimal;
  cgstAmount: Prisma.Decimal;
  sgstAmount: Prisma.Decimal;
  igstAmount: Prisma.Decimal;
  totalTaxAmount: Prisma.Decimal;
  totalAmount: Prisma.Decimal;
  isInterState: boolean;
}

const ZERO = new Prisma.Decimal('0.00');

export function round2(val: Prisma.Decimal): Prisma.Decimal {
  return val.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
}

export function calculateProration(input: ProrationInput): ProrationResult {
  const msPerDay = 24 * 60 * 60 * 1000;
  const totalMs = Math.max(
    msPerDay,
    input.periodEnd.getTime() - input.periodStart.getTime(),
  );
  const remainingMs = Math.max(
    0,
    input.periodEnd.getTime() - input.now.getTime(),
  );

  const totalDays = Math.max(1, Math.round(totalMs / msPerDay));
  const remainingDays = Math.min(totalDays, Math.ceil(remainingMs / msPerDay));

  const ratio = new Prisma.Decimal(remainingDays).div(
    new Prisma.Decimal(totalDays),
  );
  const unusedCredit = round2(input.currentPrice.mul(ratio));
  const newCharge = round2(input.targetPrice);
  const net = round2(newCharge.sub(unusedCredit));
  const netTaxableAmount = net.greaterThan(ZERO) ? net : ZERO;

  return {
    remainingDays,
    totalDays,
    unusedCredit,
    newCharge,
    netTaxableAmount,
    isUpgrade: input.targetPrice.greaterThanOrEqualTo(input.currentPrice),
  };
}

export function calculateSubscriptionGst(params: {
  taxableAmount: Prisma.Decimal;
  gstEnabled: boolean;
  gstRatePercent: Prisma.Decimal;
  platformStateCode: string;
  orgStateCode?: string | null;
}): GstCalculationResult {
  const taxable = round2(params.taxableAmount);
  if (!params.gstEnabled || taxable.lessThanOrEqualTo(ZERO)) {
    return {
      taxableAmount: taxable,
      cgstAmount: ZERO,
      sgstAmount: ZERO,
      igstAmount: ZERO,
      totalTaxAmount: ZERO,
      totalAmount: taxable,
      isInterState: false,
    };
  }

  const normalizedPlatform = params.platformStateCode.trim().toUpperCase();
  const normalizedOrg = params.orgStateCode?.trim().toUpperCase();
  const isInterState = Boolean(
    normalizedOrg && normalizedOrg !== normalizedPlatform,
  );

  const totalTax = round2(
    taxable.mul(params.gstRatePercent).div(new Prisma.Decimal('100')),
  );

  if (isInterState) {
    return {
      taxableAmount: taxable,
      cgstAmount: ZERO,
      sgstAmount: ZERO,
      igstAmount: totalTax,
      totalTaxAmount: totalTax,
      totalAmount: round2(taxable.add(totalTax)),
      isInterState: true,
    };
  }

  const cgst = round2(totalTax.div(new Prisma.Decimal('2')));
  const sgst = round2(totalTax.sub(cgst));
  return {
    taxableAmount: taxable,
    cgstAmount: cgst,
    sgstAmount: sgst,
    igstAmount: ZERO,
    totalTaxAmount: round2(cgst.add(sgst)),
    totalAmount: round2(taxable.add(cgst).add(sgst)),
    isInterState: false,
  };
}
