import { apiRequest } from './api-client';
import type { PaginatedResponse } from './catalog-inventory-api';

export interface PosBarcodeLookupItem {
  productId: string;
  variantId: string;
  productName: string;
  variantName: string;
  sku: string;
  barcode: string | null;
  hsnCode: string | null;
  gstRate: string;
  isPriceTaxInclusive: boolean;
  isStockTracked: boolean;
  isBatchTracked: boolean;
  sellingPrice: string;
  availableQuantity: string;
  batches: Array<{
    id: string;
    batchNumber: string;
    expiryDate: string | null;
    quantityAvailable: string;
  }>;
}

export interface SaleLineItemPayload {
  productId: string;
  variantId?: string | null;
  batchId?: string | null;
  quantity: string | number;
  unitPriceOverride?: string | number | null;
  discountType?: 'PERCENTAGE' | 'FIXED_AMOUNT' | null;
  discountValue?: string | number;
  discountReason?: string | null;
  wearerCustomerId?: string | null;
  notes?: string | null;
}

export interface SalePaymentPayload {
  paymentMethod:
    | 'CASH'
    | 'UPI'
    | 'CARD'
    | 'BANK_TRANSFER'
    | 'CHEQUE'
    | 'CREDIT'
    | 'OTHER';
  amount: string | number;
  tenderedAmount?: string | number | null;
  referenceNumber?: string | null;
  notes?: string | null;
  isGatewayConfirmed?: boolean;
}

export interface SaleSummaryItem {
  id: string;
  saleNumber: string;
  saleType: string;
  status: string;
  paymentStatus: string;
  walkInName: string | null;
  walkInPhone: string | null;
  isGstBill: boolean;
  isInterState: boolean;
  subtotal: string;
  discountAmount: string;
  taxableAmount: string;
  cgstAmount: string;
  sgstAmount: string;
  igstAmount: string;
  taxAmount: string;
  grandTotal: string;
  paidAmount: string;
  balanceDue: string;
  refundedAmount: string;
  currency: string;
  createdAt: string;
  completedAt: string | null;
  customer: {
    id: string;
    displayName: string;
    customerNumber: string;
    primaryPhone: string | null;
  } | null;
  payerCustomer: { id: string; displayName: string } | null;
  wearerCustomer: { id: string; displayName: string } | null;
  invoices: Array<{ id: string; invoiceNumber: string; invoiceType: string }>;
  _count?: { items: number };
}

export interface SalesQuotationItem {
  id: string;
  quotationNumber: string;
  status: string;
  grandTotal: string;
  taxAmount: string;
  discountAmount: string;
  validUntil: string | null;
  createdAt: string;
  customer: {
    id: string;
    displayName: string;
    customerNumber: string;
    primaryPhone: string | null;
  } | null;
  wearerCustomer: { id: string; displayName: string } | null;
  convertedSale?: { id: string; saleNumber: string; status: string } | null;
  _count?: { items: number };
}

export interface SalesInvoiceItem {
  id: string;
  invoiceNumber: string;
  financialYear: string;
  invoiceType: string;
  status: string;
  issuedAt: string;
  taxableAmount: string;
  cgstAmount: string;
  sgstAmount: string;
  igstAmount: string;
  taxAmount: string;
  grandTotal: string;
  currency: string;
  isGstInvoice: boolean;
  isInterState: boolean;
  sellerSnapshot: Record<string, unknown>;
  buyerSnapshot: Record<string, unknown>;
  lineItemsSnapshot: Array<Record<string, unknown>>;
  hsnSummarySnapshot?: Array<Record<string, unknown>>;
  sale?: {
    id: string;
    saleNumber: string;
    paymentStatus: string;
    paidAmount: string;
    balanceDue: string;
    customer: { id: string; displayName: string; customerNumber: string } | null;
    walkInName: string | null;
  } | null;
}

export interface SalesReturnSummary {
  id: string;
  returnNumber: string;
  status: string;
  reason: string;
  isExchange: boolean;
  totalReturnAmount: string;
  refundedAmount: string;
  createdAt: string;
  sale: {
    id: string;
    saleNumber: string;
    customer: { id: string; displayName: string } | null;
    walkInName: string | null;
  };
  creditNote: { id: string; invoiceNumber: string } | null;
  exchangeSale: { id: string; saleNumber: string } | null;
}

export interface SalesReportsSummary {
  totalSalesCount: number;
  grossRevenue: string | number;
  netTaxableSales: string | number;
  totalDiscountGiven: string | number;
  totalTaxCollected: string | number;
  cgstCollected: string | number;
  sgstCollected: string | number;
  igstCollected: string | number;
  totalCollected: string | number;
  creditOutstanding: string | number;
  totalRefunded: string | number;
  returnsCount: number;
  returnsTotal: string | number;
  paymentBreakdown: Array<{
    paymentMethod: string;
    count: number;
    totalAmount: string | number;
  }>;
}

