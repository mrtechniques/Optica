# Database Design — OPTICA

## Strategy

- **Engine**: PostgreSQL (provider-independent; local Docker `postgres:16-alpine` for development).
- **ORM**: Prisma ORM (`v6.19.3`) with versioned migrations (`apps/api/prisma/schema.prisma`, migrations `0001_init_multi_tenant_foundation`, `0002_module02_org_branch_management`, `0003_module03_users_roles_permissions`, `0004_module04_customer_crm`, and `0005_module04_family_co_relationships`).
- **First Migration Principle**: OPTICA enforces true multi-tenant and multi-branch scalability from the **very first database migration** — never assuming a single branch per organization and never hardcoding branch limits.
- **Module 02 Organization & Branch Extensions (`0002_module02_org_branch_management`)**: Adds non-destructive business/legal/contact/GST profile fields (`code`, `businessType`, `isGstRegistered`, `registrationNumber`, `logoUrl`, `defaultBranchId`, contact & address fields, plus `OrganizationStatus.INACTIVE`) on `Organization`, and operational branch attributes (`branchType`, `contactPerson`, `openingDate`, `managerId`) on `Branch` with indexed foreign keys.
- **Module 03 User, Role & Permission Extensions (`0003_module03_users_roles_permissions`)**: Introduces `RoleScope` (`ORGANIZATION`, `BRANCH`), `Role.scope`, `Role.isActive`, `Role.createdById` (FK to `User`), `Role.deletedAt`, composite index `(organizationId, isActive)` on `Role`, and suspension audit columns (`suspendedAt`, `suspendedById`, `suspensionReason`) on `OrganizationMembership`.
- **Module 04 Customer, Family & C/O Extensions (`0004_module04_customer_crm` & `0005_module04_family_co_relationships`)**: Adds `Customer` (including `careOfName` and optional self-referencing `primaryAccountHolderId`), `CustomerRelationship` (`FATHER | MOTHER | SON | DAUGHTER | HUSBAND | WIFE | BROTHER | SISTER | GUARDIAN | DEPENDENT | OTHER`, free-text `relationshipDescription`, `isPrimaryContact`, `isAuthorizedRepresentative`, DB `CHECK` constraint preventing self-links and duplicate composite constraints), `CustomerNumberSequence`, `CustomerContact`, `CustomerAddress`, `CustomerTag`, `CustomerTagAssignment`, `CustomerNote`, `CustomerInteraction`, `CustomerConsent`, `CustomerConsentHistory`, and `CustomerImportJob`, enforcing organization-wide ownership (`organizationId`), org-scoped customer number uniqueness (`@@unique([organizationId, customerNumber])`), and zero global phone/email uniqueness.
- **Auth & Security Operational Tables (Module 01)**: In addition to the 12 core tenant/branch/RBAC/subscription models below, migration `0001_init_multi_tenant_foundation` defines `UserSession` (refresh token hash + token family rotation), `PasswordResetToken`, `EmailVerificationToken`, `OrganizationInvitation`, `LoginHistory`, and `AuditLog`, plus partial unique indexes on `user_roles` (`branch_id IS NULL` vs `branch_id IS NOT NULL`).
- **Verified Schema State**: Migrations `0001` through `0005` are applied cleanly to PostgreSQL 18.4 (`Optica` and isolated `Optica_test`) with zero schema drift against `schema.prisma` (`prisma validate` and `prisma migrate deploy`).

## Foundational Relational Models (First Migration Baseline)

The core schema establishes strict tenant and branch isolation across 12 foundational models:

