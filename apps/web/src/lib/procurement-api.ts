import { apiRequest } from './api-client';
import type { PaginatedResponse } from './catalog-inventory-api';

export interface SupplierItem {
  id: string;
  organizationId: string;
  supplierCode: string;
  supplierName: string;
  legalName: string | null;
  displayName: string | null;
  supplierType: string;
  primaryContactName: string | null;
  email: string | null;
  phone: string | null;
  alternatePhone: string | null;
  website: string | null;
  gstin: string | null;
  pan: string | null;
  businessRegistrationNumber: string | null;
  billingAddress: string | null;
  shippingAddress: string | null;
  city: string | null;
  state: string | null;
  stateCode: string | null;
  pincode: string | null;
  country: string;
  paymentTermsDays: number;
  creditLimit: string | null;
  openingBalance: string;
  notes: string | null;
  status: 'ACTIVE' | 'INACTIVE' | 'BLOCKED';
  blockedReason: string | null;
  createdAt: string;
  outstandingSummary?: {
    recordedInvoiceTotal: string;
    recordedInvoiceCount: number;
  };
  _count?: {
    contacts: number;
    addresses: number;
    productMappings: number;
    purchaseOrders: number;
    goodsReceivedNotes: number;
    supplierInvoices: number;
  };
}

export interface SupplierContactItem {
  id: string;
  name: string;
  designation: string | null;
  email: string | null;
  phone: string | null;
  alternatePhone: string | null;
  isPrimary: boolean;
  notes: string | null;
}

export interface SupplierAddressItem {
  id: string;
  addressType: string;
  addressLine1: string;
  addressLine2: string | null;
  city: string;
  district: string | null;
  state: string;
  stateCode: string | null;
  pincode: string;
  country: string;
  isDefault: boolean;
}

export interface SupplierProductMappingItem {
  id: string;
  supplierId: string;
  productId: string;
  productVariantId: string | null;
  supplierProductCode: string;
  supplierProductName: string | null;
  supplierBarcode: string | null;
  purchaseUnit: string;
  unitConversionFactor: string;
  minimumOrderQuantity: string;
  standardPurchasePrice: string | null;
  lastPurchasePrice: string | null;
  leadTimeDays: number | null;
  isPreferred: boolean;
  isActive: boolean;
  product: {
    id: string;
    productCode: string;
    name: string;
    productType: string;
    inventoryUnit: string;
    hsnCode: string | null;
  };
  productVariant: {
    id: string;
    sku: string;
    variantName: string;
    purchaseCost: string;
    sellingPrice: string;
  } | null;
}

export interface SupplierDocumentItem {
  id: string;
  title: string;
  documentType: string;
  documentReference: string;
  externalUrl: string | null;
  notes: string | null;
  createdAt: string;
}

export interface PurchaseOrderItemRow {
  id: string;
  productId: string;
  productVariantId: string;
  supplierProductMappingId: string | null;
  description: string | null;
  hsnCode: string | null;
  orderedQuantity: string;
  receivedQuantity: string;
  cancelledQuantity: string;
  unit: string;
  unitConversionFactor: string;
  unitPrice: string;
  discountPercentage: string;
  discountAmount: string;
  taxableAmount: string;
  taxRate: string;
  taxAmount: string;
  cgstAmount: string;
  sgstAmount: string;
  igstAmount: string;
  lineTotal: string;
  notes: string | null;
  product?: {
    id: string;
    productCode: string;
    name: string;
    inventoryUnit: string;
    requiresBatchTracking: boolean;
    requiresExpiryTracking: boolean;
  };
  productVariant?: {
    id: string;
    sku: string;
    variantName: string;
  };
}