export const salesApi = {
  lookupPosBarcode(code: string) {
    return apiRequest<{ items: PosBarcodeLookupItem[] }>(
      `/sales/pos/barcode?code=${encodeURIComponent(code)}`,
    );
  },

  listSales(params?: Record<string, string | number | undefined>) {
    const qs = new URLSearchParams();
    Object.entries(params ?? {}).forEach(([k, v]) => {
      if (v !== undefined && v !== '') qs.set(k, String(v));
    });
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiRequest<PaginatedResponse<SaleSummaryItem>>(`/sales${suffix}`);
  },

  getSale(id: string) {
    return apiRequest<
      SaleSummaryItem & {
        items: Array<Record<string, unknown>>;
        paymentAllocations: Array<{
          id: string;
          allocatedAmount: string;
          payment: Record<string, unknown>;
        }>;
        returns: SalesReturnSummary[];
        refunds: Array<Record<string, unknown>>;
      }
    >(`/sales/${id}`);
  },

  createDraftSale(body: Record<string, unknown>) {
    return apiRequest<SaleSummaryItem>('/sales/draft', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  checkoutSale(body: Record<string, unknown>) {
    return apiRequest<SaleSummaryItem>('/sales/checkout', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  voidSale(id: string, reason: string) {
    return apiRequest<SaleSummaryItem>(`/sales/${id}/void`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  },

  getReportsSummary(params?: { from?: string; to?: string }) {
    const qs = new URLSearchParams();
    if (params?.from) qs.set('from', params.from);
    if (params?.to) qs.set('to', params.to);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiRequest<SalesReportsSummary>(`/sales/reports/summary${suffix}`);
  },

  listQuotations(params?: Record<string, string | number | undefined>) {
    const qs = new URLSearchParams();
    Object.entries(params ?? {}).forEach(([k, v]) => {
      if (v !== undefined && v !== '') qs.set(k, String(v));
    });
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiRequest<PaginatedResponse<SalesQuotationItem>>(
      `/sales/quotations${suffix}`,
    );
  },

  getQuotation(id: string) {
    return apiRequest<
      SalesQuotationItem & {
        items: Array<Record<string, unknown>>;
      }
    >(`/sales/quotations/${id}`);
  },

  createQuotation(body: Record<string, unknown>) {
    return apiRequest<SalesQuotationItem>('/sales/quotations', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  convertQuotation(id: string) {
    return apiRequest<SaleSummaryItem>(`/sales/quotations/${id}/convert`, {
      method: 'POST',
    });
  },

  listInvoices(params?: Record<string, string | number | undefined>) {
    const qs = new URLSearchParams();
    Object.entries(params ?? {}).forEach(([k, v]) => {
      if (v !== undefined && v !== '') qs.set(k, String(v));
    });
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiRequest<PaginatedResponse<SalesInvoiceItem>>(
      `/sales/invoices${suffix}`,
    );
  },

  getInvoice(id: string) {
    return apiRequest<SalesInvoiceItem>(`/sales/invoices/${id}`);
  },

  listPayments(params?: Record<string, string | number | undefined>) {
    const qs = new URLSearchParams();
    Object.entries(params ?? {}).forEach(([k, v]) => {
      if (v !== undefined && v !== '') qs.set(k, String(v));
    });
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiRequest<PaginatedResponse<Record<string, unknown>>>(
      `/sales/payments${suffix}`,
    );
  },

  addPaymentToSale(saleId: string, body: SalePaymentPayload) {
    return apiRequest<Record<string, unknown>>(
      `/sales/payments/sales/${saleId}`,
      {
        method: 'POST',
        body: JSON.stringify(body),
      },
    );
  },

  listReturns(params?: Record<string, string | number | undefined>) {
    const qs = new URLSearchParams();
    Object.entries(params ?? {}).forEach(([k, v]) => {
      if (v !== undefined && v !== '') qs.set(k, String(v));
    });
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiRequest<PaginatedResponse<SalesReturnSummary>>(
      `/sales/returns${suffix}`,
    );
  },

  getReturn(id: string) {
    return apiRequest<
      SalesReturnSummary & {
        items: Array<Record<string, unknown>>;
        refunds: Array<Record<string, unknown>>;
      }
    >(`/sales/returns/${id}`);
  },

  createReturn(body: Record<string, unknown>) {
    return apiRequest<SalesReturnSummary>('/sales/returns', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  approveReturn(id: string) {
    return apiRequest<SalesReturnSummary>(`/sales/returns/${id}/approve`, {
      method: 'POST',
    });
  },

  issueRefund(id: string, body: Record<string, unknown>) {
    return apiRequest<Record<string, unknown>>(`/sales/returns/${id}/refund`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  reversePayment(paymentId: string, reason: string) {
    return apiRequest<Record<string, unknown>>(
      `/sales/payments/${paymentId}/reverse`,
      { method: 'POST', body: JSON.stringify({ reason }) },
    );
  },

  getCreditDashboard(branchId?: string) {
    const suffix = branchId ? `?branchId=${encodeURIComponent(branchId)}` : '';
    return apiRequest<{
      summary: {
        totalOutstandingCredit: number;
        currentReceivables: number;
        overdueReceivables: number;
        partialPaymentsCount: number;
        fullySettledCount: number;
        openCreditInvoicesCount: number;
      };
      ageingBuckets: {
        notYetDue: number;
        days1To30: number;
        days31To60: number;
        days61To90: number;
        daysOver90: number;
      };
      customerWiseBalances: Array<{
        customerId: string;
        customerName: string;
        customerNumber: string | null;
        creditLimit: number;
        creditBlocked: boolean;
        outstandingBalance: number;
        overdueBalance: number;
        openInvoicesCount: number;
      }>;
      openInvoices: Array<{
        id: string;
        saleNumber: string;
        branchName: string;
        customerId: string | null;
        customerName: string;
        grandTotal: number;
        paidAmount: number;
        balanceDue: number;
        paymentStatus: string;
        dueDate: string | null;
        createdAt: string;
      }>;
    }>(`/sales/credit/dashboard${suffix}`);
  },

  collectCustomerCredit(body: {
    customerId: string;
    paymentMethod: SalePaymentPayload['paymentMethod'];
    amount: string | number;
    tenderedAmount?: string | number | null;
    referenceNumber?: string;
    notes?: string;
    idempotencyKey?: string;
  }) {
    return apiRequest<Record<string, unknown>>('/sales/credit/collect', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },
};
