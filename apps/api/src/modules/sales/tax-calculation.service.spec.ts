import { TaxCalculationService } from './tax-calculation.service';

describe('TaxCalculationService', () => {
  let service: TaxCalculationService;

  beforeEach(() => {
    service = new TaxCalculationService();
  });

  it('computes Indian financial year correctly for April start', () => {
    expect(
      service.computeFinancialYear(new Date('2026-04-01T00:00:00Z'), 4),
    ).toBe('2026-27');
    expect(
      service.computeFinancialYear(new Date('2026-03-31T23:59:59Z'), 4),
    ).toBe('2025-26');
  });

  it('forces zero tax for non-GST registered organization', () => {
    const res = service.calculateDocument({
      isGstRegistered: false,
      sellerState: 'Maharashtra',
      buyerState: 'Karnataka',
      lines: [
        {
          quantity: 2,
          unitPrice: 1500,
          isPriceTaxInclusive: true,
          gstRate: 18,
          taxCategory: 'TAXABLE_GST',
        },
      ],
    });

    expect(res.isGstBill).toBe(false);
    expect(res.isInterState).toBe(false);
    expect(res.taxAmount.toFixed(2)).toBe('0.00');
    expect(res.grandTotal.toFixed(2)).toBe('3000.00');
  });

  it('splits GST into CGST and SGST for intra-state inclusive pricing', () => {
    const res = service.calculateDocument({
      isGstRegistered: true,
      sellerState: 'Maharashtra',
      buyerState: 'Maharashtra',
      lines: [
        {
          quantity: 1,
          unitPrice: 1180,
          isPriceTaxInclusive: true,
          gstRate: 18,
          taxCategory: 'TAXABLE_GST',
        },
      ],
    });

    expect(res.isGstBill).toBe(true);
    expect(res.isInterState).toBe(false);
    expect(res.taxableAmount.toFixed(2)).toBe('1000.00');
    expect(res.cgstAmount.toFixed(2)).toBe('90.00');
    expect(res.sgstAmount.toFixed(2)).toBe('90.00');
    expect(res.igstAmount.toFixed(2)).toBe('0.00');
    expect(res.grandTotal.toFixed(2)).toBe('1180.00');
  });

  it('calculates IGST for inter-state tax-exclusive pricing with bill discount', () => {
    const res = service.calculateDocument({
      isGstRegistered: true,
      sellerState: 'Maharashtra',
      buyerState: 'Karnataka',
      billDiscountType: 'PERCENTAGE',
      billDiscountValue: 10,
      lines: [
        {
          quantity: 2,
          unitPrice: 1000,
          isPriceTaxInclusive: false,
          gstRate: 12,
          taxCategory: 'TAXABLE_GST',
        },
      ],
    });

    expect(res.isGstBill).toBe(true);
    expect(res.isInterState).toBe(true);
    expect(res.subtotal.toFixed(2)).toBe('2000.00');
    expect(res.billDiscountAmount.toFixed(2)).toBe('200.00');
    expect(res.taxableAmount.toFixed(2)).toBe('1800.00');
    expect(res.igstAmount.toFixed(2)).toBe('216.00');
    expect(res.cgstAmount.toFixed(2)).toBe('0.00');
    expect(res.grandTotal.toFixed(2)).toBe('2016.00');
  });

  it('treats EXEMPT items as zero tax even for GST-registered org', () => {
    const res = service.calculateDocument({
      isGstRegistered: true,
      sellerState: 'Delhi',
      buyerState: 'Delhi',
      lines: [
        {
          quantity: 1,
          unitPrice: 500,
          isPriceTaxInclusive: true,
          gstRate: 18,
          taxCategory: 'EXEMPT',
        },
      ],
    });

    expect(res.taxAmount.toFixed(2)).toBe('0.00');
    expect(res.taxableAmount.toFixed(2)).toBe('500.00');
    expect(res.grandTotal.toFixed(2)).toBe('500.00');
  });
});