export interface PurchaseOrderRow {
  id: string;
  branchId: string;
  supplierId: string;
  purchaseOrderNumber: string;
  orderDate: string;
  expectedDeliveryDate: string | null;
  status: string;
  currency: string;
  subtotal: string;
  discountAmount: string;
  taxableAmount: string;
  taxAmount: string;
  cgstAmount: string;
  sgstAmount: string;
  igstAmount: string;
  shippingCharges: string;
  otherCharges: string;
  grandTotal: string;
  notes: string | null;
  internalNotes: string | null;
  paymentTerms: string | null;
  rejectionReason: string | null;
  revisionNumber: number;
  createdAt: string;
  branch: { id: string; code: string; name: string };
  supplier: { id: string; supplierCode: string; supplierName: string };
  items?: PurchaseOrderItemRow[];
  approvalHistory?: Array<{
    id: string;
    action: string;
    previousStatus: string;
    newStatus: string;
    remarks: string | null;
    createdAt: string;
    performedBy?: { firstName: string; lastName: string; email: string } | null;
  }>;
  goodsReceivedNotes?: Array<{
    id: string;
    grnNumber: string;
    status: string;
    receivedDate: string;
  }>;
  supplierInvoices?: Array<{
    id: string;
    supplierInvoiceNumber: string;
    status: string;
    grandTotal: string;
  }>;
  _count?: { items: number; goodsReceivedNotes: number };
}

export interface GrnItemRow {
  id: string;
  purchaseOrderItemId: string;
  productId: string;
  productVariantId: string;
  orderedQuantity: string;
  previouslyReceivedQuantity: string;
  receivedQuantity: string;
  acceptedQuantity: string;
  rejectedQuantity: string;
  damagedQuantity: string;
  unit: string;
  unitConversionFactor: string;
  batchNumber: string | null;
  manufactureDate: string | null;
  expiryDate: string | null;
  purchaseUnitCost: string;
  rejectionReason: string | null;
  product?: {
    id: string;
    productCode: string;
    name: string;
    requiresBatchTracking: boolean;
    requiresExpiryTracking: boolean;
  };
  productVariant?: { id: string; sku: string; variantName: string };
}

export interface GrnRow {
  id: string;
  branchId: string;
  supplierId: string;
  purchaseOrderId: string;
  grnNumber: string;
  receivedDate: string;
  supplierDeliveryNoteNumber: string | null;
  supplierInvoiceReference: string | null;
  status: string;
  remarks: string | null;
  rejectionReason: string | null;
  createdAt: string;
  branch: { id: string; code: string; name: string };
  supplier: { id: string; supplierCode: string; supplierName: string };
  purchaseOrder: { id: string; purchaseOrderNumber: string; status: string };
  items?: GrnItemRow[];
  _count?: { items: number };
}

export interface PurchaseReturnRow {
  id: string;
  branchId: string;
  supplierId: string;
  purchaseOrderId: string | null;
  grnId: string | null;
  returnNumber: string;
  returnDate: string;
  reason: string;
  status: string;
  totalAmount: string;
  notes: string | null;
  rejectionReason: string | null;
  branch: { id: string; code: string; name: string };
  supplier: { id: string; supplierCode: string; supplierName: string };
  purchaseOrder?: { id: string; purchaseOrderNumber: string } | null;
  grn?: { id: string; grnNumber: string } | null;
  items?: Array<{
    id: string;
    quantity: string;
    unit: string;
    unitCost: string;
    reason: string;
    condition: string;
    product: { id: string; name: string; productCode: string };
    productVariant: { id: string; sku: string; variantName: string };
    inventoryBatch?: { id: string; batchNumber: string } | null;
  }>;
  _count?: { items: number };
}

export interface SupplierInvoiceRow {
  id: string;
  branchId: string;
  supplierId: string;
  purchaseOrderId: string | null;
  grnId: string | null;
  supplierInvoiceNumber: string;
  invoiceDate: string;
  dueDate: string | null;
  taxableAmount: string;
  taxAmount: string;
  cgstAmount: string;
  sgstAmount: string;
  igstAmount: string;
  discountAmount: string;
  grandTotal: string;
  currency: string;
  status: 'RECORDED' | 'VERIFIED' | 'DISPUTED' | 'CANCELLED';
  accountingExportStatus: string;
  documentReference: string | null;
  disputeReason: string | null;
  notes: string | null;
  branch: { id: string; code: string; name: string };
  supplier: {
    id: string;
    supplierCode: string;
    supplierName: string;
    gstin: string | null;
  };
  purchaseOrder?: { id: string; purchaseOrderNumber: string } | null;
  grn?: { id: string; grnNumber: string } | null;
}

export interface SupplierDetailResponse extends SupplierItem {
  contacts: SupplierContactItem[];
  addresses: SupplierAddressItem[];
  productMappings: SupplierProductMappingItem[];
  documents: SupplierDocumentItem[];
  purchaseOrders: PurchaseOrderRow[];
  goodsReceivedNotes: GrnRow[];
  supplierInvoices: SupplierInvoiceRow[];
}

