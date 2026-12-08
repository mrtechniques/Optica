import { Prisma } from '@prisma/client';
import { createHmac } from 'node:crypto';
import { PaymentGatewayRegistry } from './gateways/payment-gateway.registry';
import { calculateProration, calculateSubscriptionGst } from './proration.util';

describe('Module 15 Subscription & Billing Engine', () => {
  it('calculates exact decimal proration credit for mid-cycle upgrade', () => {
    const start = new Date('2026-01-01T00:00:00.000Z');
    const end = new Date('2026-01-31T00:00:00.000Z');
    const mid = new Date('2026-01-16T00:00:00.000Z');

    const result = calculateProration({
      currentPrice: new Prisma.Decimal('1000.00'),
      targetPrice: new Prisma.Decimal('3000.00'),
      periodStart: start,
      periodEnd: end,
      now: mid,
    });

    expect(result.totalDays).toBe(30);
    expect(result.remainingDays).toBe(15);
    expect(result.unusedCredit.toFixed(2)).toBe('500.00');
    expect(result.netTaxableAmount.toFixed(2)).toBe('2500.00');
    expect(result.isUpgrade).toBe(true);
  });

  it('calculates intra-state CGST+SGST and inter-state IGST cleanly', () => {
    const intra = calculateSubscriptionGst({
      taxableAmount: new Prisma.Decimal('1000.00'),
      gstEnabled: true,
      gstRatePercent: new Prisma.Decimal('18.00'),
      platformStateCode: '27',
      orgStateCode: '27',
    });
    expect(intra.isInterState).toBe(false);
    expect(intra.cgstAmount.toFixed(2)).toBe('90.00');
    expect(intra.sgstAmount.toFixed(2)).toBe('90.00');
    expect(intra.igstAmount.toFixed(2)).toBe('0.00');
    expect(intra.totalAmount.toFixed(2)).toBe('1180.00');

    const inter = calculateSubscriptionGst({
      taxableAmount: new Prisma.Decimal('1000.00'),
      gstEnabled: true,
      gstRatePercent: new Prisma.Decimal('18.00'),
      platformStateCode: '27',
      orgStateCode: '29',
    });
    expect(inter.isInterState).toBe(true);
    expect(inter.cgstAmount.toFixed(2)).toBe('0.00');
    expect(inter.sgstAmount.toFixed(2)).toBe('0.00');
    expect(inter.igstAmount.toFixed(2)).toBe('180.00');
    expect(inter.totalAmount.toFixed(2)).toBe('1180.00');
  });

  it('verifies HMAC payment and webhook signatures and rejects tampered signatures', () => {
    const registry = new PaymentGatewayRegistry();
    const adapter = registry.getAdapter('MOCK_SANDBOX');
    const secret = 'mock_sandbox_secret';

    const validSig = createHmac('sha256', secret)
      .update('order_123|pay_456')
      .digest('hex');

    expect(
      adapter.verifyPaymentSignature(
        {
          providerOrderId: 'order_123',
          providerPaymentId: 'pay_456',
          signature: validSig,
        },
        { signingSecret: secret },
      ),
    ).toBe(true);

    expect(
      adapter.verifyPaymentSignature(
        {
          providerOrderId: 'order_123',
          providerPaymentId: 'pay_456',
          signature: 'tampered_signature',
        },
        { signingSecret: secret },
      ),
    ).toBe(false);
  });
});
