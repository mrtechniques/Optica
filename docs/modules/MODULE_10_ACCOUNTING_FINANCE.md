# OPTICA — Module 10: Accounting & Finance

## Overview
Module 10 implements a Tally-inspired, multi-tenant, multi-branch double-entry accounting engine for Indian optical retail stores and clinics, integrated with Sales/POS, Procurement, Optical Laboratories, Banking, Fixed Assets, and GST compliance.

## Database Schema (`0011_module10_accounting_finance`)
- **Models**: `AccountingNumberSequence`, `AccountingSettings`, `FiscalYear`, `AccountingPeriod`, `AccountGroup`, `LedgerAccount`, `LedgerOpeningBalance`, `CostCentre`, `AccountingVoucher`, `AccountingVoucherLine`, `AccountingPostingReference`, `GSTTransaction`, `BankAccount`, `BankTransaction`, `BankReconciliation`, `BankReconciliationLine`, `FixedAssetCategory`, `FixedAsset`, `AssetDepreciationEntry`.
- **Database Integrity**: PostgreSQL `CHECK` constraints on `accounting_voucher_lines` enforce `debit_amount >= 0`, `credit_amount >= 0`, and `NOT (debit_amount > 0 AND credit_amount > 0)`.
- **Decimal Precision**: All monetary fields use `DECIMAL(16, 2)` and `Prisma.Decimal` arithmetic.

## Backend Architecture (`apps/api/src/modules/accounting/`)
- `ChartOfAccountsService`: Idempotent Indian standard Chart of Accounts setup (`CASH_IN_HAND`, `BANK_DEFAULT`, `SUNDRY_DEBTORS`, `SUNDRY_CREDITORS`, `SALES_REVENUE`, `PURCHASE_ACCOUNT`, `STOCK_IN_HAND`, `COGS`, `OUTPUT_CGST/SGST/IGST`, `INPUT_CGST/SGST/IGST`, `OPENING_BALANCE_EQUITY`, `DEPRECIATION_EXPENSE`, `ACCUMULATED_DEPRECIATION`, `LAB_EXPENSES`, `FIXED_ASSETS_DEFAULT`), custom groups, ledgers, opening balances, and branch cost centres.
- `FiscalYearService`: Financial year creation with monthly `AccountingPeriod`s, plus period lock, close, and reopen controls.
- `AccountingPostingService`: Central double-entry posting engine enforcing `Total Debits = Total Credits`, `lines.length >= 2`, open period validation, and idempotent `AccountingPostingReference` integration for `SalesInvoice`, `SupplierInvoice`, `SalePayment`, and `LaboratoryOrder`.
- `VoucherService`: Draft, submit, approve (with configurable self-approval and threshold rules), post, controlled mirror reversal, and unposted cancellation.
- `GstService`: Output GST, Input ITC, and Net GST Payable registers & summary.
- `BankService`: Bank accounts, statement transactions, and bank reconciliation against posted vouchers.
- `FixedAssetsService`: Asset categories, asset register, and monthly SLM/WDV depreciation posting.
- `ReportsService`: Dashboard KPIs, Trial Balance, Profit & Loss, Balance Sheet, Cash Flow, General Ledger statement, Day Book, Receivables Aging, and Payables Aging.

## Frontend Workspace (`apps/web/src/app/organization/accounting/`)
- `/organization/accounting` — Accounting dashboard & one-click Indian COA initialization
- `/organization/accounting/accounts` & `/groups` — Chart of Accounts & Account Groups
- `/organization/accounting/vouchers`, `/vouchers/new`, `/vouchers/[voucherId]` — Double-entry voucher builder & lifecycle actions
- `/organization/accounting/ledgers` — General Ledger statement with running balance
- `/organization/accounting/banking` & `/banking/reconciliation` — Bank accounts, statement lines & reconciliation
- `/organization/accounting/gst` — Output/Input GST & Net Payable summary
- `/organization/accounting/receivables` & `/payables` — Customer & Supplier aging
- `/organization/accounting/reports` (`trial-balance`, `profit-loss`, `balance-sheet`, `cash-flow`, `day-book`)
- `/organization/accounting/assets` & `/settings` — Fixed assets, depreciation & fiscal period locking

## Verification Summary
- **Unit Tests**: `apps/api/src/modules/accounting/accounting-engine.spec.ts` (28/28 API unit suites, 85/85 tests passing).
- **E2E Tests (`Optica_test`)**: `apps/api/test/accounting.e2e-spec.ts` (11/11 E2E suites, 13/13 tests passing).
- **Builds**: `api lint`, `api typecheck`, `api build`, `web lint`, `web typecheck`, and `build:web` verified.
