import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { SalesDiscountType } from '@optica/validators';

export interface TaxCalculationLineInput {
  quantity: Prisma.Decimal.Value;
  unitPrice: Prisma.Decimal.Value;
  isPriceTaxInclusive: boolean;
  gstRate: Prisma.Decimal.Value;
  cessRate?: Prisma.Decimal.Value;
  taxCategory?: string | null;
  discountType?: SalesDiscountType | null;
  discountValue?: Prisma.Decimal.Value | null;
}

export interface CalculatedLineResult {
  grossLineAmount: Prisma.Decimal;
  lineDiscountAmount: Prisma.Decimal;
  billDiscountAllocated: Prisma.Decimal;
  totalDiscountAmount: Prisma.Decimal;
  netLineAmountBeforeTaxOrInclusive: Prisma.Decimal;
  taxableAmount: Prisma.Decimal;
  cgstRate: Prisma.Decimal;
  sgstRate: Prisma.Decimal;
  igstRate: Prisma.Decimal;
  cessRate: Prisma.Decimal;
  cgstAmount: Prisma.Decimal;
  sgstAmount: Prisma.Decimal;
  igstAmount: Prisma.Decimal;
  cessAmount: Prisma.Decimal;
  taxAmount: Prisma.Decimal;
  lineTotal: Prisma.Decimal;
}

export interface AdditionalChargeInput {
  label: string;
  amount: Prisma.Decimal.Value;
  taxable?: boolean;
  gstRate?: Prisma.Decimal.Value;
}

export interface CalculatedAdditionalCharge {
  label: string;
  amount: string;
  taxable: boolean;
  gstRate: string;
  cgstAmount: string;
  sgstAmount: string;
  igstAmount: string;
  taxAmount: string;
  totalAmount: string;
}

export interface CalculatedDocumentTotals {
  isGstBill: boolean;
  isInterState: boolean;
  subtotal: Prisma.Decimal;
  lineDiscountTotal: Prisma.Decimal;
  billDiscountAmount: Prisma.Decimal;
  totalDiscountAmount: Prisma.Decimal;
  taxableAmount: Prisma.Decimal;
  cgstAmount: Prisma.Decimal;
  sgstAmount: Prisma.Decimal;
  igstAmount: Prisma.Decimal;
  cessAmount: Prisma.Decimal;
  taxAmount: Prisma.Decimal;
  additionalChargeAmount: Prisma.Decimal;
  additionalChargesSnapshot: CalculatedAdditionalCharge[];
  roundOffAmount: Prisma.Decimal;
  grandTotal: Prisma.Decimal;
  lines: CalculatedLineResult[];
}

const ZERO = new Prisma.Decimal(0);
const HUNDRED = new Prisma.Decimal(100);
const TWO = new Prisma.Decimal(2);

function d(val: Prisma.Decimal.Value | null | undefined): Prisma.Decimal {
  if (val === null || val === undefined || val === '') {
    return ZERO;
  }
  return new Prisma.Decimal(val);
}

function round2(val: Prisma.Decimal): Prisma.Decimal {
  return val.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
}

@Injectable()
export class TaxCalculationService {
  computeFinancialYear(date: Date, financialYearStartMonth = 4): string {
    const startMonth = Math.min(Math.max(financialYearStartMonth || 4, 1), 12);
    const year = date.getUTCFullYear();
    const month = date.getUTCMonth() + 1;
    const fyStartYear = month >= startMonth ? year : year - 1;
    const fyEndShort = String((fyStartYear + 1) % 100).padStart(2, '0');
    return `${fyStartYear}-${fyEndShort}`;
  }

  resolveInterState(
    sellerState: string | null | undefined,
    buyerState: string | null | undefined,
  ): boolean {
    const s = sellerState?.trim().toLowerCase();
    const b = buyerState?.trim().toLowerCase();
    if (!s || !b) {
      return false;
    }
    return s !== b;
  }

