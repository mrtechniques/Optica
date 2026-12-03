# Module Dependencies — OPTICA

## Hybrid Activation Model

Module access is evaluated in three layers (all enforced on the backend):

1. **Platform Level**: Super Admin enables/disables modules available to a tenant plan.
2. **Organization Level**: Business Owner activates permitted modules for their organization.
3. **User Level**: Role permissions control granular actions within active modules.

## Dependency Graph

- **Core Foundation (`auth`, `organizations`, `branches`, `users`, `roles`, `permissions`, `audit`)**: Required by all business modules. Module 01 (`Verified`) establishes the database tables, authentication, session management, centralized tenant/branch context resolver, and 5-stage guard pipeline (`JwtAuthGuard -> OrganizationContextGuard -> BranchContextGuard -> ModuleActivationGuard -> PermissionsGuard`). Module 02 (`Verified`) delivers organization profile & GST/non-GST settings, multi-branch CRUD & lifecycle, branch manager assignment, multi-branch employee allocation (`UserBranch`), subscription-driven branch quotas, and secure branch switching. Module 03 (`Verified`) delivers the central granular permission catalogue (`60` keys), two-level custom role management (`ORGANIZATION` and `BRANCH` scopes), multi-role & per-branch role assignments, delegation-scope anti-escalation checks, `PermissionResolverService`, employee directory & lifecycle controls (suspend/reactivate/deactivate with session revocation), and RBAC management UI.
- **Dashboard (`dashboard`)**: Adapts to whichever modules are active and permitted.
- **Customers (`customers`)**: Depends on Core. Module 04 (`Verified`) delivers organization-wide customer identities (`CUS-xxxxxx`), family relationships (`CustomerRelationship`), C/O & primary account holder tracking, duplicate detection, server-side search across contact/C/O/family names, contacts, addresses, tags, internal notes, branch-aware interaction timeline, consent preferences + audit history, CSV preview/import/export, transactional merge, and CRM pages under `/organization/customers*`. Downstream `sales`, `clinic`, `orders`, and `customer_portal` consume distinct identity references (account holder/payer vs wearer/beneficiary vs patient vs guardian) without merging clinical patient records into CRM tables.
- **Catalog (`catalog`)**: Depends on Core. Module 05 (`Verified`) delivers organization-wide optical products, type-specific validated specs, multi-variant SKUs, hierarchical categories, brands, manufacturers, configurable GST/HSN metadata, branch pricing overrides, and CSV import/export.
- **Inventory (`inventory`)**: Depends on `catalog`, `branches`. Module 05 (`Verified`) delivers branch-scoped `BranchInventory` with row-level `FOR UPDATE` locking, non-negative stock constraints, immutable `InventoryMovement` ledger, Weighted Average Cost valuation, batch/expiry controls, adjustments, and multi-branch `StockTransfer` workflows. Downstream `purchases`, `sales`, `orders`, and `accounting` must invoke `InventoryMovementService` inside transactions rather than mutating balances directly.
- **Sales & POS (`sales`)**: Depends on `customers`, `catalog`, `branches`. Integrates with `inventory`, `accounting`, `orders`.
- **Clinic (`clinic`)**: Depends on `customers`, `branches`.
- **Orders & Laboratories (`orders`, `laboratories`)**: Depends on `customers`, `catalog`, `sales`. Integrates with `clinic`, `inventory`, `notifications`.
- **Purchases & Suppliers (`purchases`, `suppliers`)**: Depends on `catalog`, `branches`. Integrates with `inventory`, `accounting`.
- **Accounting & Finance (`accounting`)**: Depends on Core (`organizations`, `branches`). Integrates via controlled posting interfaces with `sales`, `purchases`, `inventory`, `hr`.
- **HR & Payroll (`hr`)**: Depends on Core (`users`, `branches`). Integrates with `accounting`.
- **Reports & Analytics (`reports`)**: Reads across active modules based on user permissions.
- **Customer Portal (`customer_portal`)**: Depends on `customers`, `clinic`, `orders`, `sales`.
- **Notifications (`notifications`)**: Depends on Core. Integrates with `orders`, `inventory`, `sales`, `clinic`.
- **Suppliers & Procurement (`suppliers`, `purchases`)**: Depends on Core, `catalog`, and `inventory`. Module 06 (`Verified`) delivers organization-wide suppliers, contacts, addresses, packaging-aware product SKU mappings, branch-scoped Purchase Orders with configurable self-approval & approval history, Goods Received Notes (GRN) integrated atomically with `InventoryMovementService` (`PURCHASE_RECEIPT`), Purchase Returns (`PURCHASE_RETURN`), Supplier Invoice records, and read-only payables feed for future `accounting`.