function qs(params: Record<string, string | number | undefined>) {
  const sp = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== '') sp.set(k, String(v));
  });
  const s = sp.toString();
  return s ? `?${s}` : '';
}

export const suppliersApi = {
  list: (params: Record<string, string | number | undefined>) =>
    apiRequest<PaginatedResponse<SupplierItem>>(`/suppliers${qs(params)}`),
  getSummary: () =>
    apiRequest<{
      totalSuppliers: number;
      activeSuppliers: number;
      inactiveSuppliers: number;
      blockedSuppliers: number;
      openPurchaseOrders: number;
    }>('/suppliers/summary'),
  get: (id: string) => apiRequest<SupplierDetailResponse>(`/suppliers/${id}`),
  create: (payload: Record<string, unknown>) =>
    apiRequest<SupplierItem>('/suppliers', { method: 'POST', body: payload }),
  update: (id: string, payload: Record<string, unknown>) =>
    apiRequest<SupplierItem>(`/suppliers/${id}`, {
      method: 'PATCH',
      body: payload,
    }),
  updateStatus: (id: string, status: string, reason?: string) =>
    apiRequest<SupplierItem>(`/suppliers/${id}/status`, {
      method: 'PATCH',
      body: { status, ...(reason ? { reason } : {}) },
    }),
  addContact: (id: string, payload: Record<string, unknown>) =>
    apiRequest<SupplierContactItem>(`/suppliers/${id}/contacts`, {
      method: 'POST',
      body: payload,
    }),
  deleteContact: (id: string, contactId: string) =>
    apiRequest(`/suppliers/${id}/contacts/${contactId}`, { method: 'DELETE' }),
  addAddress: (id: string, payload: Record<string, unknown>) =>
    apiRequest<SupplierAddressItem>(`/suppliers/${id}/addresses`, {
      method: 'POST',
      body: payload,
    }),
  deleteAddress: (id: string, addressId: string) =>
    apiRequest(`/suppliers/${id}/addresses/${addressId}`, { method: 'DELETE' }),
  mapProduct: (id: string, payload: Record<string, unknown>) =>
    apiRequest<SupplierProductMappingItem>(`/suppliers/${id}/products`, {
      method: 'POST',
      body: payload,
    }),
  addDocument: (id: string, payload: Record<string, unknown>) =>
    apiRequest<SupplierDocumentItem>(`/suppliers/${id}/documents`, {
      method: 'POST',
      body: payload,
    }),
  getHistory: (id: string) =>
    apiRequest<{
      purchaseOrders: PurchaseOrderRow[];
      goodsReceivedNotes: GrnRow[];
      purchaseReturns: PurchaseReturnRow[];
      supplierInvoices: SupplierInvoiceRow[];
    }>(`/suppliers/${id}/purchase-history`),
};

