# OPTICA — Pilot Rollback & Recovery Procedure

1. **Pre-Release Snapshot**: Before deploying a new release or running `prisma migrate deploy`, take a full `pg_dump -Fc` backup of the production database.
2. **Application Rollback**: Re-deploy the previous Docker image / Git commit (`pnpm --filter api build && pnpm build:web`) and restart the API and Web services.
3. **Database Recovery**: Never run `prisma migrate reset` or drop production tables. If a migration fails or data corruption occurs, restore the pre-release `pg_dump` into a clean database and switch the connection string after verifying `SELECT count(*) FROM information_schema.tables WHERE table_schema='public';`.
4. **Accounting & Inventory Corrections**: Never delete posted vouchers or stock movements; use Voucher Reversal (`/organization/accounting/vouchers/:id`) and Stock Adjustments (`/organization/inventory/adjustments`).
