import { CONTEXT_HEADERS } from '@optica/shared';
import {
  ApiClientError,
  apiRequest,
  getStoredBranchId,
  getStoredOrganizationId,
} from './api-client';
import { webEnv } from './env';

export interface ProductCategoryItem {
  id: string;
  code: string;
  name: string;
  description: string | null;
  parentId: string | null;
  productType: string | null;
  displayOrder: number;
  isActive: boolean;
  parent?: { id: string; code: string; name: string } | null;
  _count?: { products: number; subcategoryProducts: number; children: number };
}

export interface ManufacturerItem {
  id: string;
  code: string;
  name: string;
  website: string | null;
  contactEmail: string | null;
  countryOfOrigin: string | null;
  description: string | null;
  isActive: boolean;
  _count?: { brands: number; products: number };
}

export interface BrandItem {
  id: string;
  code: string;
  name: string;
  manufacturerId: string | null;
  website: string | null;
  description: string | null;
  logoUrl: string | null;
  isActive: boolean;
  manufacturer?: { id: string; code: string; name: string } | null;
  _count?: { products: number };
}

export interface ProductVariantItem {
  id: string;
  productId: string;
  sku: string;
  barcode: string | null;
  variantName: string;
  attributes: Record<string, unknown>;
  purchaseCost: string;
  sellingPrice: string;
  retailPrice: string | null;
  wholesalePrice: string | null;
  mrp: string | null;
  isActive: boolean;
  effectiveSellingPrice?: string;
  effectiveMrp?: string | null;
  activeBranchStock?: {
    quantityOnHand: string;
    availableQuantity: string;
    reorderLevel: string;
  } | null;
  branchPrices?: Array<{
    id: string;
    branchId: string;
    sellingPrice: string;
    mrp: string | null;
    branch?: { id: string; code: string; name: string };
  }>;
  inventories?: Array<{
    id: string;
    branchId: string;
    quantityOnHand: string;
    availableQuantity: string;
    reservedQuantity: string;
    reorderLevel: string;
    minimumStock: string;
    maximumStock: string | null;
    averageUnitCost: string;
    totalValuation: string;
    branch?: { id: string; code: string; name: string };
  }>;
}

export interface ProductItem {
  id: string;
  organizationId: string;
  productCode: string;
  name: string;
  productType: string;
  categoryId: string | null;
  subcategoryId: string | null;
  brandId: string | null;
  manufacturerId: string | null;
  modelName: string | null;
  modelNumber: string | null;
  description: string | null;
  imageUrl: string | null;
  inventoryUnit: string;
  requiresBatchTracking: boolean;
  requiresExpiryTracking: boolean;
  hsnCode: string | null;
  gstRate: string | null;
  taxCategory: string;
  isPriceTaxInclusive: boolean;
  isDiscountEligible: boolean;
  countryOfOrigin: string | null;
  warrantyMonths: number | null;
  warrantyTerms: string | null;
  specifications: Record<string, unknown> | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  category?: { id: string; code: string; name: string } | null;
  subcategory?: { id: string; code: string; name: string } | null;
  brand?: { id: string; code: string; name: string } | null;
  manufacturer?: { id: string; code: string; name: string } | null;
  attributeValues?: Array<{
    id: string;
    attributeKey: string;
    attributeLabel: string;
    attributeValue: string;
  }>;
  variants: ProductVariantItem[];
}

