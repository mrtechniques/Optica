# OPTICA — Opening Stock & Data Import Guide

## 1. Customer & Product CSV Imports
- **Customers**: Navigate to `/organization/customers/import`. Upload CSV, inspect duplicate phone/email warnings in Preview, and commit transactionally.
- **Products**: Navigate to `/organization/products/import`. Upload CSV with `productCode`, `name`, `productType`, `hsnCode`, `gstRate`, `sku`, `sellingPrice`, `purchaseCost`.

## 2. Opening Stock Entry
1. Ensure products and variants exist in `/organization/products`.
2. Record opening stock per branch & variant via `/organization/inventory` (`POST /api/v1/inventory/opening-stock` with `variantId`, `quantity`, `unitCost`, and optional `batchNumber`/`expiryDate` for contact lenses).
3. Verify total valuation at `/organization/inventory/valuation` before opening live POS billing.