| Model | Scope | Key Relationships & Purpose |
| --- | --- | --- |
| `User` | Platform | Global user identity (email, password hash / OAuth subject, profile, `isSuperAdmin`, status). A user can belong to one or more organizations. |
| `Organization` | Tenant Root | Tenant business entity (name, slug, legal/GST profile, financial year config, status, timestamps, soft delete). |
| `OrganizationMembership` | Organization | Links `User` ↔ `Organization` (`@@unique([organizationId, userId])`), membership status, invited/joined timestamps, default branch preference. |
| `OrganizationOwner` | Organization | Designates one or more owners per organization (`@@unique([organizationId, userId])`, primary owner flag). Owners hold authorized access to all branches of their organization. |
| `Branch` | Organization | Physical or operational branch under an organization (`organizationId`, `code`, `name`, address, GSTIN if applicable, `isActive`, operational settings). `@@unique([organizationId, code])`. No hardcoded branch count limit. |
| `UserBranch` | Branch | Assigns non-owner staff/managers to one or more branches (`@@unique([organizationId, userId, branchId])`), supporting `isDefault` and manager flags. |
| `Role` | Organization | Customizable role definitions scoped to `organizationId` (`@@unique([organizationId, name])`) plus system templates (`OWNER`, `MANAGER`, `STAFF`). |
| `RolePermission` | Role | Maps `Role` → permission key (`@@unique([roleId, permissionKey])`). |
| `UserRole` | Org / Branch | Assigns a `Role` to a `User` within an `organizationId`, with optional `branchId` (`branchId = null` = organization-wide role; `branchId != null` = branch-specific role & permissions). Enforced with partial/composite uniqueness so multiple roles and per-branch duties are supported cleanly. |
| `SubscriptionPlan` | Platform | SaaS plan catalog (`code`, `name`, `maxBranches` nullable for unlimited, `maxUsers`, included module keys, pricing). |
| `Subscription` | Organization | Active organization subscription linking `Organization` → `SubscriptionPlan` (status, billing cycle, effective `branchLimitOverride`, trial/period dates). |
| `ModuleActivation` | Organization | Tracks enabled modules per `organizationId` (`@@unique([organizationId, moduleKey])`), validated against platform availability, subscription entitlements, and module dependencies. |

## Entity-Relationship Overview

```text
SubscriptionPlan 1──* Subscription *──1 Organization 1──* ModuleActivation
                                            │
              ┌─────────────────────────────┼─────────────────────────────┐
              ▼                             ▼                             ▼
   OrganizationMembership          OrganizationOwner                   Branch
         (User ↔ Org)                (All-Branch Owner)           (Unlimited via Plan)
              │                                                           │
              ▼                                                           ▼
           UserRole ◄──── Role 1──* RolePermission                    UserBranch
       (org + optional branchId)                                 (User ↔ Branch access)
```

## Scoping & Indexing Rules Across All Domain Modules

1. **Identifiers**: UUID primary keys (`@id @default(uuid())`) across core and domain entities.
2. **Mandatory Organization Isolation**: Every organization-owned record must carry `organizationId` with a foreign key to `Organization` and composite indexes starting with `organizationId` (e.g., `@@index([organizationId, createdAt])`).
3. **Selective Branch Scoping**:
   - **Organization-Shared Entities** (do **not** require `branchId`): Product catalog, SKU/variants, customer master records, suppliers, chart of accounts, tax rules.
   - **Branch-Owned Entities** (require `branchId` + `organizationId`): Branch inventory balances, stock movements, stock transfers (`sourceBranchId`, `destinationBranchId`), POS invoices, clinic examinations, spectacle/lab orders, daily register closings, and branch accounting cost-centre dimensions.
4. **Inter-Branch Stock Transfers**: Modeled with explicit transfer headers (`organizationId`, `sourceBranchId`, `destinationBranchId`, status: `DRAFT | IN_TRANSIT | PARTIALLY_RECEIVED | RECEIVED | CANCELLED`), transfer line items, immutable stock movement ledger entries, and controlled receiving verification. Internal transfers never generate sales revenue or purchase expense entries.
5. **Accounting & Monetary Precision**: Use `Decimal` types (`DECIMAL(14, 2)` or higher precision for unit costs/rates) for all monetary, tax, and valuation fields. Never use floating-point arithmetic. Books are centralized per organization with `branchId` / cost-centre dimensions on journal lines for branch P&L and consolidated statements.
6. **Scalability & Query Discipline**:
   - Composite indexes on all foreign keys, tenant/branch filter columns, and date/status sort fields.
   - Pagination required on all list queries; explicit `select` / `include` to prevent N+1 queries.
