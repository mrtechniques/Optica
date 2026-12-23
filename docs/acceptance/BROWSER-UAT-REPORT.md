# OPTICA — Browser User Acceptance Testing (UAT) Report

**Date:** 2026-12-23  
**Status:** **PENDING MANUAL EXECUTION** (User elected to execute browser UAT manually)

---

## Manual Browser UAT Checklist

Run against `http://localhost:3000` (API `http://localhost:4000/api/v1`):

1. **Auth & Onboarding:** `/register` -> create test organization -> verify `/organization` dashboard loads and persists after reload.
2. **Customers & Clinic:** `/organization/customers/new` -> create customer -> `/organization/clinic/appointments` & `/organization/clinic/prescriptions`.
3. **Products, Inventory & Procurement:** `/organization/products/new`, `/organization/inventory/stock`, `/organization/procurement/purchase-orders`.
4. **POS, Split Payments & Credit:** `/organization/pos` -> test split payment (`UPI + CASH` with tendered/change), additional charge, and credit sale -> `/organization/sales/credit` -> collect partial credit payment.
5. **Accounting, Petty Cash & Expenses:** `/organization/accounting/petty-cash` -> create fund, expense, replenish, reconcile; `/organization/accounting/expenses` -> submit, approve, pay & post; verify `/organization/accounting/reports/trial-balance` is balanced.
6. **Analytics & Exports:** `/organization/analytics/staff` & `/organization/analytics/sales` -> test presets, custom date range, search, drill-down, and CSV/XLSX/PDF/JSON exports.
7. **Documents & Data Management:** `/organization/documents` & `/organization/data-management`.
8. **Customer Portal & Super Admin:** `/portal/login` and `/platform/login` -> verify isolated authentication and dashboards.
