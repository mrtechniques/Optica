# Architecture Decision Records (DECISIONS)

## ADR-0001: Modular Monolith with pnpm Workspace
- **Date**: 2026-12-03
- **Status**: Accepted
- **Context**: OPTICA combines 16+ tightly interrelated optical retail, clinic, inventory, POS, and double-entry accounting domains.
- **Decision**: Organize the repository as a `pnpm` monorepo with `apps/web` (Next.js App Router), `apps/api` (NestJS modular monolith), `apps/mobile` (reserved for Flutter), and shared packages (`@optica/shared`, `@optica/config`, `@optica/validators`). Exclude `apps/mobile` from `pnpm-workspace.yaml`.
- **Consequences**: Strong code sharing and atomic transactions without microservice operational overhead; strict module boundaries enforced inside `apps/api/src/`.

## ADR-0002: Compiled CommonJS Shared Packages + Next.js `transpilePackages`
- **Date**: 2026-12-03
- **Status**: Accepted
- **Context**: NestJS 11 uses `nodenext` module resolution while Next.js 16 uses bundler/ESM resolution.
- **Decision**: Compile `packages/*` with `tsc` to `dist/` (CommonJS + `.d.ts` declarations) and configure `transpilePackages` in `apps/web/next.config.ts`.
- **Consequences**: Consistent type checking and clean runtime imports across both NestJS and Next.js.

## ADR-0003: Standard API Envelope, Request Correlation, and Built-in Structured JSON Logger
- **Date**: 2026-12-03
- **Status**: Accepted
- **Context**: Module 00 requires structured logging, error handling, and consistent API conventions while avoiding unnecessary dependencies.
- **Decision**: Implement `StructuredLoggerService` outputting single-line JSON logs, `RequestIdMiddleware` propagating `X-Request-Id`, `ResponseInterceptor` wrapping success responses, and `AllExceptionsFilter` formatting all errors uniformly without leaking internals.
- **Consequences**: Zero external logger dependency overhead in Module 00 while preserving a clean `LoggerService` abstraction that can adopt Pino transports later if needed.

## ADR-0004: Zod for Startup Environment Validation & Shared Validation Contracts
- **Date**: 2026-12-03
- **Status**: Accepted
- **Context**: Both Next.js (with React Hook Form) and shared validators use Zod.
- **Decision**: Use Zod for NestJS `ConfigModule` startup validation (`env.validation.ts`) while keeping `class-validator` / `class-transformer` for NestJS HTTP DTO validation pipes.
- **Consequences**: Avoids adding a second schema library (such as Joi) for environment parsing, and keeps `DATABASE_URL` / `REDIS_URL` optional during Module 00 so applications boot cleanly prior to selecting/provisioning a database provider.

## ADR-0005: True Multi-Tenant, Multi-Branch Architecture from First Database Migration
- **Date**: 2026-12-03
- **Status**: Accepted
- **Context**: Optical retail chains and multi-clinic owners must manage multiple physical branches under one organization and one owner account, with branch limits driven by SaaS subscription plans rather than hardcoded caps, and staff potentially operating across multiple branches with branch-specific permissions.
- **Decision**:
  1. Model `Organization`, `OrganizationMembership`, `OrganizationOwner`, `Branch`, `User`, `UserBranch`, `Role`, `UserRole` (with optional `branchId` scoping), `RolePermission`, `SubscriptionPlan`, `Subscription`, and `ModuleActivation` in the very first Prisma migration (`0001_init_multi_tenant_foundation`).
  2. Resolve every request through a centralized server-side Tenant & Branch Context pipeline (`user -> membership -> active org -> branch -> owner/UserBranch access -> branch-scoped permissions`), rejecting unvalidated client IDs, cross-tenant access, and unauthorized cross-branch access.
  3. Keep catalog, customer master, and accounting configuration organization-wide while scoping inventory, stock transfers, POS sales, clinic operations, orders, and accounting cost-centre dimensions by `branchId`.
  4. Enforce branch count limits strictly from `SubscriptionPlan` / `Subscription` configuration.
- **Consequences**: Prevents single-shop schema lock-in, supports consolidated and branch-level reporting cleanly, and guarantees inter-branch stock transfers never create duplicate revenue or expense entries.

