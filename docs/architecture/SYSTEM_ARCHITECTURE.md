# System Architecture — OPTICA

## Overview

OPTICA is designed as a **modular monolith** multi-tenant, multi-branch SaaS platform serving optical retail businesses, retail chains, and optical clinics in India. All user personas (Super Admin, Organization Owner, Branch Manager, Staff, and Custom Roles) operate inside a single unified web application and a single backend API, with UI capabilities and API access governed by server-side tenant context, branch context, module activation, and permission rules.

## Organization & Branch Hierarchy

OPTICA models every tenant as a multi-branch hierarchy from the first database migration — never assuming a 1:1 relationship between an organization and a single physical shop:

```text
Platform
  └── Tenant / Organization
        ├── Organization Owners (one or more owners managing all org branches)
        ├── Organization-Wide Master Data (Catalog, Customers, Accounting Config, Plans)
        └── Branches (unlimited architecturally; governed by SubscriptionPlan limits)
              ├── Staff & Branch Role Assignments
              ├── Branch Inventory & Inter-Branch Stock Transfers
              ├── Branch Sales & POS
              ├── Branch Clinic Operations
              ├── Branch Orders & Lab Dispatch
              └── Branch Accounting Dimensions / Cost Centres
```

## High-Level Topology

```text
[Next.js Web App (apps/web)]  --->  [Nginx Reverse Proxy]  --->  [NestJS Modular Monolith (apps/api)]
                                                                         │
                                                      ┌──────────────────┴──────────────────┐
                                                      ▼                                     ▼
                                              [PostgreSQL]                               [Redis]
                                      (Provider-independent,                       (Sessions, context/perm
                                       strict tenant & branch                       cache, background jobs
                                       isolation via Prisma)                        in upcoming modules)
```

## Centralized Tenant & Branch Context Resolution

Every protected API request passes through a centralized server-side resolution pipeline before reaching domain handlers:

1. **Authenticated User**: Verify JWT / session and ensure the user account is active.
2. **Organization Membership**: Verify the user holds an active `OrganizationMembership` for the target organization (resolved from token / `X-Organization-Id`).
3. **Active Organization**: Verify the organization itself is active and not suspended.
4. **Selected Branch (when required)**: Resolve the target branch from `X-Branch-Id` (or route/query scope) for branch-scoped operations, or allow consolidated org-wide scope where permitted.
5. **Assigned Branch Access**:
   - **Organization Owners** (`OrganizationOwner`) automatically have authorized access across all active branches of their organization.
   - **Managers & Staff** are restricted strictly to branches explicitly assigned via `UserBranch` (a staff member or manager may be assigned to one or multiple branches).
6. **Role & Permissions**: Resolve effective permissions for the user within that organization and selected branch (`UserRole` → `Role` → `RolePermission`), supporting **branch-specific permissions** as well as organization-wide roles.

Client-supplied `organizationId` or `branchId` values are **never** trusted without passing steps 2–5. Cross-tenant and unauthorized cross-branch access are unconditionally rejected with `403 Forbidden`.

## Multi-Branch Capabilities

An organization owner can, using a single account and organization:
- Create, edit, activate, or deactivate branches (subject only to `SubscriptionPlan` branch quotas — never a hardcoded limit).
- Assign branch managers and assign employees across multiple branches.
- Configure employee roles and permissions globally or per branch.
- Switch active branch context in the unified UI or view consolidated cross-branch analytics.
- Transfer stock between branches with source/destination tracking, movement history, and controlled receiving.
- Maintain centralized organization accounting books with branch-level cost centres and consolidated reporting, ensuring internal stock transfers do not create duplicate sales revenue or expenses.

## Scalability & Modular Monolith Readiness

- **Modular Monolith Boundaries**: Domain modules live under `apps/api/src/core/*` and `apps/api/src/modules/*` and communicate through explicit module interfaces and domain events.
- **Query & Indexing Discipline**: Composite indexes keyed by `(organizationId, ...)` and `(organizationId, branchId, ...)`, cursor/offset pagination, explicit projections/eager loading to prevent N+1 queries.
- **Horizontal Scaling Readiness**: Stateless API instances backed by PostgreSQL, Redis for session/permission caching and background queues, and provider-independent persistence.

## Verified Security Pipeline (Modules 01, 02 & 03)

- Ordered global NestJS guard execution (`JwtAuthGuard` -> `OrganizationContextGuard` -> `BranchContextGuard` -> `ModuleActivationGuard` -> `PermissionsGuard`), verified end-to-end against PostgreSQL 18.4 (`Optica_test`).
- HTTP-only session cookies (`optica_access_token`, `optica_refresh_token`) with `SameSite=Lax` (enforcing `Secure=true` if `SameSite=None`), CORS `credentials: true`, `scrypt` password hashing, and SHA-256 hashed refresh/reset/verification/invitation tokens.
- **Branch Switching & Multi-Branch Allocation**: `POST /api/v1/auth/context/switch-branch` re-resolves organization membership, active branch status, `OrganizationOwner` / `UserBranch` authorization, and branch-scoped `UserRole` permissions from PostgreSQL and persists the active context on `UserSession` without ever granting escalated permissions.
- **Two-Level Custom RBAC & Effective Permission Resolution (Module 03)**:
  - `RoleScope` differentiates `ORGANIZATION` roles (`UserRole.branchId = null`) from `BRANCH` roles (`UserRole.branchId = branchId`), allowing employees to hold multiple roles simultaneously and distinct duties per branch.
  - Centralized `PermissionResolverService` evaluates active user, active organization, active `Subscription` (`ACTIVE`/`TRIAL`), enabled `ModuleActivation` records, active `OrganizationMembership`, `OrganizationOwner` or active `UserBranch`, and active `Role` (`isActive=true`, `deletedAt=null`) permissions without relying on hardcoded role names.
  - Delegation safety ensures non-owner actors cannot create, modify, duplicate, or assign permissions they do not themselves possess, system/OWNER roles remain protected, and employee suspension/deactivation immediately revokes all active `UserSession` tokens.

