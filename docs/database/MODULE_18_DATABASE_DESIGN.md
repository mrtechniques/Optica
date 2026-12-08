# Module 18 Database Design

Migration: `apps/api/prisma/migrations/0018_module18_advanced_optical_tools/`

## New Tables
1. **`optical_formula_versions`** (`OpticalFormulaVersion`): Versioned formula catalogue (`formulaKey`, `version`, `title`, `expression`, `isActive`).
2. **`optical_calculation_records`** (`OpticalCalculationRecord`): Tenant-scoped persisted calculation snapshots (`organizationId`, `branchId`, `calculationType`, `formulaVersionId`, `inputSnapshot`, `outputSnapshot`, optional `patientId`, `customerId`, `prescriptionId`, `spectacleOrderId`, `createdById`).
3. **`optical_reference_entries`** (`OpticalReferenceEntry`): Seeded optical reference library entries (`key`, `category`, `title`, `summary`, `formulaText`).
