import { apiRequest } from './api-client';

export interface AnalyticsFilterParams {
  preset?: string;
  fromDate?: string;
  toDate?: string;
  branchId?: string;
}

function qs(params?: AnalyticsFilterParams) {
  const sp = new URLSearchParams();
  if (params?.preset) sp.set('preset', params.preset);
  if (params?.fromDate) sp.set('fromDate', params.fromDate);
  if (params?.toDate) sp.set('toDate', params.toDate);
  if (params?.branchId) sp.set('branchId', params.branchId);
  const str = sp.toString();
  return str ? `?${str}` : '';
}

export interface ExecutiveDashboardData {
  period: { preset: string; fromDate: string; toDate: string };
  financialKpis: {
    accountingRevenue: number;
    operatingExpenses: number | null;
    netProfit: number | null;
    cashBalance: number | null;
    bankBalance: number | null;
    receivablesBalance: number;
    payablesBalance: number;
    netGstPayable: number;
  };
  salesKpis: {
    salesCount: number;
    grossSales: number;
    netSalesAfterReturns: number;
    averageOrderValue: number;
    totalReturns: number;
    previousPeriodGrossSales: number;
  };
  inventoryKpis: {
    totalUnits: number;
    totalValuation: number;
    lowStockCount: number;
    outOfStockCount: number;
    expiringCount: number;
  };
  clinicKpis: {
    totalAppointments: number;
    completedAppointments: number;
    cancelledAppointments: number;
    noShowAppointments: number;
  };
  spectacleOrderKpis: {
    totalOrders: number;
    atLaboratoryCount: number;
    readyForCollectionCount: number;
    deliveredCount: number;
    qcFailuresCount: number;
    remakesCount: number;
  };
  visualizations: {
    salesTrend: Array<{ date: string; salesCount: number; amount: number }>;
    salesByProductType: Array<{ productType: string; quantity: number; revenue: number }>;
    paymentDistribution: Array<{ paymentMethod: string; count: number; amount: number }>;
    branchComparison: Array<{
      branchId: string;
      name: string;
      salesAmount: number;
      inventoryValuation: number;
    }>;
  };
  recentActivity: {
    recentSales: Array<{ id: string; saleNumber: string; grandTotal: number; status: string }>;
    recentPayments: Array<{ id: string; paymentNumber: string; paymentMethod: string; amount: number }>;
  };
}

