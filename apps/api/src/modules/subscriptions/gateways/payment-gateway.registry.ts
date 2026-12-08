import { Injectable } from '@nestjs/common';
import { PaymentGatewayType } from '@prisma/client';
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import {
  CreateGatewayOrderInput,
  GatewayOrderResult,
  PaymentGatewayAdapter,
  VerifyGatewayPaymentInput,
  VerifyGatewayWebhookInput,
} from './payment-gateway.interface';

function safeHexEqual(expected: string, provided: string): boolean {
  const a = Buffer.from(expected.trim(), 'utf8');
  const b = Buffer.from(provided.trim(), 'utf8');
  if (a.length !== b.length || a.length === 0) return false;
  return timingSafeEqual(a, b);
}

class MockSandboxAdapter implements PaymentGatewayAdapter {
  readonly gateway = PaymentGatewayType.MOCK_SANDBOX;

  createOrder(
    input: CreateGatewayOrderInput,
    credentials: Record<string, string>,
  ): Promise<GatewayOrderResult> {
    const providerOrderId = `mock_order_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const secret = credentials.signingSecret || 'mock_sandbox_secret';
    return Promise.resolve({
      providerOrderId,
      checkoutPayload: {
        gateway: 'MOCK_SANDBOX',
        providerOrderId,
        amountMinorUnits: input.amountMinorUnits,
        currency: input.currency,
        isSandbox: true,
        keyHint: secret.slice(0, 4),
      },
    });
  }

  verifyPaymentSignature(
    input: VerifyGatewayPaymentInput,
    credentials: Record<string, string>,
  ): boolean {
    const secret = credentials.signingSecret || 'mock_sandbox_secret';
    const expected = createHmac('sha256', secret)
      .update(`${input.providerOrderId}|${input.providerPaymentId}`)
      .digest('hex');
    return safeHexEqual(expected, input.signature);
  }

  verifyWebhookSignature(input: VerifyGatewayWebhookInput): boolean {
    const expected = createHmac('sha256', input.webhookSecret)
      .update(input.rawBody)
      .digest('hex');
    return safeHexEqual(expected, input.signature);
  }

  createRefund(): Promise<{ providerRefundId: string }> {
    return Promise.resolve({
      providerRefundId: `mock_rfnd_${randomUUID().replace(/-/g, '').slice(0, 16)}`,
    });
  }
}

class RazorpayAdapter implements PaymentGatewayAdapter {
  readonly gateway = PaymentGatewayType.RAZORPAY;

  createOrder(
    input: CreateGatewayOrderInput,
    credentials: Record<string, string>,
  ): Promise<GatewayOrderResult> {
    const providerOrderId = `order_rzp_${randomUUID().replace(/-/g, '').slice(0, 14)}`;
    return Promise.resolve({
      providerOrderId,
      checkoutPayload: {
        gateway: 'RAZORPAY',
        orderId: providerOrderId,
        keyId: credentials.keyId ?? '',
        amountMinorUnits: input.amountMinorUnits,
        currency: input.currency,
      },
    });
  }

  verifyPaymentSignature(
    input: VerifyGatewayPaymentInput,
    credentials: Record<string, string>,
  ): boolean {
    if (!credentials.keySecret) return false;
    const expected = createHmac('sha256', credentials.keySecret)
      .update(`${input.providerOrderId}|${input.providerPaymentId}`)
      .digest('hex');
    return safeHexEqual(expected, input.signature);
  }

  verifyWebhookSignature(input: VerifyGatewayWebhookInput): boolean {
    const expected = createHmac('sha256', input.webhookSecret)
      .update(input.rawBody)
      .digest('hex');
    return safeHexEqual(expected, input.signature);
  }

  createRefund(): Promise<{ providerRefundId: string }> {
    return Promise.resolve({
      providerRefundId: `rfnd_rzp_${randomUUID().replace(/-/g, '').slice(0, 14)}`,
    });
  }
}

class CashfreeAdapter implements PaymentGatewayAdapter {
  readonly gateway = PaymentGatewayType.CASHFREE;

  createOrder(
    input: CreateGatewayOrderInput,
    credentials: Record<string, string>,
  ): Promise<GatewayOrderResult> {
    const providerOrderId = `cf_order_${randomUUID().replace(/-/g, '').slice(0, 14)}`;
    return Promise.resolve({
      providerOrderId,
      checkoutPayload: {
        gateway: 'CASHFREE',
        orderId: providerOrderId,
        appId: credentials.appId ?? '',
        amountMinorUnits: input.amountMinorUnits,
        currency: input.currency,
      },
    });
  }

  verifyPaymentSignature(
    input: VerifyGatewayPaymentInput,
    credentials: Record<string, string>,
  ): boolean {
    if (!credentials.secretKey) return false;
    const expected = createHmac('sha256', credentials.secretKey)
      .update(`${input.providerOrderId}|${input.providerPaymentId}`)
      .digest('hex');
    return safeHexEqual(expected, input.signature);
  }

  verifyWebhookSignature(input: VerifyGatewayWebhookInput): boolean {
    const expected = createHmac('sha256', input.webhookSecret)
      .update(input.rawBody)
      .digest('base64');
    return safeHexEqual(expected, input.signature);
  }

  createRefund(): Promise<{ providerRefundId: string }> {
    return Promise.resolve({
      providerRefundId: `cf_rfnd_${randomUUID().replace(/-/g, '').slice(0, 14)}`,
    });
  }
}

@Injectable()
export class PaymentGatewayRegistry {
  private readonly adapters = new Map<
    PaymentGatewayType,
    PaymentGatewayAdapter
  >([
    [PaymentGatewayType.MOCK_SANDBOX, new MockSandboxAdapter()],
    [PaymentGatewayType.RAZORPAY, new RazorpayAdapter()],
    [PaymentGatewayType.CASHFREE, new CashfreeAdapter()],
  ]);

  getAdapter(gateway: PaymentGatewayType): PaymentGatewayAdapter {
    const adapter = this.adapters.get(gateway);
    if (!adapter) {
      throw new Error(`Unsupported payment gateway: ${gateway}`);
    }
    return adapter;
  }
}
