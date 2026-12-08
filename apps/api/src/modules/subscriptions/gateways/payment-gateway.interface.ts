import { PaymentGatewayType } from '@prisma/client';

export interface CreateGatewayOrderInput {
  amountMinorUnits: number;
  currency: string;
  receipt: string;
  notes?: Record<string, string>;
}

export interface GatewayOrderResult {
  providerOrderId: string;
  checkoutPayload: Record<string, unknown>;
}

export interface VerifyGatewayPaymentInput {
  providerOrderId: string;
  providerPaymentId: string;
  signature: string;
}

export interface VerifyGatewayWebhookInput {
  rawBody: string;
  signature: string;
  webhookSecret: string;
}

export interface RefundGatewayPaymentInput {
  providerPaymentId: string;
  amountMinorUnits: number;
  reason: string;
}

export interface PaymentGatewayAdapter {
  readonly gateway: PaymentGatewayType;
  createOrder(
    input: CreateGatewayOrderInput,
    credentials: Record<string, string>,
  ): Promise<GatewayOrderResult>;
  verifyPaymentSignature(
    input: VerifyGatewayPaymentInput,
    credentials: Record<string, string>,
  ): boolean;
  verifyWebhookSignature(input: VerifyGatewayWebhookInput): boolean;
  createRefund(
    input: RefundGatewayPaymentInput,
    credentials: Record<string, string>,
  ): Promise<{ providerRefundId: string }>;
}