## ADR-0006: scrypt Password Hashing & Refresh Token Family Reuse Detection
- **Date**: 2026-12-03
- **Status**: Accepted
- **Context**: Module 01 requires secure password storage, refresh token rotation, and immediate session revocation on Node.js 24 across Windows and Alpine Linux containers without fragile native C++ build dependencies.
- **Decision**:
  1. Hash passwords using Node's native `crypto.scrypt` (`N=16384, r=8, p=1`, 16-byte random salt, 64-byte derived key) verified with `crypto.timingSafeEqual`.
  2. Store only SHA-256 hashes of opaque/JWT refresh, reset, email verification, and invitation tokens in PostgreSQL.
  3. Bind every access JWT to a `UserSession` (`sid`) checked on each authenticated request so logout/password-reset/revocation takes effect immediately, and revoke the entire `tokenFamily` whenever a rotated refresh token is replayed.
- **Consequences**: Zero native C++ addon risk on Windows/Docker, immediate session revocation semantics, and strong protection against stolen refresh tokens.

## ADR-0007: Isolated Test Database (`Optica_test`) & Cookie Security Constraints
- **Date**: 2026-12-03
- **Status**: Accepted
- **Context**: Module 01 verification requires real PostgreSQL integration and tenant-isolation E2E tests without mutating development/production databases, plus strict browser cookie validation.
- **Decision**:
  1. Execute PostgreSQL E2E tests against an isolated `Optica_test` database rather than the primary `Optica` database.
  2. Enforce `COOKIE_SAME_SITE=none` requires `COOKIE_SECURE=true` at startup in `env.validation.ts`.
  3. Restrict raw invitation token echoing strictly to `development` and `test` environments (`NODE_ENV`), never `staging` or `production`, and restrict password reset test token echoing strictly to `test`.
- **Consequences**: Prevents test contamination of primary databases and eliminates insecure cross-site cookie or staging token-leakage configurations.

## ADR-0008: Conditional GST Validation & Synchronized Branch Manager Ownership (Module 02)
- **Date**: 2026-12-03
- **Status**: Accepted
- **Context**: Indian optical shops include both GST-registered chains and non-GST small clinics, and each branch requires a designated primary manager synchronized with multi-branch employee authorization.
- **Decision**:
  1. Model `isGstRegistered` explicitly on `Organization` so non-GST businesses are valid without a GSTIN, while requiring a 15-character Indian GSTIN (`GSTIN_REGEX`) whenever `isGstRegistered=true` or whenever a GSTIN is supplied on an organization/branch.
  2. Store `Branch.managerId` on `branches` and synchronize `UserBranch.isManager` atomically inside Prisma transactions when assigning or changing branch managers, while preventing deactivation of the organization's `defaultBranchId` or sole active branch.
- **Consequences**: Supports both GST and non-GST Indian optical businesses without schema friction and preserves historical branch integrity via deactivation rather than destructive deletion.

## ADR-0009: Two-Level Custom RBAC, Multi-Role Aggregation & Delegation Security (Module 03)
- **Date**: 2026-12-03
- **Status**: Accepted
- **Context**: Optical chains and clinics need one employee to hold multiple roles simultaneously (including different roles across different branches), custom organization/branch roles built from a single authoritative permission catalogue, strict prevention of privilege escalation by non-owners, and immediate access cutoff when accounts are suspended or deactivated.
- **Decision**:
  1. Add `RoleScope` (`ORGANIZATION`, `BRANCH`), `Role.scope`, `Role.isActive`, `Role.createdById`, and `Role.deletedAt`, plus `OrganizationMembership.suspendedAt`/`suspendedById`/`suspensionReason` in migration `0003_module03_users_roles_permissions`.
  2. Maintain a single central `PERMISSION_CATALOGUE` (`60` keys grouped by module, resource, action, and scope) in `@optica/shared` and sync/reject unknown keys on role creation, update, and permission replacement.
  3. Resolve effective permissions centrally in `PermissionResolverService` by aggregating active `ORGANIZATION`-scoped `UserRole` rows (`branchId IS NULL`) and `BRANCH`-scoped `UserRole` rows for the active branch, filtered by `role.isActive=true`, `role.deletedAt=null`, active user/org/membership/branch state, `Subscription` status (`ACTIVE`/`TRIAL`), and `ModuleActivation`.
  4. Prevent privilege escalation: non-owner actors cannot create, edit, duplicate, deactivate, or assign permissions outside their own effective permission set (and `OWNER` system role / system role codes remain protected); system roles cannot be edited or deleted, and custom roles with active assignments or pending invitations cannot be deleted.
  5. Enforce immediate session revocation (`UserSession.revokedAt`) whenever a member is suspended or deactivated.