## Customer & CRM Architecture (Module 04 — Verified)

- **Organization-Wide Customer Identity & Branch-Aware History**: Customers live under `Organization` (`apps/api/src/modules/customers/`), allowing an organization's staff across any authorized branch (e.g., Moodbidri, Mangalore, Udupi) to look up and serve the same customer without creating duplicate profiles. Branch-specific visits (`CustomerInteraction`), internal notes (`CustomerNote`), and consent updates retain their originating `branchId`, while non-owner access to branch-filtered interactions respects `authorizedBranchIds`.
- **Concurrent Customer Numbering & Intelligent Duplicate Warning**: `CustomerNumberService` allocates sequential org-scoped customer numbers (`CUS-000001`) atomically via PostgreSQL `ON CONFLICT DO UPDATE`. `CustomerDuplicateService` checks normalized phone/email/name within the active organization and warns employees before creation without enforcing global phone uniqueness so family members can legitimately share a phone number.
- **CRM, Family Relationships & Clinical/Billing Identity Separation Boundary**: General CRM identity, multiple contacts, addresses, tags, internal notes, communication consents (`NOT_GIVEN` / `OPTED_IN` / `OPTED_OUT`, never assuming marketing opt-in), RFC-4180 CSV import preview/commit, formula-safe CSV export, and transactional customer merging are strictly isolated from clinical `Patient` / prescription data (`Pending` Clinic module). Furthermore, `CustomerRelationship`, `careOfName`, and `primaryAccountHolderId` separate kinship/C/O metadata from legal guardianship (`isAuthorizedRepresentative` explicit opt-in) and downstream transaction roles (`accountHolder` / `payer` / `orderingPerson` / `wearer` / `patient` / `guardian`). Becoming an independent account holder (`primaryAccountHolderId = null`) preserves all family relationship links and CRM history, and removing a family relationship preserves both customer profiles.


## Product Catalogue & Optical Inventory Architecture (Module 05 — Verified)

- **Organization-Wide Catalogue & Strict Optical Spec Validation**: `CatalogModule` (`apps/api/src/modules/catalog/`) manages organization-wide optical products, multi-variant SKUs, hierarchical categories, brands, manufacturers, branch price overrides, and RFC-4180 CSV preview/import/export with spreadsheet formula neutralization. Optical `specifications` JSON is validated via strict Zod schemas in `@optica/validators` per `productType`, while Indian GST/HSN fields remain configurable metadata (never hardcoded).
- **Concurrency-Safe Branch Inventory & Immutable Ledger**: `InventoryModule` (`apps/api/src/modules/inventory/`) enforces branch-isolated inventory balances via `InventoryMovementService` using PostgreSQL `SELECT ... FOR UPDATE` row-level locking on `branch_inventories` and `inventory_batches`, recalculates Weighted Average Cost (`averageUnitCost` and `totalValuation`) using `Prisma.Decimal`, enforces database `CHECK` constraints preventing negative stock, and writes append-only `InventoryMovement` audit rows.
- **Inter-Branch Stock Transfers & Batch Expiry Controls**: `StockTransferService` manages controlled requisition, approval, source dispatch (`TRANSFER_OUT`), and destination full/partial receiving (`TRANSFER_IN`, damaged & shortage quantities), preventing same-branch transfers, inactive-branch dispatches/receipts, unauthorized branch actions, and duplicate receipts. `InventoryBatchService` and `InventoryMovementService` block saleable issue/transfer of `EXPIRED` batches while permitting explicit controlled `EXPIRY` write-off adjustments.


## Suppliers & Procurement Architecture (Module 06 — Verified)

- **Vendor Master & SKU Mapping (`SuppliersModule`)**: Organizations register suppliers with Indian GSTIN/PAN/state-code fields (supporting unregistered vendors cleanly), single-primary contacts, multiple addresses, document references, and explicit packaging-unit conversion mappings (`purchaseUnit`, `unitConversionFactor`) anchored to Module 05 `Product` and `ProductVariant`.
- **Controlled Procurement Lifecycle & Inventory Boundary (`ProcurementModule`)**: Purchase orders follow `DRAFT → PENDING_APPROVAL → APPROVED → PARTIALLY_RECEIVED → FULLY_RECEIVED → CLOSED` with configurable self-approval policy (`Organization.allowPoSelfApproval`) and full `PurchaseOrderApprovalHistory`. Creating or approving a PO never changes stock; inventory increases exclusively during transactional, idempotent `GrnService.acceptGrn` via `InventoryMovementService.applyStockMutation` (`PURCHASE_RECEIPT`), and decreases during `PurchaseReturnsService.dispatchReturn` (`PURCHASE_RETURN`).
- **Accounting Payables Handoff Contract**: `SupplierInvoicesService` captures vendor invoices, blocks duplicate vendor invoice numbers, verifies tax totals, and exposes `/api/v1/procurement/invoices/accounting-feed` for future double-entry Accounting & Finance posting without duplicating payment vouchers or ledgers.