export interface PaginatedResponse<T> {
  items: T[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface InventoryStockRow {
  id: string;
  branchId: string;
  variantId: string;
  quantityOnHand: string;
  reservedQuantity: string;
  availableQuantity: string;
  averageUnitCost: string;
  totalValuation: string;
  minimumStock: string;
  reorderLevel: string;
  maximumStock: string | null;
  lastMovementAt: string | null;
  stockStatus: 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK' | 'EXCESS_STOCK';
  branch: { id: string; code: string; name: string; isActive: boolean };
  variant: {
    id: string;
    sku: string;
    barcode: string | null;
    variantName: string;
    sellingPrice: string;
    purchaseCost: string;
    product: {
      id: string;
      productCode: string;
      name: string;
      productType: string;
      inventoryUnit: string;
      requiresBatchTracking: boolean;
      requiresExpiryTracking: boolean;
      brand?: { id: string; name: string } | null;
      category?: { id: string; name: string } | null;
    };
  };
}

export interface InventorySummaryResponse {
  totalSkus: number;
  totalUnits: string;
  totalValuation: string;
  lowStockCount: number;
  outOfStockCount: number;
  excessStockCount: number;
  expiringBatchesCount: number;
}

export interface InventoryMovementRow {
  id: string;
  movementType: string;
  quantityChange: string;
  quantityBefore: string;
  quantityAfter: string;
  unitCost: string;
  totalCost: string;
  referenceNumber: string | null;
  reason: string;
  notes: string | null;
  occurredAt: string;
  branch: { id: string; code: string; name: string };
  variant: {
    id: string;
    sku: string;
    variantName: string;
    product: { id: string; name: string; productCode: string };
  };
  batch?: { id: string; batchNumber: string; expiryDate: string | null } | null;
  performedBy?: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
  } | null;
}

export interface StockTransferItemRow {
  id: string;
  variantId: string;
  batchId: string | null;
  requestedQuantity: string;
  dispatchedQuantity: string;
  receivedQuantity: string;
  damagedQuantity: string;
  shortageQuantity: string;
  unitCost: string;
  notes: string | null;
  variant: {
    id: string;
    sku: string;
    variantName: string;
    product: { id: string; name: string; productCode: string };
  };
  batch?: { id: string; batchNumber: string; expiryDate: string | null } | null;
}

export interface StockTransferRow {
  id: string;
  transferNumber: string;
  sourceBranchId: string;
  destinationBranchId: string;
  status:
    | 'DRAFT'
    | 'PENDING_APPROVAL'
    | 'APPROVED'
    | 'DISPATCHED'
    | 'PARTIALLY_RECEIVED'
    | 'RECEIVED'
    | 'CANCELLED';
  notes: string | null;
  createdAt: string;
  submittedAt?: string | null;
  approvedAt?: string | null;
  dispatchedAt?: string | null;
  receivedAt?: string | null;
  cancelledAt?: string | null;
  cancellationReason?: string | null;
  sourceBranch: { id: string; code: string; name: string };
  destinationBranch: { id: string; code: string; name: string };
  items?: StockTransferItemRow[];
  _count?: { items: number };
}

export interface InventoryBatchRow {
  id: string;
  branchId: string;
  variantId: string;
  batchNumber: string;
  manufacturerBatchRef: string | null;
  manufacturingDate: string | null;
  expiryDate: string | null;
  quantityReceived: string;
  quantityAvailable: string;
  purchaseCost: string;
  status: string;
  computedStatus: string;
  isSaleable: boolean;
  branch: { id: string; code: string; name: string };
  variant: {
    id: string;
    sku: string;
    variantName: string;
    product: {
      id: string;
      name: string;
      productCode: string;
      productType: string;
    };
  };
}

function buildQs(params: Record<string, string | number | boolean | undefined>) {
  const sp = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== '') {
      sp.set(k, String(v));
    }
  });
  const s = sp.toString();
  return s ? `?${s}` : '';
}

export const catalogApi = {
  listProducts: (params: Record<string, string | number | undefined>) =>
    apiRequest<PaginatedResponse<ProductItem>>(`/products${buildQs(params)}`),

  getProduct: (productId: string) =>
    apiRequest<ProductItem>(`/products/${productId}`),

  createProduct: (payload: Record<string, unknown>) =>
    apiRequest<ProductItem>('/products', { method: 'POST', body: payload }),

  updateProduct: (productId: string, payload: Record<string, unknown>) =>
    apiRequest<ProductItem>(`/products/${productId}`, {
      method: 'PATCH',
      body: payload,
    }),

  updateProductStatus: (productId: string, isActive: boolean) =>
    apiRequest<ProductItem>(`/products/${productId}/status`, {
      method: 'PATCH',
      body: { isActive },
    }),

  addVariant: (productId: string, payload: Record<string, unknown>) =>
    apiRequest<ProductVariantItem>(`/products/${productId}/variants`, {
      method: 'POST',
      body: payload,
    }),

  setBranchPrice: (variantId: string, payload: Record<string, unknown>) =>
    apiRequest(`/products/variants/${variantId}/branch-price`, {
      method: 'PUT',
      body: payload,
    }),

  listCategories: () =>
    apiRequest<ProductCategoryItem[]>('/product-categories'),

  seedDefaultCategories: () =>
    apiRequest('/product-categories/seed-defaults', { method: 'POST', body: {} }),

  createCategory: (payload: Record<string, unknown>) =>
    apiRequest<ProductCategoryItem>('/product-categories', {
      method: 'POST',
      body: payload,
    }),

  listBrands: () => apiRequest<BrandItem[]>('/brands'),
  createBrand: (payload: Record<string, unknown>) =>
    apiRequest<BrandItem>('/brands', { method: 'POST', body: payload }),

  listManufacturers: () => apiRequest<ManufacturerItem[]>('/manufacturers'),
  createManufacturer: (payload: Record<string, unknown>) =>
    apiRequest<ManufacturerItem>('/manufacturers', {
      method: 'POST',
      body: payload,
    }),

  previewImport: (payload: { fileName?: string; csvContent: string }) =>
    apiRequest<{
      jobId: string;
      status: string;
      totalRows: number;
      validRows: number;
      duplicateRows: number;
      errorRows: number;
      importedRows?: number;
      skippedRows?: number;
      previewRows?: Array<{
        rowNumber: number;
        status: string;
        errors: string[];
        duplicateReason?: string;
        raw: Record<string, string>;
      }>;
    }>('/products/import', { method: 'POST', body: payload }),

  confirmImport: (jobId: string, payload: { skipDuplicates?: boolean }) =>
    apiRequest<{
      jobId: string;
      status: string;
      totalRows: number;
      validRows: number;
      duplicateRows: number;
      errorRows: number;
      importedRows: number;
      skippedRows: number;
    }>(`/products/import/${jobId}/confirm`, { method: 'POST', body: payload }),

  exportCsv: async (
    params: Record<string, string | number | undefined>,
  ): Promise<{ fileName: string; blob: Blob }> => {
    const headers = new Headers();
    const orgId = getStoredOrganizationId();
    const branchId = getStoredBranchId();
    if (orgId) headers.set(CONTEXT_HEADERS.ORGANIZATION_ID, orgId);
    if (branchId) headers.set(CONTEXT_HEADERS.BRANCH_ID, branchId);

    const response = await fetch(
      `${webEnv.apiUrl}/products/export${buildQs(params)}`,
      { method: 'GET', headers, credentials: 'include' },
    );
    if (!response.ok) {
      throw new ApiClientError(
        response.status,
        'EXPORT_FAILED',
        'Failed to export products CSV',
      );
    }
    const disp = response.headers.get('Content-Disposition') ?? '';
    const match = disp.match(/filename="([^"]+)"/i);
    return {
      fileName: match?.[1] ?? 'optica-products.csv',
      blob: await response.blob(),
    };
  },
};