export const procurementApi = {
  getDashboard: (branchId?: string) =>
    apiRequest<{
      activeSuppliersCount: number;
      pendingApprovalPos: number;
      approvedPosAwaitingDelivery: number;
      partiallyReceivedPos: number;
      pendingSupplierInvoicesCount: number;
      recentGrns: GrnRow[];
      recentOrders: PurchaseOrderRow[];
    }>(`/procurement/dashboard${qs({ branchId })}`),

  listPurchaseOrders: (params: Record<string, string | number | undefined>) =>
    apiRequest<PaginatedResponse<PurchaseOrderRow>>(
      `/procurement/purchase-orders${qs(params)}`,
    ),
  getPurchaseOrder: (id: string) =>
    apiRequest<PurchaseOrderRow>(`/procurement/purchase-orders/${id}`),
  createPurchaseOrder: (payload: Record<string, unknown>) =>
    apiRequest<PurchaseOrderRow>('/procurement/purchase-orders', {
      method: 'POST',
      body: payload,
    }),
  updatePurchaseOrder: (id: string, payload: Record<string, unknown>) =>
    apiRequest<PurchaseOrderRow>(`/procurement/purchase-orders/${id}`, {
      method: 'PATCH',
      body: payload,
    }),
  submitPurchaseOrder: (id: string, remarks?: string) =>
    apiRequest<PurchaseOrderRow>(`/procurement/purchase-orders/${id}/submit`, {
      method: 'POST',
      body: { remarks },
    }),
  approvePurchaseOrder: (id: string, remarks?: string) =>
    apiRequest<PurchaseOrderRow>(`/procurement/purchase-orders/${id}/approve`, {
      method: 'POST',
      body: { remarks },
    }),
  rejectPurchaseOrder: (id: string, reason: string) =>
    apiRequest<PurchaseOrderRow>(`/procurement/purchase-orders/${id}/reject`, {
      method: 'POST',
      body: { reason },
    }),
  reopenPurchaseOrder: (id: string, remarks?: string) =>
    apiRequest<PurchaseOrderRow>(`/procurement/purchase-orders/${id}/reopen`, {
      method: 'POST',
      body: { remarks },
    }),
  cancelPurchaseOrder: (id: string, reason: string) =>
    apiRequest<PurchaseOrderRow>(`/procurement/purchase-orders/${id}/cancel`, {
      method: 'POST',
      body: { reason },
    }),
  closePurchaseOrder: (id: string, remarks?: string) =>
    apiRequest<PurchaseOrderRow>(`/procurement/purchase-orders/${id}/close`, {
      method: 'POST',
      body: { remarks },
    }),

  listGrns: (params: Record<string, string | number | undefined>) =>
    apiRequest<PaginatedResponse<GrnRow>>(`/procurement/grn${qs(params)}`),
  getGrn: (id: string) => apiRequest<GrnRow>(`/procurement/grn/${id}`),
  createGrn: (payload: Record<string, unknown>) =>
    apiRequest<GrnRow>('/procurement/grn', { method: 'POST', body: payload }),
  submitGrn: (id: string) =>
    apiRequest<GrnRow>(`/procurement/grn/${id}/submit`, {
      method: 'POST',
      body: {},
    }),
  acceptGrn: (id: string, payload: Record<string, unknown>) =>
    apiRequest<GrnRow>(`/procurement/grn/${id}/accept`, {
      method: 'POST',
      body: payload,
    }),
  rejectGrn: (id: string, reason: string) =>
    apiRequest<GrnRow>(`/procurement/grn/${id}/reject`, {
      method: 'POST',
      body: { reason },
    }),

  listReturns: (params: Record<string, string | number | undefined>) =>
    apiRequest<PaginatedResponse<PurchaseReturnRow>>(
      `/procurement/returns${qs(params)}`,
    ),
  getReturn: (id: string) =>
    apiRequest<PurchaseReturnRow>(`/procurement/returns/${id}`),
  createReturn: (payload: Record<string, unknown>) =>
    apiRequest<PurchaseReturnRow>('/procurement/returns', {
      method: 'POST',
      body: payload,
    }),
  submitReturn: (id: string) =>
    apiRequest<PurchaseReturnRow>(`/procurement/returns/${id}/submit`, {
      method: 'POST',
      body: {},
    }),
  approveReturn: (id: string) =>
    apiRequest<PurchaseReturnRow>(`/procurement/returns/${id}/approve`, {
      method: 'POST',
      body: {},
    }),
  rejectReturn: (id: string, reason: string) =>
    apiRequest<PurchaseReturnRow>(`/procurement/returns/${id}/reject`, {
      method: 'POST',
      body: { reason },
    }),
  dispatchReturn: (id: string) =>
    apiRequest<PurchaseReturnRow>(`/procurement/returns/${id}/dispatch`, {
      method: 'POST',
      body: {},
    }),
  confirmReturn: (id: string) =>
    apiRequest<PurchaseReturnRow>(`/procurement/returns/${id}/confirm`, {
      method: 'POST',
      body: {},
    }),

  listInvoices: (params: Record<string, string | number | undefined>) =>
    apiRequest<PaginatedResponse<SupplierInvoiceRow>>(
      `/procurement/invoices${qs(params)}`,
    ),
  createInvoice: (payload: Record<string, unknown>) =>
    apiRequest<SupplierInvoiceRow>('/procurement/invoices', {
      method: 'POST',
      body: payload,
    }),
  verifyInvoice: (id: string) =>
    apiRequest<SupplierInvoiceRow>(`/procurement/invoices/${id}/verify`, {
      method: 'POST',
      body: {},
    }),
  disputeInvoice: (id: string, reason: string) =>
    apiRequest<SupplierInvoiceRow>(`/procurement/invoices/${id}/dispute`, {
      method: 'POST',
      body: { reason },
    }),
};