- **Consequences**: Multi-branch staff permissions evaluate consistently across API guards, effective permission inspection, and frontend navigation, without hardcoded role checks or stale JWT permission claims.

## ADR-0010: Organization-Wide Customer Identity, Concurrent Sequence & Clinical Boundary (Module 04)
- **Date**: 2026-12-03
- **Status**: Accepted
- **Context**: Optical retail chains and clinics require unified customer lookup across all branches while preserving branch-specific visit history, atomic customer numbers (`CUS-000001`) under concurrent creation, family-friendly phone reuse (no global phone uniqueness), explicit consent separation from phone ownership, safe CSV export, and clean boundaries ahead of future clinical patient/prescription modules.
- **Decision**:
  1. Store `Customer`, `CustomerAddress`, `CustomerContact`, `CustomerTag`, `CustomerConsent`, and `CustomerImportJob` under `organizationId`, with branch origin and branch interactions modeled via nullable `branchId` on `Customer.createdBranchId`, `CustomerNote`, `CustomerInteraction`, and `CustomerConsentHistory`.
  2. Allocate customer numbers atomically inside transactions via PostgreSQL `INSERT ... ON CONFLICT ("organization_id") DO UPDATE ... RETURNING` on `customer_number_sequences`.
  3. Surface non-blocking exact phone/email/name duplicate warnings via `/api/v1/customers/check-duplicates` rather than rejecting shared family phones globally, and provide explicit two-step merge preview + confirmed transactional merge (`status='MERGED'`, `mergedIntoCustomerId`, never hard-deleted).
  4. Default marketing consent flags (`smsMarketing`, `emailMarketing`, `whatsappMarketing`) strictly to `false` (`NOT_GIVEN`) and log immutable changes to `customer_consent_history`.
  5. Keep clinical `Patient` / prescription / medical data strictly out of CRM tables; future Clinic module links `Patient` to `Customer` via optional CRM relation.
  6. Neutralize leading spreadsheet formula characters (`=`, `+`, `-`, `@`, `\t`, `\r`) with a leading single quote during CSV export and exclude internal notes.
- **Consequences**: Customers seamlessly visit multiple branches under one identity, concurrent creation cannot collide on customer numbers, spreadsheet export injection is neutralized, and future Clinic/POS modules have a clean integration boundary.

## ADR-0011: Family Customer Relationships, C/O Tracking & Transaction Identity Separation (Module 04)
- **Date**: 2026-12-03
- **Status**: Accepted
- **Context**: Optical retail and clinics serve households where a primary account holder (e.g., father) may register dependents (son, daughter, spouse), pay for or order eyewear for them, and later dependents visit independently or become primary account holders, while each person requires independent clinical prescriptions and eyewear history.
- **Decision**:
  1. Model explicit organization-scoped `CustomerRelationship` rows (`FATHER`, `MOTHER`, `SON`, `DAUGHTER`, `HUSBAND`, `WIFE`, `BROTHER`, `SISTER`, `GUARDIAN`, `DEPENDENT`, `OTHER` + `relationshipDescription`, `isPrimaryContact`, `isAuthorizedRepresentative`) alongside `Customer.careOfName` and optional `Customer.primaryAccountHolderId` in migration `0005_module04_family_co_relationships`.
  2. Enforce `customer_id <> related_customer_id` at both PostgreSQL (`CHECK` constraints) and service levels, block duplicate forward/inverse relationships (`409`), allow multi-parent/spouse/guardian graphs without artificial single-parent caps, and block nested/circular primary account holder chains (`max depth = 1`).
  3. Keep every family member as an independent `Customer` record with their own `CUS-xxxxxx` customer number so promoting a dependent to an independent account holder (`primaryAccountHolderId = null`) or deleting a relationship never deletes profiles or breaks history.
  4. Never infer legal guardianship from `careOfName` or kinship alone, and keep future transaction roles (`accountHolder` / `payer` / `orderingPerson` vs `wearer` / `beneficiary` vs `patient` vs `guardian`) strictly separate.
