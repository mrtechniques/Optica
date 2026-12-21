import { apiRequest } from './api-client';

export interface AccountingSettings {
  organizationId: string;
  isInitialized: boolean;
  financialYearStartMonth: number;
  requireVoucherApproval: boolean;
  allowVoucherSelfApproval: boolean;
  voucherApprovalThreshold: number;
}

export interface AccountGroup {
  id: string;
  code: string;
  name: string;
  nature: string;
  parentGroupId?: string | null;
  isSystem: boolean;
  parentGroup?: { id: string; code: string; name: string } | null;
  _count?: { ledgers: number };
}

export interface LedgerAccount {
  id: string;
  groupId: string;
  code: string;
  name: string;
  nature: string;
  subtype: string;
  systemCode?: string | null;
  isSystem: boolean;
  isActive: boolean;
  description?: string | null;
  group?: { id: string; code: string; name: string; nature: string };
}

export interface FiscalYear {
  id: string;
  code: string;
  name: string;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
  isClosed: boolean;
  periods: Array<{
    id: string;
    periodCode: string;
    name: string;
    startDate: string;
    endDate: string;
    status: 'OPEN' | 'CLOSED' | 'LOCKED';
    lockReason?: string | null;
  }>;
}

export interface AccountingVoucherLine {
  id: string;
  ledgerAccountId: string;
  costCentreId?: string | null;
  debitAmount: number;
  creditAmount: number;
  narration?: string | null;
  ledgerAccount?: {
    id: string;
    code: string;
    name: string;
    nature: string;
    subtype?: string;
  };
  costCentre?: { id: string; code: string; name: string } | null;
}

export interface AccountingVoucher {
  id: string;
  voucherNumber: string;
  voucherType: string;
  status: string;
  voucherDate: string;
  referenceNumber?: string | null;
  narration?: string | null;
  totalDebit: number;
  totalCredit: number;
  sourceModule?: string | null;
  sourceRecordId?: string | null;
  reversedVoucherId?: string | null;
  reversedVoucher?: { id: string; voucherNumber: string } | null;
  reversalOf?: { id: string; voucherNumber: string } | null;
  branch?: { id: string; code: string; name: string } | null;
  period?: { id: string; periodCode: string; name: string; status: string } | null;
  lines?: AccountingVoucherLine[];
  _count?: { lines: number };
}

export interface AccountingDashboard {
  kpis: {
    postedVouchersCount: number;
    draftVouchersCount: number;
    pendingApprovalCount: number;
    cashBalance: number;
    bankBalance: number;
    receivablesBalance: number;
    payablesBalance: number;
    salesRevenue: number;
    netGstPayable: number;
    bankAccountsCount: number;
    fixedAssetsCount: number;
  };
  recentVouchers: AccountingVoucher[];
}

function qs(params?: Record<string, string | undefined | null>) {
  const sp = new URLSearchParams();
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      if (v) sp.set(k, v);
    }
  }
  const str = sp.toString();
  return str ? `?${str}` : '';
}

