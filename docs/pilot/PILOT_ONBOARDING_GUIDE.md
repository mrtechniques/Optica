# OPTICA — Pilot Onboarding Guide

## 1. Self-Service Business Registration
1. Open `/register` and create the **Owner** account, **Organization Name**, and primary **Branch Name** (`Main Branch`).
2. After registration, open `/organization/settings` to configure legal name, GSTIN, state, address, currency (`INR`), and timezone (`Asia/Kolkata`).

## 2. Branch & Staff Setup
1. Create additional branches at `/organization/branches/new` (if multi-branch).
2. Create custom job roles at `/organization/roles` (or use recommended templates: `MANAGER`, `OPTOMETRIST`, `RECEPTIONIST`, `ACCOUNTANT`, `STAFF`).
3. Invite staff via `/organization/employees/invite` and assign branch access.

## 3. Master Data & Opening Balances
1. **Customers**: Import existing customers via `/organization/customers/import` (CSV preview + duplicate detection + commit).
2. **Products**: Import optical frames, lenses, contact lenses, and accessories via `/organization/products/import`.
3. **Opening Stock**: Record opening stock quantities and unit costs via `/organization/inventory` (`POST /api/v1/inventory/opening-stock`).
4. **Accounting Setup**: Open `/organization/accounting`, click **Initialize Accounting**, and enter opening ledger balances under Fiscal Years / Opening Balances.
5. **Notifications**: Open `/organization/notifications`, click **Initialize Default Templates**, and configure provider credentials when ready for live delivery.
