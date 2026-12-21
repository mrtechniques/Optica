# OPTICA Module 07 + Module 10 — Billing, Credit Management, Petty Cash & Shop Expense Enhancement Audit

**Date:** 2026-12-21  
**Scope:** Module 07 (`apps/api/src/modules/sales/`), Module 10 (`apps/api/src/modules/accounting/`), Frontend (`apps/web/src/app/organization/pos/`, `sales/`, `accounting/`), Shared (`packages/shared/`, `packages/validators/`), Prisma Schema (`apps/api/prisma/schema.prisma`)

---

## 1. Existing Database Models and Relationships

### Module 07 — Sales & Billing
- **`Sale`** (`sales`): Stores `organizationId`, `branchId`, `saleNumber`, `saleType`, `status` (`DRAFT`, `CONFIRMED`, `COMPLETED`, `CANCELLED`, `VOIDED`), `paymentStatus` (`UNPAID`, `PARTIAL`, `PAID`), `customerId`, `payerCustomerId`, `wearerCustomerId`, `orderingCustomerId`, `walkInName`, `walkInPhone`, `buyerState`, `buyerGstin`, `isGstBill`, `isInterState`, `allowCreditSale`, `dueDate`, `discountType`, `discountValue`, `discountAmount`, `discountReason`, `discountApprovedById`, `subtotal`, `taxableAmount`, `cgstAmount`, `sgstAmount`, `igstAmount`, `cessAmount`, `taxAmount`, `roundOffAmount`, `grandTotal`, `paidAmount`, `balanceDue`, `refundedAmount`, `accountingExportStatus`, `accountingReferenceId`.
- **`SaleItem`** (`sale_items`): Line-level snapshot (`productNameSnapshot`, `skuSnapshot`, `hsnCodeSnapshot`, `isPriceTaxInclusive`, `quantity`, `returnedQuantity`, `unitPrice`, `originalUnitPrice`, `isPriceOverridden`, `discountType`, `discountValue`, `discountAmount`, `gstRate`, `cgstAmount`, `sgstAmount`, `igstAmount`, `cessAmount`, `taxAmount`, `lineTotal`).
- **`SalesInvoice`** (`sales_invoices`): Immutable invoice/credit-note snapshot (`invoiceNumber`, `financialYear`, `invoiceType`, `status`, `sellerSnapshot`, `buyerSnapshot`, `lineItemsSnapshot`, `hsnSummarySnapshot`, tax totals, `roundOffAmount`, `grandTotal`, `accountingExportStatus`, `accountingReferenceId`).
- **`SalePayment`** (`sale_payments`): Payment record (`paymentNumber`, `customerId`, `paymentMethod` (`CASH`, `UPI`, `CARD`, `BANK_TRANSFER`, `CHEQUE`, `CREDIT`, `OTHER`), `status` (`RECORDED`, `CONFIRMED`, `FAILED`, `REVERSED`), `amount`, `referenceNumber`, `isGatewayConfirmed`, `idempotencyKey`, `paidAt`, `recordedById`).
- **`PaymentAllocation`** (`payment_allocations`): Join table linking `SalePayment` -> `Sale` with `allocatedAmount` (unique `[paymentId, saleId]`).
- **`SalesReturn`** (`sales_returns`) & **`SaleRefund`** (`sale_refunds`): Return workflow, credit notes, and refund tracking.

### Module 10 — Accounting & Finance
- **`AccountingSettings`**, **`AccountingPeriod`**, **`AccountGroup`**, **`LedgerAccount`**, **`AccountingVoucher`**, **`AccountingVoucherLine`**, **`AccountingPostingReference`**, **`AccountingNumberSequence`**, **`BankAccount`**, **`BankStatementLine`**, **`GSTTransaction`**, **`FixedAsset`**.
- **Missing models:** No `PettyCashFund`, `PettyCashTransaction`, `PettyCashReconciliation`, `ExpenseCategory`, `ShopExpense`, or `Customer` credit limit fields exist yet.

