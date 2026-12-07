# OPTICA — Module 12: Reports & Analytics

## Overview
Module 12 implements an enterprise, read-only business intelligence and reporting layer consolidating data from Modules 04–11 without duplicating operational source-of-truth records.

## Data Sources & Methodology
```mermaid
flowchart LR
  M04["Module 04/04.1 CRM"] --> ANA["AnalyticsModule (/api/v1/analytics)"]
  M05["Module 05 Inventory"] --> ANA
  M06["Module 06 Procurement"] --> ANA
  M07["Module 07 Sales & POS"] --> ANA
  M08["Module 08 Clinic (Aggregates Only)"] --> ANA
  M09["Module 09 Spectacle Orders & Labs"] --> ANA
  M10["Module 10 Posted Accounting"] --> ANA
  ANA --> EXP["CSV / XLSX / PDF Exports"]
  ANA --> M11["Module 11 Scheduled Report Delivery"]
```

- **Financial Truth**: All revenue, expense, net profit, GST, cash flow, receivables, and payables metrics derive strictly from Module 10 (`ReportsService` & `GstService` over `POSTED` vouchers).
- **Inventory Valuation & Ageing**: Uses Module 05 `BranchInventory` (`WEIGHTED_AVERAGE_COST`) and `lastMovementAt`/`createdAt` for ageing buckets (`0–30`, `31–60`, `61–90`, `91–180`, `181–365`, `365+` days).
- **Clinical Privacy**: Clinic analytics expose only aggregate appointment/encounter counts; prescription parameters and medical history are excluded.
- **Controlled Report Builder**: `ReportBuilderService` validates selected columns against a strict per-category allowlist (`ALLOWED_COLUMNS_BY_CATEGORY`), preventing arbitrary SQL execution.

## Database Schema (`0013_module12_reports_analytics`)
- `SavedReport` & `SavedReportExecution`: Organization- and user-scoped saved report configurations with execution history.
- `ReportExportJob`: Formula-safe CSV, tab-delimited XLSX, and `%PDF-1.4` export artifacts.
- `ScheduledReport`: Recurring `DAILY`/`WEEKLY`/`MONTHLY` report schedules with pause/resume and Module 11 Notifications delivery.

## Caching & Security
- `AnalyticsCacheService`: Bounded 60-second TTL cache keyed by `organizationId`, `reportKey`, `branchScope`, `fromIso`, `toIso`, and `scopeFlag` (`analytics.view_sensitive_financial_metrics`), preventing cross-tenant or cross-permission leakage.
- Granular `analytics.*` permissions (`19` permissions) enforce branch and sensitivity boundaries.