7. **Auditing & Soft Deletes**: `createdAt`, `updatedAt`, and `deletedAt` where appropriate; posted accounting vouchers are immutable and corrected only via reversal/adjustment vouchers.
8. **Migrations**: Versioned Prisma migrations only; never drop or reset a production database.

## Customer CRM & Future Clinical Separation (Module 04)

- **Customer Ownership Model**: `Customer` records belong strictly to `Organization` (`organizationId`), never to a single `Branch`. `createdBranchId` records registration origin only without limiting visibility at sibling branches.
- **Transaction-Safe Customer Numbers**: `CustomerNumberSequence` uses atomic PostgreSQL `INSERT ... ON CONFLICT ("organization_id") DO UPDATE ... RETURNING` to allocate `CUS-000001`-formatted identifiers safely under concurrent registrations.
- **Logical Clinical & Transaction Identity Boundary**: `Customer` holds billing/CRM/family/C/O identity only. Clinical eye exams, refraction, prescriptions, and `Patient` identities live in the future Clinic module; future Sales, Orders, Appointments, and Prescriptions must separately reference `accountHolderCustomerId` / `payerCustomerId`, `orderingCustomerId`, `wearerCustomerId` / `beneficiaryCustomerId`, `patientId`, and explicit `guardianOrAuthorizedRepresentativeId` rather than conflating a payer/father's prescription or clinical history with a dependent/child.


## Module 05 — Product Catalogue & Optical Inventory Schema (`0006_module05_catalog_inventory`)

- **Organization-Shared Catalogue**:
  - `CatalogSequence`: Concurrency-safe atomic numbering per organization (`PRD-000001`, `SKU-000001`, `TRF-000001`) via PostgreSQL `INSERT ... ON CONFLICT DO UPDATE`.
  - `ProductCategory`: Hierarchical two-level (or nested via `parentId`) org-scoped categories with `productType` hint and configurable optical defaults (`seed-defaults`).
  - `Manufacturer` & `Brand`: Organization-scoped optical manufacturers and brands (`Brand.manufacturerId` optional FK).
  - `Product`: Core optical product record storing `productCode`, `productType` (`SPECTACLE_FRAME`, `OPHTHALMIC_LENS`, `CONTACT_LENS`, `SUNGLASSES`, `READING_GLASSES`, `ACCESSORY`, `OPTICAL_CARE`, `OTHER`), `inventoryUnit`, batch/expiry flags, optional Indian GST/HSN metadata (`hsnCode`, `gstRate`, `taxCategory`, `isPriceTaxInclusive`) without hardcoded statutory rates, warranty terms, and type-validated JSONB `specifications`.
  - `ProductAttributeValue`: Indexed attribute triples for fast optical spec search/filtering.
  - `ProductVariant`: Multi-variant sellable SKUs (`(organizationId, sku)` unique, optional barcode unique within org, JSONB attributes, decimal `purchaseCost`/`sellingPrice`/`retailPrice`/`wholesalePrice`/`mrp`).
  - `BranchProductPrice`: Optional branch-level price override (`(branchId, variantId)` unique) preserving org-wide SKU identity while allowing branch pricing flexibility.
  - `ProductImportJob`: Audited bulk CSV preview & confirmation tracking.