---

## 2. Existing Services, Controllers & APIs

- **Module 07 (`apps/api/src/modules/sales/`):**
  - `SalesController` / `SalesService`: `listSales`, `getSale`, `createDraftSale`, `checkoutSale`, `voidSale`, `lookupPosBarcode`.
  - `PaymentsController` / `PaymentsService`: `recordPaymentsForSaleTx`, `addPaymentToSale`, `listPayments`.
  - `SalesPricingService` & `TaxCalculationService`: Server-side line/bill discount validation, GST/non-GST calculation, CGST/SGST vs IGST, round-off.
  - `InvoicesController` / `InvoicesService`: Invoice snapshot creation and lookup.
  - `SalesReturnsController` / `SalesReturnsService`: Return creation, approval, `issueRefund`.
- **Module 10 (`apps/api/src/modules/accounting/`):**
  - `AccountingController` / `ChartOfAccountsService`, `AccountingPostingService`, `VoucherService`, `BankService`, `FiscalYearService`, `GstService`, `ReportsService`, `FixedAssetsService`.

---

## 3. Existing Frontend Pages

- `apps/web/src/app/organization/pos/page.tsx`: POS terminal with barcode lookup, customer search, cart, bill discount, split payment rows, and checkout.
- `apps/web/src/app/organization/sales/*`: Sales list, detail, invoices, payments, quotations, returns.
- `apps/web/src/app/organization/accounting/*`: Accounts, groups, vouchers, banking, reconciliation, GST, ledgers, payables, receivables, reports (`trial-balance`, `profit-loss`, `balance-sheet`, `cash-flow`, `day-book`), assets, settings.

---

## 4. Already Implemented vs Missing / Incomplete Functionality

### Already Implemented (Reused)
- Double-entry `AccountingPostingService.postVoucherTx` with balanced Dr/Cr checks, closed-period protection, and `AccountingPostingReference` idempotency.
- `TaxCalculationService` supporting GST vs non-GST, inclusive/exclusive pricing, line + bill discounts, and round-off.
- `SalePayment` + `PaymentAllocation` data model for multi-tender split payments.
- `SalesInvoice` snapshot persistence and sequential FY numbering.

### Missing or Incomplete Functionality
1. **POS Split Payments & Cash Tendered/Change:**
   - `SalePayment` lacks `tenderedAmount` and `changeAmount` fields for `CASH` tendered > applied amount.
   - `PaymentsService` allows anonymous credit sales (`customerId = null` with `balanceDue > 0`), and does not reject `paymentMethod: 'CREDIT'` inside `payments[]` (which would erroneously count credit as `paidAmount`).
   - `pos/page.tsx` lacks manual vs auto-remainder lock, cash tendered/change UI, credit terms/override UI, and additional charges.
2. **Additional Charges & Round-Off Accounting:**
   - `Sale` and `SalesInvoice` lack `additionalChargeAmount` / `additionalChargesSnapshot` and `creditAmount` clarity.
   - `AccountingPostingService.postSalesInvoice` currently folds `roundOffAmount` into `SALES_REVENUE` instead of a dedicated `ROUND_OFF` ledger account.
3. **Customer Credit Management & Collections:**
   - `Customer` lacks `creditLimit`, `creditDays`, and `creditBlocked` fields.
   - Missing `GET /sales/credit/dashboard` (ageing buckets: Not yet due, 1–30, 31–60, 61–90, >90 days in org timezone), customer credit ledger, multi-sale collection allocation, and authorized payment reversal (`POST /sales/payments/:id/reverse`).
   - Missing `/organization/sales/credit` UI.
4. **Petty Cash Management:**
   - Not implemented. Needs branch-scoped `PettyCashFund`, `PettyCashTransaction`, `PettyCashReconciliation`, Module 19 receipt attachment, Module 10 double-entry posting (expense, replenishment, shortage/excess adjustment), and `/organization/accounting/petty-cash` UI.