  calculateDocument(params: {
    isGstRegistered: boolean;
    sellerState?: string | null;
    buyerState?: string | null;
    billDiscountType?: SalesDiscountType | null;
    billDiscountValue?: Prisma.Decimal.Value | null;
    additionalCharges?: AdditionalChargeInput[];
    applyRoundOff?: boolean;
    lines: TaxCalculationLineInput[];
  }): CalculatedDocumentTotals {
    const isGstBill = Boolean(params.isGstRegistered);
    const isInterState = isGstBill
      ? this.resolveInterState(params.sellerState, params.buyerState)
      : false;

    const linePrePass = params.lines.map((line) => {
      const qty = d(line.quantity);
      const unitPrice = d(line.unitPrice);
      const gross = round2(qty.mul(unitPrice));
      let lineDiscount = ZERO;
      if (line.discountType === 'PERCENTAGE') {
        const pct = d(line.discountValue);
        lineDiscount = round2(gross.mul(pct).div(HUNDRED));
      } else if (line.discountType === 'FIXED_AMOUNT') {
        lineDiscount = round2(d(line.discountValue));
      }
      if (lineDiscount.gt(gross)) {
        lineDiscount = gross;
      }
      const afterLineDiscount = gross.sub(lineDiscount);
      return {
        input: line,
        gross,
        lineDiscount,
        afterLineDiscount,
      };
    });

    const subtotal = linePrePass.reduce(
      (sum, item) => sum.add(item.gross),
      ZERO,
    );
    const lineDiscountTotal = linePrePass.reduce(
      (sum, item) => sum.add(item.lineDiscount),
      ZERO,
    );
    const totalAfterLineDiscounts = linePrePass.reduce(
      (sum, item) => sum.add(item.afterLineDiscount),
      ZERO,
    );

    let billDiscountAmount = ZERO;
    if (params.billDiscountType === 'PERCENTAGE') {
      billDiscountAmount = round2(
        totalAfterLineDiscounts.mul(d(params.billDiscountValue)).div(HUNDRED),
      );
    } else if (params.billDiscountType === 'FIXED_AMOUNT') {
      billDiscountAmount = round2(d(params.billDiscountValue));
    }
    if (billDiscountAmount.gt(totalAfterLineDiscounts)) {
      billDiscountAmount = totalAfterLineDiscounts;
    }

    let remainingBillDiscount = billDiscountAmount;
    const calculatedLines: CalculatedLineResult[] = linePrePass.map(
      (item, index) => {
        let allocatedBillDiscount = ZERO;
        if (billDiscountAmount.gt(ZERO) && totalAfterLineDiscounts.gt(ZERO)) {
          if (index === linePrePass.length - 1) {
            allocatedBillDiscount = remainingBillDiscount;
          } else {
            allocatedBillDiscount = round2(
              billDiscountAmount
                .mul(item.afterLineDiscount)
                .div(totalAfterLineDiscounts),
            );
            if (allocatedBillDiscount.gt(remainingBillDiscount)) {
              allocatedBillDiscount = remainingBillDiscount;
            }
            remainingBillDiscount = remainingBillDiscount.sub(
              allocatedBillDiscount,
            );
          }
        }

        const netAmount = item.afterLineDiscount.sub(allocatedBillDiscount);
        const totalDiscountAmount = item.lineDiscount.add(
          allocatedBillDiscount,
        );

        const taxCategory = item.input.taxCategory?.toUpperCase() ?? 'TAXABLE';
        const effectiveGstRate =
          !isGstBill ||
          taxCategory === 'EXEMPT' ||
          taxCategory === 'NIL_RATED' ||
          taxCategory === 'ZERO_RATED'
            ? ZERO
            : d(item.input.gstRate);
        const effectiveCessRate =
          !isGstBill || effectiveGstRate.eq(ZERO)
            ? ZERO
            : d(item.input.cessRate);

        const totalTaxRate = effectiveGstRate.add(effectiveCessRate);
        const cgstRate =
          isInterState || effectiveGstRate.eq(ZERO)
            ? ZERO
            : round2(effectiveGstRate.div(TWO));
        const sgstRate =
          isInterState || effectiveGstRate.eq(ZERO)
            ? ZERO
            : effectiveGstRate.sub(cgstRate);
        const igstRate = isInterState ? effectiveGstRate : ZERO;

        let taxableAmount = netAmount;
        let cgstAmount = ZERO;
        let sgstAmount = ZERO;
        let igstAmount = ZERO;
        let cessAmount = ZERO;
        let taxAmount = ZERO;
        let lineTotal = netAmount;

        if (isGstBill && totalTaxRate.gt(ZERO)) {
          if (item.input.isPriceTaxInclusive) {
            const divisor = Prisma.Decimal.add(1, totalTaxRate.div(HUNDRED));
            taxableAmount = round2(netAmount.div(divisor));
            taxAmount = netAmount.sub(taxableAmount);
            if (isInterState) {
              cessAmount = round2(
                taxableAmount.mul(effectiveCessRate).div(HUNDRED),
              );
              igstAmount = taxAmount.sub(cessAmount);
            } else {
              cessAmount = round2(
                taxableAmount.mul(effectiveCessRate).div(HUNDRED),
              );
              const gstOnlyTax = taxAmount.sub(cessAmount);
              cgstAmount = round2(gstOnlyTax.div(TWO));
              sgstAmount = gstOnlyTax.sub(cgstAmount);
            }
            lineTotal = netAmount;
          } else {
            taxableAmount = netAmount;
            if (isInterState) {
              igstAmount = round2(taxableAmount.mul(igstRate).div(HUNDRED));
            } else {
              cgstAmount = round2(taxableAmount.mul(cgstRate).div(HUNDRED));
              sgstAmount = round2(taxableAmount.mul(sgstRate).div(HUNDRED));
            }
            cessAmount = round2(
              taxableAmount.mul(effectiveCessRate).div(HUNDRED),
            );
            taxAmount = cgstAmount
              .add(sgstAmount)
              .add(igstAmount)
              .add(cessAmount);
            lineTotal = taxableAmount.add(taxAmount);
          }
        }

        return {
          grossLineAmount: item.gross,
          lineDiscountAmount: item.lineDiscount,
          billDiscountAllocated: allocatedBillDiscount,
          totalDiscountAmount,
          netLineAmountBeforeTaxOrInclusive: netAmount,
          taxableAmount,
          cgstRate,
          sgstRate,
          igstRate,
          cessRate: effectiveCessRate,
          cgstAmount,
          sgstAmount,
          igstAmount,
          cessAmount,
          taxAmount,
          lineTotal,
        };
      },
    );

    let taxableAmount = calculatedLines.reduce(
      (sum, l) => sum.add(l.taxableAmount),
      ZERO,
    );
    let cgstAmount = calculatedLines.reduce(
      (sum, l) => sum.add(l.cgstAmount),
      ZERO,
    );
    let sgstAmount = calculatedLines.reduce(
      (sum, l) => sum.add(l.sgstAmount),
      ZERO,
    );
    let igstAmount = calculatedLines.reduce(
      (sum, l) => sum.add(l.igstAmount),
      ZERO,
    );
    const cessAmount = calculatedLines.reduce(
      (sum, l) => sum.add(l.cessAmount),
      ZERO,
    );
    let taxAmount = calculatedLines.reduce(
      (sum, l) => sum.add(l.taxAmount),
      ZERO,
    );
    let additionalChargeAmount = ZERO;
    const additionalChargesSnapshot: CalculatedAdditionalCharge[] = [];
    let chargesTotalWithTax = ZERO;

    for (const ch of params.additionalCharges ?? []) {
      const chAmt = round2(d(ch.amount));
      if (chAmt.lt(0)) {
        throw new Error('Additional charge amount cannot be negative');
      }
      const chTaxable = Boolean(ch.taxable) && isGstBill;
      const chRate = chTaxable ? round2(d(ch.gstRate ?? 0)) : ZERO;
      let chCgst = ZERO;
      let chSgst = ZERO;
      let chIgst = ZERO;
      if (chTaxable && chRate.gt(0)) {
        if (isInterState) {
          chIgst = round2(chAmt.mul(chRate).div(HUNDRED));
        } else {
          const halfRate = chRate.div(TWO);
          chCgst = round2(chAmt.mul(halfRate).div(HUNDRED));
          chSgst = round2(chAmt.mul(halfRate).div(HUNDRED));
        }
      }
      const chTax = chCgst.add(chSgst).add(chIgst);
      const chTotal = chAmt.add(chTax);
      additionalChargeAmount = additionalChargeAmount.add(chAmt);
      if (chTaxable) {
        taxableAmount = taxableAmount.add(chAmt);
      }
      cgstAmount = cgstAmount.add(chCgst);
      sgstAmount = sgstAmount.add(chSgst);
      igstAmount = igstAmount.add(chIgst);
      taxAmount = taxAmount.add(chTax);
      chargesTotalWithTax = chargesTotalWithTax.add(chTotal);
      additionalChargesSnapshot.push({
        label: ch.label.trim(),
        amount: chAmt.toFixed(2),
        taxable: chTaxable,
        gstRate: chRate.toFixed(2),
        cgstAmount: chCgst.toFixed(2),
        sgstAmount: chSgst.toFixed(2),
        igstAmount: chIgst.toFixed(2),
        taxAmount: chTax.toFixed(2),
        totalAmount: chTotal.toFixed(2),
      });
    }

    const linesTotal = calculatedLines.reduce(
      (sum, l) => sum.add(l.lineTotal),
      ZERO,
    );
    const preRoundTotal = round2(linesTotal.add(chargesTotalWithTax));
    const grandTotal = params.applyRoundOff
      ? preRoundTotal.toDecimalPlaces(0, Prisma.Decimal.ROUND_HALF_UP)
      : preRoundTotal;
    const roundOffAmount = round2(grandTotal.sub(preRoundTotal));

    return {
      isGstBill,
      isInterState,
      subtotal,
      lineDiscountTotal,
      billDiscountAmount,
      totalDiscountAmount: lineDiscountTotal.add(billDiscountAmount),
      taxableAmount,
      cgstAmount,
      sgstAmount,
      igstAmount,
      cessAmount,
      taxAmount,
      additionalChargeAmount,
      additionalChargesSnapshot,
      roundOffAmount,
      grandTotal,
      lines: calculatedLines,
    };
  }
}
