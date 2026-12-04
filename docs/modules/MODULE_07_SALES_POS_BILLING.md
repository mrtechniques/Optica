# Module 07 — Sales, Point of Sale (POS), Invoicing & Billing

## Status
**Verified** (`0008_module07_sales_pos_billing`)

## Database Models
- `SalesSequence` (`sales_sequences`)
- `SalesQuotation` (`sales_quotations`) & `SalesQuotationItem` (`sales_quotation_items`)
- `Sale` (`sales`) & `SaleItem` (`sale_items`)
- `SalesInvoice` (`sales_invoices`)
- `SalePayment` (`sale_payments`) & `PaymentAllocation` (`payment_allocations`)
- `SalesReturn` (`sales_returns`) & `SalesReturnItem` (`sales_return_items`)
- `SaleRefund` (`sale_refunds`)

## Backend Architecture (`apps/api/src/modules/sales/`)
- `TaxCalculationService`: Decimal-only GST (CGST+SGST intra-state, IGST inter-state, tax-inclusive/exclusive, line & bill discount allocation, exempt/zero-rated handling) & non-GST billing, financial year calculation.
- `SalesNumberService`: Atomic PostgreSQL sequence allocator (`QTN-*`, `SAL-*`, `INV-<FY>-*`, `CN-<FY>-*`, `PAY-*`, `RET-*`, `REF-*`).
- `SalesPricingService`: Branch price resolution, customer/payer/wearer/ordering customer validation, stock & expired-batch guards, discount & price override permission enforcement.
- `QuotationsService` / `QuotationsController`: Quotations lifecycle (`DRAFT` -> `SENT` -> `ACCEPTED` -> `CONVERTED` without deducting stock).
- `SalesService` / `SalesController`: POS barcode/SKU lookup, draft sales, idempotent transactional checkout via `InventoryMovementService.applyStockMutation`, voiding with stock reversal, and backend-aggregated reports summary.
- `PaymentsService` / `PaymentsController`: Split payments (`CASH`, `UPI`, `CARD`, `BANK_TRANSFER`, `CHEQUE`, `CREDIT`, `OTHER`), partial/credit sales, and balance collection.
- `InvoicesService` / `InvoicesController`: Immutable seller/buyer/line/HSN snapshots, printable HTML, PDF download (`%PDF-1.4`), and accounting integration feed.
- `SalesReturnsService` / `SalesReturnsController`: Returns, restockable vs damaged handling, `CREDIT_NOTE` generation, refunds, and exchange sale linking.

## Frontend Routes (`apps/web/src/app/organization/`)
- `/organization/pos`
- `/organization/sales`
- `/organization/sales/history`
- `/organization/sales/[id]`
- `/organization/sales/quotations`, `/organization/sales/quotations/new`, `/organization/sales/quotations/[id]`
- `/organization/sales/invoices`, `/organization/sales/invoices/[id]`
- `/organization/sales/returns`, `/organization/sales/returns/new`, `/organization/sales/returns/[id]`
- `/organization/sales/payments`