export const analyticsApi = {
  getPilotOperations: (branchId?: string) =>
    apiRequest<{
      date: string;
      dailySalesCount: number;
      dailySalesAmount: number;
      dailyCollectionsAmount: number;
      outstandingCustomerBalances: number;
      lowStockAlertsCount: number;
      expiringStockCount: number;
      pendingPurchaseOrdersCount: number;
      pendingSpectacleOrdersCount: number;
      labDelaysCount: number;
      todaysAppointmentsCount: number;
      pendingPaymentsCount: number;
      failedNotificationsCount: number;
    }>(`/analytics/pilot-operations${branchId ? `?branchId=${branchId}` : ''}`),

  getExecutive: (params?: AnalyticsFilterParams) =>
    apiRequest<ExecutiveDashboardData>(`/analytics/executive${qs(params)}`),

  getSales: (params?: AnalyticsFilterParams) =>
    apiRequest<{
      summary: {
        salesCount: number;
        grossSales: number;
        netSalesAfterReturns: number;
        totalTax: number;
        totalDiscount: number;
        averageOrderValue: number;
        totalReturns: number;
      };
      dailyTrend: Array<{ date: string; salesCount: number; amount: number }>;
      byProductType: Array<{ productType: string; quantity: number; revenue: number }>;
      byPaymentMethod: Array<{ paymentMethod: string; count: number; amount: number }>;
      topProducts: Array<{ productId: string; name: string; sku: string | null; quantity: number; revenue: number }>;
    }>(`/analytics/sales${qs(params)}`),

  getInventory: (params?: AnalyticsFilterParams) =>
    apiRequest<{
      summary: {
        skuLocationsCount: number;
        totalUnits: number;
        totalValuation: number;
        lowStockCount: number;
        outOfStockCount: number;
        expiringCount: number;
        expiredCount: number;
        valuationMethod: string;
      };
      ageingBuckets: {
        d0_30: number;
        d31_60: number;
        d61_90: number;
        d91_180: number;
        d181_365: number;
        d365Plus: number;
      };
      byBranch: Array<{ branchId: string; branchName: string; units: number; valuation: number }>;
      movementSummary: Array<{ movementType: string; count: number; quantityChange: number; totalCost: number }>;
      lowStockItems: Array<{ sku: string; productName: string; branchName: string; availableQuantity: number; reorderLevel: number }>;
    }>(`/analytics/inventory${qs(params)}`),

  getProcurement: (params?: AnalyticsFilterParams) =>
    apiRequest<{
      summary: {
        recognizedPurchaseInvoices: number;
        totalBilledAmount: number;
        totalInputTax: number;
        purchaseReturnsCount: number;
        purchaseReturnsAmount: number;
      };
      purchaseOrdersByStatus: Array<{ status: string; count: number; totalAmount: number }>;
      grnsByStatus: Array<{ status: string; count: number }>;
      topSuppliers: Array<{ supplierId: string; supplierName: string; invoiceCount: number; totalAmount: number }>;
    }>(`/analytics/procurement${qs(params)}`),

  getClinic: (params?: AnalyticsFilterParams) =>
    apiRequest<{
      summary: {
        totalAppointments: number;
        completedAppointments: number;
        cancelledAppointments: number;
        noShowAppointments: number;
        walkInQueueCount: number;
        encountersCount: number;
        completionRatePct: number;
        privacyNotice: string;
      };
      statusCounts: Record<string, number>;
      dailyTrend: Array<{ date: string; appointments: number }>;
      byBranch: Array<{ branchId: string; branchName: string; count: number }>;
    }>(`/analytics/clinic${qs(params)}`),

  getSpectacleOrders: (params?: AnalyticsFilterParams) =>
    apiRequest<{
      summary: {
        totalOrders: number;
        atLaboratoryCount: number;
        readyForCollectionCount: number;
        deliveredCount: number;
        qcFailuresCount: number;
        remakesCount: number;
        warrantiesCount: number;
        avgOrderCompletionDays: number;
      };
      statusCounts: Record<string, number>;
      byLaboratory: Array<{ labId: string; labName: string; ordersCount: number; rejectedItems: number; avgTurnaroundDays: number }>;
    }>(`/analytics/spectacle-orders${qs(params)}`),

  getCustomers: (params?: AnalyticsFilterParams) =>
    apiRequest<{
      summary: {
        totalCustomers: number;
        newCustomersInPeriod: number;
        activeBuyingCustomers: number;
        repeatCustomersCount: number;
        repeatPurchaseRatePct: number;
        averageCustomerSpend: number;
        familyAccountHoldersCount: number;
        outstandingReceivables: number;
      };
      consentSummary: Record<string, number>;
    }>(`/analytics/customers${qs(params)}`),

  getFinance: (params?: AnalyticsFilterParams) =>
    apiRequest<{
      sourceOfTruth: string;
      summary: {
        accountingRevenue: number;
        operatingExpenses: number | null;
        netProfit: number | null;
        netMarginPct: number | null;
        netCashFlow: number | null;
        receivablesTotal: number;
        payablesTotal: number;
        netGstPayable: number;
        balanceSheetBalanced: boolean;
      };
      gst: {
        output: { totalTax: number };
        input: { totalTax: number };
        netPayable: { totalTax: number };
      };
    }>(`/analytics/finance${qs(params)}`),

  getBranches: (params?: AnalyticsFilterParams) =>
    apiRequest<{
      consolidationNote: string;
      consolidated: { branchCount: number; totalSales: number; totalInventoryValuation: number };
      branches: Array<{
        branchId: string;
        code: string;
        name: string;
        salesCount: number;
        salesAmount: number;
        inventoryValuation: number;
        appointmentsCount: number;
        spectacleOrdersCount: number;
      }>;
    }>(`/analytics/branches${qs(params)}`),

  getStaff: (params?: AnalyticsFilterParams) =>
    apiRequest<{
      includePerformanceMetrics: boolean;
      staff: Array<{
        userId: string;
        staffName: string;
        salesTransactionsCount: number;
        appointmentsHandled: number;
        salesTotal?: number;
        averageTransactionValue?: number;
      }>;
    }>(`/analytics/staff${qs(params)}`),

  getReportSchema: () =>
    apiRequest<Record<string, string[]>>('/analytics/custom-reports/schema'),

  listSavedReports: () =>
    apiRequest<
      Array<{
        id: string;
        name: string;
        category: string;
        isShared: boolean;
        updatedAt: string;
      }>
    >('/analytics/custom-reports'),

  createSavedReport: (payload: {
    name: string;
    category: string;
    isShared: boolean;
    configuration: Record<string, unknown>;
  }) =>
    apiRequest<{ id: string; name: string }>('/analytics/custom-reports', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  executeSavedReport: (reportId: string) =>
    apiRequest<{
      rowCount: number;
      rows: Array<Record<string, unknown>>;
    }>(`/analytics/custom-reports/${reportId}/execute`, { method: 'POST' }),

  createExport: (payload: {
    category: string;
    format: 'CSV' | 'XLSX' | 'PDF';
    title: string;
    filters?: Record<string, unknown>;
  }) =>
    apiRequest<{ id: string; fileName: string; rowCount: number }>(
      '/analytics/exports',
      { method: 'POST', body: JSON.stringify(payload) },
    ),

  getExport: (exportId: string) =>
    apiRequest<{ id: string; fileName: string; mimeType: string; content: string }>(
      `/analytics/exports/${exportId}`,
    ),

  listScheduledReports: () =>
    apiRequest<
      Array<{
        id: string;
        name: string;
        category: string;
        format: string;
        frequency: string;
        deliveryChannel: string;
        isPaused: boolean;
        nextRunAt: string;
        lastRunStatus?: string | null;
      }>
    >('/analytics/scheduled-reports'),

  createScheduledReport: (payload: {
    name: string;
    category: string;
    format: string;
    frequency: string;
    deliveryChannel: string;
    recipientEmails?: string[];
  }) =>
    apiRequest('/analytics/scheduled-reports', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  toggleSchedulePause: (id: string, isPaused: boolean) =>
    apiRequest(`/analytics/scheduled-reports/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isPaused }),
    }),

  runScheduledReport: (id: string) =>
    apiRequest<{ exportJobId: string; rowCount: number }>(
      `/analytics/scheduled-reports/${id}/run`,
      { method: 'POST' },
    ),

  deleteScheduledReport: (id: string) =>
    apiRequest(`/analytics/scheduled-reports/${id}`, { method: 'DELETE' }),
};