export const inventoryApi = {
  getSummary: (branchId?: string) =>
    apiRequest<InventorySummaryResponse>(
      `/inventory/summary${buildQs({ branchId })}`,
    ),

  listStock: (params: Record<string, string | number | boolean | undefined>) =>
    apiRequest<PaginatedResponse<InventoryStockRow>>(
      `/inventory${buildQs(params)}`,
    ),

  recordOpeningStock: (payload: Record<string, unknown>) =>
    apiRequest('/inventory/opening-stock', { method: 'POST', body: payload }),

  listAdjustments: (branchId?: string) =>
    apiRequest<
      Array<{
        id: string;
        adjustmentType: string;
        previousQuantity: string;
        adjustedQuantity: string;
        difference: string;
        reason: string;
        createdAt: string;
        branch: { code: string; name: string };
        variant: {
          sku: string;
          variantName: string;
          product: { name: string };
        };
      }>
    >(`/inventory/adjustments${buildQs({ branchId })}`),

  createAdjustment: (payload: Record<string, unknown>) =>
    apiRequest('/inventory/adjustments', { method: 'POST', body: payload }),

  listMovements: (params: Record<string, string | number | undefined>) =>
    apiRequest<PaginatedResponse<InventoryMovementRow>>(
      `/inventory/movements${buildQs(params)}`,
    ),

  listLowStock: (branchId?: string) =>
    apiRequest<PaginatedResponse<InventoryStockRow>>(
      `/inventory/low-stock${buildQs({ branchId })}`,
    ),

  getValuation: (branchId?: string) =>
    apiRequest<{
      valuationMethod: string;
      organizationTotalUnits: string;
      organizationTotalValuation: string;
      branches: Array<{
        branch: { id: string; code: string; name: string };
        skuCount: number;
        totalUnits: string;
        totalValuation: string;
      }>;
      items: InventoryStockRow[];
    }>(`/inventory/valuation${buildQs({ branchId })}`),

  listBatches: (params: Record<string, string | number | undefined>) =>
    apiRequest<PaginatedResponse<InventoryBatchRow>>(
      `/inventory/batches${buildQs(params)}`,
    ),

  createBatch: (payload: Record<string, unknown>) =>
    apiRequest('/inventory/batches', { method: 'POST', body: payload }),

  listExpiring: (params: Record<string, string | number | undefined>) =>
    apiRequest<PaginatedResponse<InventoryBatchRow>>(
      `/inventory/expiring${buildQs(params)}`,
    ),

  listTransfers: (params: Record<string, string | number | undefined>) =>
    apiRequest<PaginatedResponse<StockTransferRow>>(
      `/inventory/transfers${buildQs(params)}`,
    ),

  getTransfer: (transferId: string) =>
    apiRequest<StockTransferRow>(`/inventory/transfers/${transferId}`),

  createTransfer: (payload: Record<string, unknown>) =>
    apiRequest<StockTransferRow>('/inventory/transfers', {
      method: 'POST',
      body: payload,
    }),

  submitTransfer: (transferId: string) =>
    apiRequest<StockTransferRow>(`/inventory/transfers/${transferId}/submit`, {
      method: 'POST',
      body: {},
    }),

  approveTransfer: (transferId: string) =>
    apiRequest<StockTransferRow>(`/inventory/transfers/${transferId}/approve`, {
      method: 'POST',
      body: {},
    }),

  dispatchTransfer: (transferId: string) =>
    apiRequest<StockTransferRow>(`/inventory/transfers/${transferId}/dispatch`, {
      method: 'POST',
      body: {},
    }),

  receiveTransfer: (transferId: string, payload: Record<string, unknown>) =>
    apiRequest<StockTransferRow>(`/inventory/transfers/${transferId}/receive`, {
      method: 'POST',
      body: payload,
    }),

  cancelTransfer: (transferId: string, reason: string) =>
    apiRequest<StockTransferRow>(`/inventory/transfers/${transferId}/cancel`, {
      method: 'POST',
      body: { reason },
    }),
};