5. **Shop Expenses Management:**
   - Not implemented. Needs `ExpenseCategory` (seeded defaults + custom), `ShopExpense` with approval workflow (separation of duties), `CASH` / `BANK_TRANSFER` / `UPI` / `CARD` / `PETTY_CASH` payment methods, Module 19 receipt attachment, Module 10 posting, and `/organization/accounting/expenses` UI.
6. **Refunds & Sales/Payment Accounting Auto-Integration:**
   - `SalesReturnsService.issueRefund` needs Module 10 reversal/refund voucher posting and credit-sale receivable adjustment validation.

---

## 5. Identified Risks & Controls Required
- **Concurrency Risk:** `PaymentsService.addPaymentToSale` and `PettyCashService` balance updates must use PostgreSQL row-level locking (`SELECT ... FOR UPDATE` or atomic conditional update inside `$transaction`) + `idempotencyKey` to prevent double posting or negative petty cash balances.
- **Anonymous Credit Risk:** Enforce `customerId || payerCustomerId` whenever `balanceDue > 0` or `allowCreditSale` with unpaid balance.
- **Closed Period Risk:** All new petty cash, shop expense, collection reversal, and refund vouchers must post through `AccountingPostingService.postVoucherTx` so closed/locked `AccountingPeriod` checks are never bypassed.
- **Self-Approval Risk:** Shop expense approval must reject `approvedById === createdById` unless organization policy explicitly permits self-approval.

---

## 6. Proposed Additive Migration (`0038_module07_10_billing_credit_petty_cash_expenses`)
1. `Customer`: add `credit_limit DECIMAL(16,2) DEFAULT 0`, `credit_days INT DEFAULT 30`, `credit_blocked BOOLEAN DEFAULT false`.
2. `Sale` & `SalesInvoice`: add `additional_charge_amount DECIMAL(16,2) DEFAULT 0`, `additional_charges_snapshot JSONB`, `credit_override_by_id UUID`, `credit_override_reason VARCHAR(500)`.
3. `SalePayment`: add `tendered_amount DECIMAL(16,2)`, `change_amount DECIMAL(16,2) DEFAULT 0`, `reversed_at TIMESTAMPTZ(6)`, `reversed_by_id UUID`, `reversal_reason VARCHAR(500)`.
4. New models: `PettyCashFund`, `PettyCashTransaction`, `PettyCashReconciliation`, `ExpenseCategory`, `ShopExpense`.
5. `Document`: optional nullable FKs or `sourceEntityType`/`sourceEntityId` reuse (Module 19 already supports `entityType`/`entityId` or we can store `receiptDocumentId` UUID on `PettyCashTransaction` and `ShopExpense` validated against `Document.organizationId`).

---

## 7. Implementation Plan
1. Add Prisma schema changes + additive migration `0038_module07_10_billing_credit_petty_cash_expenses` and apply to `Optica` & `Optica_test`.
2. Add granular permissions to `packages/shared/src/constants/permissions.ts` and rebuild `@optica/shared` & `@optica/validators`.
3. Enhance Module 07 (`PaymentsService`, `TaxCalculationService`, `SalesPricingService`, `SalesService`, `SalesReturnsService`, `CreditManagementService`).
4. Enhance Module 10 (`AccountingPostingService` with `ROUND_OFF`, `PETTY_CASH`, `SHOP_EXPENSE`, refund/payment reversal; `PettyCashService`; `ShopExpenseService`).
5. Extend Module 12 (`AnalyticsController` / services) if needed for petty cash & expense summaries.
6. Enhance Frontend (`pos/page.tsx`, `/organization/sales/credit`, `/organization/accounting/petty-cash`, `/organization/accounting/expenses`).
7. Write & execute unit, reconciliation, and PostgreSQL E2E tests against `Optica_test`, then run lint, typecheck, and production builds.
