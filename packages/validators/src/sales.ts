import { z } from 'zod';

export const SALE_TYPES = [
  'RETAIL',
  'CLINIC_BILLED',
  'QUOTATION_CONVERTED',
  'EXCHANGE',
] as const;
export type SaleType = (typeof SALE_TYPES)[number];

export const SALE_STATUSES = [
  'DRAFT',
  'CONFIRMED',
  'COMPLETED',
  'CANCELLED',
  'VOIDED',
] as const;
export type SaleStatus = (typeof SALE_STATUSES)[number];

export const SALE_PAYMENT_STATUSES = [
  'UNPAID',
  'PARTIAL',
  'PAID',
  'REFUNDED',
  'PARTIALLY_REFUNDED',
] as const;
export type SalePaymentStatus = (typeof SALE_PAYMENT_STATUSES)[number];

export const QUOTATION_STATUSES = [
  'DRAFT',
  'SENT',
  'ACCEPTED',
  'REJECTED',
  'EXPIRED',
  'CONVERTED',
] as const;
export type QuotationStatus = (typeof QUOTATION_STATUSES)[number];

export const INVOICE_TYPES = [
  'TAX_INVOICE',
  'BILL_OF_SUPPLY',
  'RETAIL_INVOICE',
  'CREDIT_NOTE',
] as const;
export type InvoiceType = (typeof INVOICE_TYPES)[number];

export const SALES_INVOICE_STATUSES = [
  'ISSUED',
  'CANCELLED',
  'VOIDED',
  'CREDIT_NOTED',
] as const;
export type SalesInvoiceStatus = (typeof SALES_INVOICE_STATUSES)[number];

export const SALE_PAYMENT_METHODS = [
  'CASH',
  'UPI',
  'CARD',
  'BANK_TRANSFER',
  'CHEQUE',
  'CREDIT',
  'OTHER',
] as const;
export type SalePaymentMethod = (typeof SALE_PAYMENT_METHODS)[number];

export const PAYMENT_RECORD_STATUSES = [
  'RECORDED',
  'CONFIRMED',
  'FAILED',
  'REVERSED',
] as const;
export type PaymentRecordStatus = (typeof PAYMENT_RECORD_STATUSES)[number];

export const SALES_RETURN_STATUSES = [
  'DRAFT',
  'APPROVED',
  'COMPLETED',
  'REJECTED',
  'CANCELLED',
] as const;
export type SalesReturnStatus = (typeof SALES_RETURN_STATUSES)[number];

export const SALES_RETURN_REASONS = [
  'CUSTOMER_CHANGED_MIND',
  'DEFECTIVE',
  'WRONG_ITEM',
  'SIZE_FIT_ISSUE',
  'EXCHANGE',
  'OTHER',
] as const;
export type SalesReturnReason = (typeof SALES_RETURN_REASONS)[number];

export const SALES_DISCOUNT_TYPES = ['PERCENTAGE', 'FIXED_AMOUNT'] as const;
export type SalesDiscountType = (typeof SALES_DISCOUNT_TYPES)[number];

const decimalStringSchema = z
  .union([z.number(), z.string()])
  .transform((val) => String(val).trim())
  .refine((val) => /^-?\d+(\.\d{1,4})?$/.test(val), 'Invalid numeric amount');

const positiveDecimalSchema = decimalStringSchema.refine(
  (val) => Number(val) > 0,
  'Must be greater than zero',
);

const nonNegativeDecimalSchema = decimalStringSchema.refine(
  (val) => Number(val) >= 0,
  'Must be zero or greater',
);

export const salesLineItemInputSchema = z.object({
  productId: z.string().uuid(),
  variantId: z.string().uuid().optional().nullable(),
  batchId: z.string().uuid().optional().nullable(),
  quantity: positiveDecimalSchema,
  unitPriceOverride: nonNegativeDecimalSchema.optional().nullable(),
  discountType: z.enum(SALES_DISCOUNT_TYPES).optional().nullable(),
  discountValue: nonNegativeDecimalSchema.optional().default('0'),
  discountReason: z.string().trim().max(255).optional().nullable(),
  wearerCustomerId: z.string().uuid().optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
});

export const salePaymentInputSchema = z.object({
  paymentMethod: z.enum(SALE_PAYMENT_METHODS),
  amount: positiveDecimalSchema,
  referenceNumber: z.string().trim().max(120).optional().nullable(),
  notes: z.string().trim().max(300).optional().nullable(),
  isGatewayConfirmed: z.boolean().optional().default(false),
});