- **Consequences**: Search distinguishes primary account holders, family members, and independent customers seamlessly while keeping clinical prescriptions, purchases, and permissions strictly attributable to the right individual.


---

## ADR-0011: Organization-Wide Optical Product Catalogue with Type-Specific Specification Validation & Configurable GST/HSN
- **Status**: Accepted (Module 05)
- **Context**: Multi-branch optical businesses sell frames, ophthalmic lenses, contact lenses, sunglasses, reading glasses, solutions, and accessories across all branches under shared brand and SKU identities while sometimes applying branch-specific retail prices and Indian GST/HSN rules.
- **Decision**:
  - Model `ProductCategory`, `Manufacturer`, `Brand`, `Product`, and `ProductVariant` under `Organization`, using `BranchProductPrice` overrides indexed by `(branchId, variantId)` when a branch deviates from base variant pricing.
  - Validate optical `specifications` JSON strictly by `productType` in `@optica/validators`, mirroring key attributes into `ProductAttributeValue`.
  - Keep `hsnCode`, `gstRate`, `taxCategory`, and `isPriceTaxInclusive` optional and configurable without hardcoding statutory GST slabs.
- **Consequences**: Catalog updates propagate across all authorized branches immediately without duplicate SKUs, and downstream GST invoicing receives accurate configurable tax metadata.

---

## ADR-0012: Branch-Scoped Optical Inventory with PostgreSQL Row Locks, Immutable Movement Ledger, Weighted Average Cost Valuation, and Batch Expiry Safety
- **Status**: Accepted (Module 05)
- **Context**: Concurrent retail adjustments, inter-branch transfers, and future POS/GRN operations require strict race safety, exact valuation, batch expiry enforcement, and auditability across branches.
- **Decision**:
  - Funnel all stock mutations through `InventoryMovementService.applyStockMutation` inside PostgreSQL transactions using `INSERT ... ON CONFLICT DO NOTHING` followed by `SELECT ... FOR UPDATE` on `branch_inventories` and `inventory_batches`, paired with database `CHECK` constraints prohibiting negative quantities.
  - Compute Weighted Average Cost (`averageUnitCost`, `totalValuation`) with `Prisma.Decimal` on every inbound costed receipt/adjustment and record immutable `InventoryMovement` rows for every delta.
  - Reject saleable outbound issues or transfer submissions/dispatches referencing `EXPIRED` batches while permitting explicit `EXPIRY` write-offs, and enforce strict destination-branch authorization plus single-receipt limits on `StockTransfer`.
- **Consequences**: Inventory balances cannot drift under concurrent requests, expired consumables cannot leave via normal sales/transfers, and inter-branch movements stay reconciled between source and destination branches without distorting financial revenue.


---

## ADR-0013: Procurement-to-Inventory Strict Mutation Boundary & Configurable Self-Approval Policy
- **Status**: Accepted (Module 06)
- **Context**: In optical retail procurement, premature inventory updates on PO approval or retries of GRN acceptance/return dispatch corrupt stock counts and Weighted Average Cost valuation. Additionally, single-owner shops and multi-branch chains require different PO self-approval policies.
- **Decision**:
  - Prohibit direct updates to `BranchInventory` or `InventoryBatch` quantities in `ProcurementModule`; route all inward (`PURCHASE_RECEIPT`) and return (`PURCHASE_RETURN`) quantity mutations exclusively through `InventoryMovementService.applyStockMutation` inside `FOR UPDATE` row-locked transactions protected by GRN `idempotencyKey`.
  - Enforce `Organization.allowPoSelfApproval` (default `false`) explicitly in `PurchaseOrderApprovalService` and expose it in organization settings.
  - Isolate `SupplierInvoice` records from Accounting journals via a read-only `getAccountingIntegrationFeed` contract (`READY_FOR_POSTING`).
- **Consequences**: Stock quantities, WAC valuation, batches, and approval audit logs stay mathematically consistent under partial deliveries, rejections, damaged stock, packaging conversions, and retries.