export const accountingApi = {
  setup: (payload?: {
    financialYearStartMonth?: number;
    requireVoucherApproval?: boolean;
    allowVoucherSelfApproval?: boolean;
    voucherApprovalThreshold?: number;
  }) =>
    apiRequest<{ settings: AccountingSettings; groupsCount: number; createdLedgers: number }>(
      '/accounting/setup',
      { method: 'POST', body: JSON.stringify(payload ?? {}) },
    ),

  getSettings: () => apiRequest<AccountingSettings>('/accounting/settings'),
  updateSettings: (payload: Partial<AccountingSettings>) =>
    apiRequest<AccountingSettings>('/accounting/settings', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  getDashboard: (branchId?: string) =>
    apiRequest<AccountingDashboard>(`/accounting/dashboard${qs({ branchId })}`),

  listGroups: () => apiRequest<AccountGroup[]>('/accounting/groups'),
  createGroup: (payload: {
    code: string;
    name: string;
    nature: string;
    parentGroupId?: string;
  }) =>
    apiRequest<AccountGroup>('/accounting/groups', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listAccounts: (params?: { nature?: string; activeOnly?: string; search?: string }) =>
    apiRequest<LedgerAccount[]>(`/accounting/accounts${qs(params)}`),
  getAccount: (id: string) => apiRequest<LedgerAccount>(`/accounting/accounts/${id}`),
  createAccount: (payload: {
    groupId: string;
    code: string;
    name: string;
    nature: string;
    subtype: string;
    description?: string;
  }) =>
    apiRequest<LedgerAccount>('/accounting/accounts', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deactivateAccount: (id: string) =>
    apiRequest<LedgerAccount>(`/accounting/accounts/${id}/deactivate`, {
      method: 'POST',
    }),

  listOpeningBalances: (fiscalYearId?: string) =>
    apiRequest<
      Array<{
        id: string;
        fiscalYearId: string;
        ledgerAccountId: string;
        debitBalance: number;
        creditBalance: number;
        fiscalYear: { id: string; code: string; name: string };
        ledgerAccount: { id: string; code: string; name: string; nature: string };
      }>
    >(`/accounting/opening-balances${qs({ fiscalYearId })}`),
  setOpeningBalance: (payload: {
    fiscalYearId: string;
    ledgerAccountId: string;
    debitBalance: number;
    creditBalance: number;
  }) =>
    apiRequest('/accounting/opening-balances', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listCostCentres: () =>
    apiRequest<
      Array<{
        id: string;
        code: string;
        name: string;
        category: string;
        isActive: boolean;
        branch?: { id: string; code: string; name: string } | null;
      }>
    >('/accounting/cost-centres'),

  listFiscalYears: () => apiRequest<FiscalYear[]>('/accounting/fiscal-years'),
  createFiscalYear: (payload: {
    code: string;
    name: string;
    startDate: string;
    endDate: string;
    isCurrent?: boolean;
  }) =>
    apiRequest<FiscalYear>('/accounting/fiscal-years', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  lockPeriod: (periodId: string, reason?: string) =>
    apiRequest(`/accounting/periods/${periodId}/lock`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),
  reopenPeriod: (periodId: string, reason?: string) =>
    apiRequest(`/accounting/periods/${periodId}/reopen`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),

  listVouchers: (params?: {
    voucherType?: string;
    status?: string;
    fromDate?: string;
    toDate?: string;
    search?: string;
  }) => apiRequest<AccountingVoucher[]>(`/accounting/vouchers${qs(params)}`),
  getVoucher: (id: string) => apiRequest<AccountingVoucher>(`/accounting/vouchers/${id}`),
  createVoucher: (payload: {
    voucherType: string;
    voucherDate: string;
    referenceNumber?: string;
    narration?: string;
    postImmediately?: boolean;
    lines: Array<{
      ledgerAccountId: string;
      debitAmount: number;
      creditAmount: number;
      narration?: string;
    }>;
  }) =>
    apiRequest<AccountingVoucher>('/accounting/vouchers', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  submitVoucher: (id: string) =>
    apiRequest<AccountingVoucher>(`/accounting/vouchers/${id}/submit`, { method: 'POST' }),
  approveVoucher: (id: string) =>
    apiRequest<AccountingVoucher>(`/accounting/vouchers/${id}/approve`, { method: 'POST' }),
  postVoucher: (id: string) =>
    apiRequest<AccountingVoucher>(`/accounting/vouchers/${id}/post`, { method: 'POST' }),
  reverseVoucher: (id: string, payload?: { reversalDate?: string; narration?: string }) =>
    apiRequest<{ original: AccountingVoucher; reversal: AccountingVoucher }>(
      `/accounting/vouchers/${id}/reverse`,
      { method: 'POST', body: JSON.stringify(payload ?? {}) },
    ),
  cancelVoucher: (id: string) =>
    apiRequest<AccountingVoucher>(`/accounting/vouchers/${id}/cancel`, { method: 'POST' }),

  getGstSummary: (params?: { fromDate?: string; toDate?: string }) =>
    apiRequest<{
      output: {
        count: number;
        taxableAmount: number;
        cgstAmount: number;
        sgstAmount: number;
        igstAmount: number;
        totalTax: number;
      };
      input: {
        count: number;
        taxableAmount: number;
        cgstAmount: number;
        sgstAmount: number;
        igstAmount: number;
        totalTax: number;
      };
      netPayable: {
        cgstAmount: number;
        sgstAmount: number;
        igstAmount: number;
        totalTax: number;
      };
    }>(`/accounting/gst/summary${qs(params)}`),
  listGstEntries: (params?: { direction?: string; fromDate?: string; toDate?: string }) =>
    apiRequest<
      Array<{
        id: string;
        direction: 'OUTPUT' | 'INPUT';
        sourceModule: string;
        documentNumber: string;
        documentDate: string;
        partyGstin?: string | null;
        taxableAmount: number;
        cgstAmount: number;
        sgstAmount: number;
        igstAmount: number;
        totalTax: number;
      }>
    >(`/accounting/gst/entries${qs(params)}`),

  listBankAccounts: () =>
    apiRequest<
      Array<{
        id: string;
        accountName: string;
        bankName: string;
        accountNumber: string;
        ifscCode?: string | null;
        isActive: boolean;
        ledgerAccount: { id: string; code: string; name: string };
        _count: { transactions: number; reconciliations: number };
      }>
    >('/accounting/bank-accounts'),
  createBankAccount: (payload: {
    accountName: string;
    bankName: string;
    accountNumber: string;
    ifscCode?: string;
    ledgerAccountId?: string;
  }) =>
    apiRequest('/accounting/bank-accounts', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  listBankTransactions: (bankAccountId: string) =>
    apiRequest<
      Array<{
        id: string;
        transactionDate: string;
        description: string;
        referenceNumber?: string | null;
        depositAmount: number;
        withdrawalAmount: number;
        isReconciled: boolean;
      }>
    >(`/accounting/bank-accounts/${bankAccountId}/transactions`),
  addBankTransaction: (
    bankAccountId: string,
    payload: {
      transactionDate: string;
      description: string;
      referenceNumber?: string;
      depositAmount?: number;
      withdrawalAmount?: number;
    },
  ) =>
    apiRequest(`/accounting/bank-accounts/${bankAccountId}/transactions`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  listReconciliations: (bankAccountId?: string) =>
    apiRequest<
      Array<{
        id: string;
        statementDate: string;
        statementBalance: number;
        bookBalance: number;
        status: string;
        bankAccount: { accountName: string; bankName: string };
        _count: { lines: number };
      }>
    >(`/accounting/bank-reconciliations${qs({ bankAccountId })}`),
  reconcileBank: (payload: {
    bankAccountId: string;
    statementDate: string;
    statementBalance: number;
    lines: Array<{ bankTransactionId: string; matchedVoucherId?: string }>;
  }) =>
    apiRequest('/accounting/bank-reconciliations', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listAssetCategories: () =>
    apiRequest<
      Array<{
        id: string;
        name: string;
        depreciationMethod: string;
        usefulLifeYears: number;
        _count: { assets: number };
      }>
    >('/accounting/fixed-assets/categories'),
  createAssetCategory: (payload: {
    name: string;
    depreciationMethod: string;
    usefulLifeYears: number;
  }) =>
    apiRequest('/accounting/fixed-assets/categories', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  listAssets: () =>
    apiRequest<
      Array<{
        id: string;
        assetCode: string;
        name: string;
        acquisitionDate: string;
        purchaseValue: number;
        residualValue: number;
        accumulatedDepreciation: number;
        netBookValue: number;
        depreciationMethod: string;
        usefulLifeYears: number;
        status: string;
        category: { name: string };
      }>
    >('/accounting/fixed-assets'),
  createAsset: (payload: {
    categoryId: string;
    assetCode: string;
    name: string;
    acquisitionDate: string;
    purchaseValue: number;
    residualValue?: number;
  }) =>
    apiRequest('/accounting/fixed-assets', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  runDepreciation: (depreciationDate: string) =>
    apiRequest<{
      voucherId: string;
      voucherNumber: string;
      assetsDepreciated: number;
      totalDepreciation: number;
    }>('/accounting/fixed-assets/depreciate', {
      method: 'POST',
      body: JSON.stringify({ depreciationDate }),
    }),

  getTrialBalance: (params?: { fromDate?: string; toDate?: string }) =>
    apiRequest<{
      rows: Array<{
        ledgerAccountId: string;
        code: string;
        name: string;
        nature: string;
        groupName: string;
        openingDebit: number;
        openingCredit: number;
        periodDebit: number;
        periodCredit: number;
        closingDebit: number;
        closingCredit: number;
      }>;
      totals: { closingDebit: number; closingCredit: number; isBalanced: boolean };
    }>(`/accounting/reports/trial-balance${qs(params)}`),

  getProfitAndLoss: (params?: { fromDate?: string; toDate?: string }) =>
    apiRequest<{
      income: Array<{ code: string; name: string; amount: number }>;
      expenses: Array<{ code: string; name: string; amount: number }>;
      totals: { totalIncome: number; totalExpense: number; netProfit: number };
    }>(`/accounting/reports/profit-loss${qs(params)}`),

  getBalanceSheet: (params?: { toDate?: string }) =>
    apiRequest<{
      assets: Array<{ code: string; name: string; amount: number }>;
      liabilities: Array<{ code: string; name: string; amount: number }>;
      equity: Array<{ code: string; name: string; amount: number }>;
      currentPeriodProfit: number;
      totals: {
        totalAssets: number;
        totalLiabilities: number;
        totalEquity: number;
        totalLiabilitiesAndEquity: number;
        isBalanced: boolean;
      };
    }>(`/accounting/reports/balance-sheet${qs(params)}`),

  getCashFlow: (params?: { fromDate?: string; toDate?: string }) =>
    apiRequest<{
      summary: { totalInflow: number; totalOutflow: number; netCashFlow: number };
      entries: Array<{
        id: string;
        voucherId: string;
        voucherNumber: string;
        voucherType: string;
        voucherDate: string;
        ledgerCode: string;
        ledgerName: string;
        inflow: number;
        outflow: number;
        narration?: string | null;
      }>;
    }>(`/accounting/reports/cash-flow${qs(params)}`),

  getLedgerStatement: (
    ledgerAccountId: string,
    params?: { fromDate?: string; toDate?: string },
  ) =>
    apiRequest<{
      ledger: LedgerAccount;
      totals: { totalDebit: number; totalCredit: number; closingBalance: number };
      entries: Array<{
        id: string;
        voucherId: string;
        voucherNumber: string;
        voucherType: string;
        voucherDate: string;
        narration?: string | null;
        debitAmount: number;
        creditAmount: number;
        runningBalance: number;
      }>;
    }>(`/accounting/reports/ledger/${ledgerAccountId}${qs(params)}`),

  getDayBook: (params?: { fromDate?: string; toDate?: string; voucherType?: string }) =>
    apiRequest<AccountingVoucher[]>(`/accounting/reports/day-book${qs(params)}`),

  getReceivablesAging: () =>
    apiRequest<{
      buckets: { d0_30: number; d31_60: number; d61_90: number; d90Plus: number; total: number };
      items: Array<{
        saleId: string;
        saleNumber: string;
        saleDate: string;
        customerName: string;
        branchName: string;
        grandTotal: number;
        paidAmount: number;
        balanceDue: number;
        ageDays: number;
      }>;
    }>('/accounting/reports/receivables-aging'),

  getPayablesAging: () =>
    apiRequest<{
      buckets: { d0_30: number; d31_60: number; d61_90: number; d90Plus: number; total: number };
      items: Array<{
        supplierInvoiceId: string;
        supplierInvoiceNumber: string;
        invoiceDate: string;
        supplierName: string;
        branchName: string;
        grandTotal: number;
        status: string;
        accountingExportStatus: string;
        ageDays: number;
      }>;
    }>('/accounting/reports/payables-aging'),

  getPettyCashFund: () =>
    apiRequest<{
      fund: {
        id: string;
        name: string;
        openingBalance: number;
        currentBalance: number;
      } | null;
      transactions: Array<{
        id: string;
        txnType: string;
        amount: number;
        balanceAfter: number;
        txnDate: string;
        payee?: string | null;
        categoryName?: string | null;
        description: string;
        voucherId?: string | null;
      }>;
      reconciliations: Array<{
        id: string;
        reconciliationDate: string;
        systemBalance: number;
        physicalCount: number;
        differenceAmount: number;
        explanation: string;
      }>;
    }>('/accounting/petty-cash/fund'),

  createPettyCashFund: (payload: { name?: string; openingBalance?: string | number }) =>
    apiRequest<{ id: string }>('/accounting/petty-cash/fund', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  replenishPettyCash: (
    fundId: string,
    payload: { amount: string | number; description: string; txnDate?: string },
  ) =>
    apiRequest<Record<string, unknown>>(`/accounting/petty-cash/funds/${fundId}/replenish`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  recordPettyCashExpense: (
    fundId: string,
    payload: {
      amount: string | number;
      description: string;
      payee?: string;
      categoryName?: string;
      txnDate?: string;
    },
  ) =>
    apiRequest<Record<string, unknown>>(`/accounting/petty-cash/funds/${fundId}/expense`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  reconcilePettyCash: (
    fundId: string,
    payload: { physicalCount: string | number; explanation: string; reconciliationDate?: string },
  ) =>
    apiRequest<Record<string, unknown>>(`/accounting/petty-cash/funds/${fundId}/reconcile`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listExpenseCategories: () =>
    apiRequest<Array<{ id: string; code: string; name: string; isSystemDefault: boolean }>>(
      '/accounting/expenses/categories',
    ),

  createExpenseCategory: (payload: { code: string; name: string }) =>
    apiRequest<{ id: string; code: string; name: string }>('/accounting/expenses/categories', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listExpenses: (params?: { status?: string; page?: number; limit?: number }) => {
    const sp = new URLSearchParams();
    if (params?.status) sp.set('status', params.status);
    if (params?.page) sp.set('page', String(params.page));
    if (params?.limit) sp.set('limit', String(params.limit));
    const q = sp.toString();
    return apiRequest<{
      items: Array<{
        id: string;
        expenseNumber: string;
        amount: number;
        expenseDate: string;
        payee: string;
        paymentMethod: string;
        description: string;
        approvalStatus: string;
        rejectionReason?: string | null;
        category: { id: string; name: string };
      }>;
      meta: { page: number; limit: number; total: number; totalPages: number };
    }>(`/accounting/expenses${q ? `?${q}` : ''}`);
  },

  createExpense: (payload: {
    categoryId: string;
    amount: string | number;
    expenseDate: string;
    payee: string;
    paymentMethod: 'CASH' | 'BANK_TRANSFER' | 'UPI' | 'CARD' | 'PETTY_CASH';
    description: string;
    referenceNumber?: string;
    notes?: string;
  }) =>
    apiRequest<Record<string, unknown>>('/accounting/expenses', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  decideExpense: (expenseId: string, payload: { approved: boolean; rejectionReason?: string }) =>
    apiRequest<Record<string, unknown>>(`/accounting/expenses/${expenseId}/decision`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  payExpense: (expenseId: string) =>
    apiRequest<Record<string, unknown>>(`/accounting/expenses/${expenseId}/pay`, {
      method: 'POST',
    }),
};