export const createQuotationSchema = z.object({
  customerId: z.string().uuid().optional().nullable(),
  payerCustomerId: z.string().uuid().optional().nullable(),
  wearerCustomerId: z.string().uuid().optional().nullable(),
  orderingCustomerId: z.string().uuid().optional().nullable(),
  validUntil: z.string().optional().nullable(),
  discountType: z.enum(SALES_DISCOUNT_TYPES).optional().nullable(),
  discountValue: nonNegativeDecimalSchema.optional().default('0'),
  discountReason: z.string().trim().max(255).optional().nullable(),
  buyerState: z.string().trim().max(100).optional().nullable(),
  buyerGstin: z.string().trim().max(20).optional().nullable(),
  notes: z.string().trim().max(1000).optional().nullable(),
  items: z.array(salesLineItemInputSchema).min(1),
});

export const updateQuotationSchema = createQuotationSchema.partial().extend({
  items: z.array(salesLineItemInputSchema).min(1).optional(),
});

export const createDraftSaleSchema = z.object({
  saleType: z.enum(SALE_TYPES).optional().default('RETAIL'),
  customerId: z.string().uuid().optional().nullable(),
  payerCustomerId: z.string().uuid().optional().nullable(),
  wearerCustomerId: z.string().uuid().optional().nullable(),
  orderingCustomerId: z.string().uuid().optional().nullable(),
  walkInName: z.string().trim().max(200).optional().nullable(),
  walkInPhone: z.string().trim().max(30).optional().nullable(),
  buyerState: z.string().trim().max(100).optional().nullable(),
  buyerGstin: z.string().trim().max(20).optional().nullable(),
  discountType: z.enum(SALES_DISCOUNT_TYPES).optional().nullable(),
  discountValue: nonNegativeDecimalSchema.optional().default('0'),
  discountReason: z.string().trim().max(255).optional().nullable(),
  notes: z.string().trim().max(1000).optional().nullable(),
  idempotencyKey: z.string().trim().max(120).optional().nullable(),
  items: z.array(salesLineItemInputSchema).min(1),
});

export const checkoutSaleSchema = z.object({
  saleId: z.string().uuid().optional().nullable(),
  saleType: z.enum(SALE_TYPES).optional().default('RETAIL'),
  customerId: z.string().uuid().optional().nullable(),
  payerCustomerId: z.string().uuid().optional().nullable(),
  wearerCustomerId: z.string().uuid().optional().nullable(),
  orderingCustomerId: z.string().uuid().optional().nullable(),
  walkInName: z.string().trim().max(200).optional().nullable(),
  walkInPhone: z.string().trim().max(30).optional().nullable(),
  buyerState: z.string().trim().max(100).optional().nullable(),
  buyerGstin: z.string().trim().max(20).optional().nullable(),
  discountType: z.enum(SALES_DISCOUNT_TYPES).optional().nullable(),
  discountValue: nonNegativeDecimalSchema.optional().default('0'),
  discountReason: z.string().trim().max(255).optional().nullable(),
  notes: z.string().trim().max(1000).optional().nullable(),
  idempotencyKey: z.string().trim().max(120).optional().nullable(),
  allowCreditSale: z.boolean().optional().default(false),
  dueDate: z.string().optional().nullable(),
  items: z.array(salesLineItemInputSchema).min(1),
  payments: z.array(salePaymentInputSchema).optional().default([]),
});

export const addSalePaymentSchema = z.object({
  paymentMethod: z.enum(SALE_PAYMENT_METHODS),
  amount: positiveDecimalSchema,
  referenceNumber: z.string().trim().max(120).optional().nullable(),
  notes: z.string().trim().max(300).optional().nullable(),
  isGatewayConfirmed: z.boolean().optional().default(false),
  idempotencyKey: z.string().trim().max(120).optional().nullable(),
});

export const createSalesReturnSchema = z.object({
  saleId: z.string().uuid(),
  reason: z.enum(SALES_RETURN_REASONS),
  reasonDetails: z.string().trim().max(500).optional().nullable(),
  isExchange: z.boolean().optional().default(false),
  items: z
    .array(
      z.object({
        saleItemId: z.string().uuid(),
        quantity: positiveDecimalSchema,
        isRestockable: z.boolean().default(true),
        conditionNote: z.string().trim().max(255).optional().nullable(),
      }),
    )
    .min(1),
});

export const issueRefundSchema = z.object({
  paymentMethod: z.enum(SALE_PAYMENT_METHODS),
  amount: positiveDecimalSchema,
  referenceNumber: z.string().trim().max(120).optional().nullable(),
  notes: z.string().trim().max(300).optional().nullable(),
});