- **Branch-Specific Optical Inventory & Transfers**:
  - `BranchInventory`: One row per `(branchId, variantId)` storing `quantityOnHand`, `reservedQuantity`, `availableQuantity`, Weighted Average Cost (`averageUnitCost`, `totalValuation`), `minimumStock`, `reorderLevel`, and optional `maximumStock`. Backed by PostgreSQL `CHECK` constraints enforcing `quantity_on_hand >= 0`, `reserved_quantity >= 0`, and `available_quantity >= 0`.
  - `InventoryBatch`: Lot/expiry tracking for contact lenses, solutions, and eye care consumables (`batchNumber`, `manufacturingDate`, `expiryDate`, `quantityReceived`, `quantityAvailable`, `status`), backed by non-negative `quantity_available >= 0` `CHECK` constraint.
  - `InventoryMovement`: Immutable append-only ledger recording every quantity delta, pre/post quantities, unit cost, total cost, reference entity/number, reason, actor, and timestamp.
  - `StockAdjustment`: Auditable manual increase, decrease, damage, expiry, opening stock, and physical count correction records linked to ledger movements.
  - `StockTransfer` & `StockTransferItem`: Inter-branch stock transfer state machine (`DRAFT` → `PENDING_APPROVAL` → `APPROVED` → `DISPATCHED` → `PARTIALLY_RECEIVED` / `RECEIVED` / `CANCELLED`), with `CHECK (source_branch_id <> destination_branch_id)`, partial receipts, damaged/shortage tracking, and transfer cost carry-forward.
- **Future Module Integration Boundaries**: `Sales & POS` deducts/reserves via `InventoryMovementService` + `BranchInventory`, `Purchases & Suppliers` posts `PURCHASE_RECEIPT` inbound WAC cost + batches, `Orders & Laboratories` links lab/spectacle lens fulfillment movements without direct balance mutation, and `Accounting & Finance` consumes valuation & cost-of-goods events without duplicating inter-branch transfers as revenue/expense.


## Module 06 — Suppliers & Procurement Schema (`0007_module06_suppliers_procurement`)

- **Organization Extension**: Added `Organization.allowPoSelfApproval` (`Boolean @default(false)`) and extended `MovementType` enum with `PURCHASE_RETURN`.
- **Suppliers (`suppliers`, `supplier_contacts`, `supplier_addresses`, `supplier_product_mappings`, `supplier_documents`)**:
  - Organization-scoped optical suppliers (`MANUFACTURER`, `DISTRIBUTOR`, `WHOLESALER`, `IMPORTER`, `SERVICE_PROVIDER`, `OTHER`), `ACTIVE`/`INACTIVE`/`BLOCKED` statuses, Indian GSTIN/PAN/`stateCode`/PIN code, duplicate GSTIN protection, partial unique indexes enforcing 1 primary contact and 1 default address per supplier, and supplier SKU mappings with explicit `unitConversionFactor` (`CHECK (unit_conversion_factor > 0)`).
- **Purchase Orders (`purchase_orders`, `purchase_order_items`, `purchase_order_approval_history`)**:
  - Branch-scoped orders (`PO-000001` via `CatalogSequenceService`), Decimal line & header tax/discount/total breakdown (`subtotal`, `discountAmount`, `taxableAmount`, `cgstAmount`, `sgstAmount`, `igstAmount`, `taxAmount`, `grandTotal`), and immutable `PurchaseOrderApprovalHistory`.
- **Goods Received Notes (`goods_received_notes`, `goods_received_note_items`)**:
  - Multi-GRN partial deliveries, `received`/`accepted`/`rejected`/`damaged` quality split (`CHECK` constraints), `idempotencyKey` preventing duplicate stock posting, and batch/expiry allocation linked via `InventoryMovementService.applyStockMutation`.
- **Purchase Returns (`purchase_returns`, `purchase_return_items`) & Supplier Invoices (`supplier_invoices`)**:
  - Controlled return dispatch reducing stock via `InventoryMovementService` (`PURCHASE_RETURN`), plus vendor invoice tracking (`RECORDED`, `VERIFIED`, `DISPUTED`, `CANCELLED`) with `accountingExportStatus` for future Accounting & Finance consumption.
