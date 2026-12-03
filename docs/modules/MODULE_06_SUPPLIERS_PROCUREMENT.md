# OPTICA — Module 06 Specification: Supplier & Procurement Management

## 1. Scope & Architecture
Module 06 introduces organization-wide optical Supplier Master data (`SuppliersModule`) and branch-scoped Procurement operations (`ProcurementModule`) integrated tightly with Module 05 `CatalogModule` and `InventoryModule`.

---

## 2. Database Entity Relationship Diagrams (ERD)

### Supplier Domain
```mermaid
erDiagram
  ORGANIZATION ||--o{ SUPPLIER : owns
  SUPPLIER ||--o{ SUPPLIER_CONTACT : has
  SUPPLIER ||--o{ SUPPLIER_ADDRESS : has
  SUPPLIER ||--o{ SUPPLIER_DOCUMENT : references
  SUPPLIER ||--o{ SUPPLIER_PRODUCT_MAPPING : supplies
  PRODUCT ||--o{ SUPPLIER_PRODUCT_MAPPING : mapped_to
  PRODUCT_VARIANT ||--o{ SUPPLIER_PRODUCT_MAPPING : variant_mapped_to
```

### Procurement Domain
```mermaid
erDiagram
  ORGANIZATION ||--o{ PURCHASE_ORDER : owns
  BRANCH ||--o{ PURCHASE_ORDER : receives_at
  SUPPLIER ||--o{ PURCHASE_ORDER : fulfilled_by
  PURCHASE_ORDER ||--o{ PURCHASE_ORDER_ITEM : contains
  PURCHASE_ORDER ||--o{ PURCHASE_ORDER_APPROVAL_HISTORY : logs
  PURCHASE_ORDER ||--o{ GOODS_RECEIVED_NOTE : receives_via
  GOODS_RECEIVED_NOTE ||--o{ GOODS_RECEIVED_NOTE_ITEM : inspects
  GOODS_RECEIVED_NOTE_ITEM }o--o| INVENTORY_BATCH : allocates
  PURCHASE_ORDER ||--o{ PURCHASE_RETURN : returns_for
  GOODS_RECEIVED_NOTE ||--o{ PURCHASE_RETURN : references
  PURCHASE_RETURN ||--o{ PURCHASE_RETURN_ITEM : returns
  SUPPLIER ||--o{ SUPPLIER_INVOICE : bills
  PURCHASE_ORDER ||--o{ SUPPLIER_INVOICE : links
  GOODS_RECEIVED_NOTE ||--o{ SUPPLIER_INVOICE : links
```

---

## 3. Core Workflows

### Purchase Order Workflow
```mermaid
flowchart LR
  DRAFT --> PENDING_APPROVAL
  PENDING_APPROVAL --> APPROVED
  PENDING_APPROVAL --> REJECTED
  REJECTED -->|Reopen + Rev+1| DRAFT
  APPROVED --> PARTIALLY_RECEIVED
  PARTIALLY_RECEIVED --> FULLY_RECEIVED
  FULLY_RECEIVED --> CLOSED
  DRAFT --> CANCELLED
  PENDING_APPROVAL --> CANCELLED
  APPROVED -->|Zero Receipts| CANCELLED
```

### GRN & Inventory Integration Contract
- Creating or approving a Purchase Order **never** mutates stock.
- `GrnService.acceptGrn` acquires a `FOR UPDATE` row lock on `goods_received_notes`, enforces idempotency (`idempotencyKey`), rejects `accepted + rejected + damaged > received` and cumulative over-receipts, creates/updates `InventoryBatch` (without touching `quantityAvailable`), and invokes `InventoryMovementService.applyStockMutation(tx, { movementType: 'PURCHASE_RECEIPT', quantityDelta: acceptedQuantity * unitConversionFactor, unitCost: purchaseUnitCost / unitConversionFactor })`.
- `rejectedQuantity` and `damagedQuantity` never enter available inventory.

### Purchase Return Workflow
- `DRAFT → PENDING_APPROVAL → APPROVED → DISPATCHED → CONFIRMED_BY_SUPPLIER` (or `REJECTED` / `CANCELLED`).
- Only `dispatchReturn` deducts stock via `InventoryMovementService.applyStockMutation(tx, { movementType: 'PURCHASE_RETURN', quantityDelta: -(quantity * unitConversionFactor), allowExpiredBatchOutbound: true })`.

### Accounting Integration Contract
- Module 06 **does not** create accounting journal entries, payment vouchers, bank transactions, or a second vendor ledger.
- `SupplierInvoicesService.getAccountingIntegrationFeed` (`/api/v1/procurement/invoices/accounting-feed`) exposes `VERIFIED` invoices (`accountingExportStatus = 'READY_FOR_POSTING'`) with supplier identity, GSTIN, PAN, `stateCode`, payment terms, tax breakdown (`taxableAmount`, `cgstAmount`, `sgstAmount`, `igstAmount`, `taxAmount`, `grandTotal`), PO reference, and GRN reference for the future Accounting & Finance module.

---

## 4. Permission Matrix
- **Suppliers (`suppliers.*`)**: `suppliers.view`, `suppliers.create`, `suppliers.update`, `suppliers.activate`, `suppliers.block`, `suppliers.delete`, `suppliers.manage_contacts`, `suppliers.manage_addresses`, `suppliers.manage_products`.
- **Procurement (`procurement.*`)**: `procurement.view`, `procurement.create_po`, `procurement.update_po`, `procurement.submit_po`, `procurement.approve_po`, `procurement.reject_po`, `procurement.cancel_po`, `procurement.view_purchase_history`, `procurement.create_grn`, `procurement.inspect_grn`, `procurement.accept_grn`, `procurement.reject_grn`, `procurement.create_return`, `procurement.approve_return`, `procurement.dispatch_return`, `procurement.manage_supplier_invoices`, `procurement.export`.

---

## 5. Procurement Business Rules
1. Blocked or inactive suppliers cannot be used for new purchase orders; historical records remain accessible.
2. When `Organization.allowPoSelfApproval` is `false` (default), creators cannot self-approve their own purchase orders (`403 Forbidden`).
3. Explicit positive `unitConversionFactor` is mandatory whenever purchase unit differs from product `inventoryUnit`.
4. Duplicate `supplierInvoiceNumber` for the same `(organizationId, supplierId)` is rejected (`409 Conflict`).
