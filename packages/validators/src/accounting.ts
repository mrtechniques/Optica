export const ACCOUNT_NATURES = [
  'ASSET',
  'LIABILITY',
  'EQUITY',
  'INCOME',
  'EXPENSE',
] as const;
export type AccountNature = (typeof ACCOUNT_NATURES)[number];

export const ACCOUNT_SUBTYPES = [
  'CURRENT_ASSET',
  'FIXED_ASSET',
  'BANK',
  'CASH',
  'SUNDRY_DEBTOR',
  'STOCK_IN_HAND',
  'INPUT_TAX_CREDIT',
  'CURRENT_LIABILITY',
  'LONG_TERM_LIABILITY',
  'SUNDRY_CREDITOR',
  'DUTIES_AND_TAXES',
  'CAPITAL',
  'RETAINED_EARNINGS',
  'DIRECT_INCOME',
  'INDIRECT_INCOME',
  'SALES_ACCOUNT',
  'DIRECT_EXPENSE',
  'INDIRECT_EXPENSE',
  'PURCHASE_ACCOUNT',
  'COST_OF_GOODS_SOLD',
  'DEPRECIATION',
] as const;
export type AccountSubtype = (typeof ACCOUNT_SUBTYPES)[number];

export const VOUCHER_TYPES = [
  'PAYMENT',
  'RECEIPT',
  'CONTRA',
  'JOURNAL',
  'SALES',
  'PURCHASE',
  'CREDIT_NOTE',
  'DEBIT_NOTE',
  'OPENING_BALANCE',
  'STOCK_JOURNAL',
  'DEPRECIATION',
] as const;
export type VoucherType = (typeof VOUCHER_TYPES)[number];

export const VOUCHER_STATUSES = [
  'DRAFT',
  'PENDING_APPROVAL',
  'APPROVED',
  'POSTED',
  'REVERSED',
  'CANCELLED',
] as const;
export type VoucherStatus = (typeof VOUCHER_STATUSES)[number];

export const ACCOUNTING_PERIOD_STATUSES = [
  'OPEN',
  'CLOSED',
  'LOCKED',
] as const;
export type AccountingPeriodStatus =
  (typeof ACCOUNTING_PERIOD_STATUSES)[number];

export const DEPRECIATION_METHODS = [
  'STRAIGHT_LINE',
  'WRITTEN_DOWN_VALUE',
] as const;
export type DepreciationMethod = (typeof DEPRECIATION_METHODS)[number];

export const GST_ENTRY_DIRECTIONS = ['OUTPUT', 'INPUT'] as const;
export type GstEntryDirection = (typeof GST_ENTRY_DIRECTIONS)[number];
