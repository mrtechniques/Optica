# Immutable Loyalty Ledger Design (Module 17)

- **Append-Only Ledger (`loyalty_ledger_entries`)**: Posted ledger rows are never updated or deleted. Corrections and return reversals post compensating `REFUND_REVERSAL`, `MANUAL_CREDIT`, or `MANUAL_DEBIT` rows with `reversalOfEntryId`.
- **Concurrency & Idempotency**: Every `postEntryInTx` acquires `SELECT id FROM loyalty_accounts WHERE id = $1 FOR UPDATE` inside `prisma.$transaction`, enforces unique `idempotencyKey`, prevents negative balances on redemptions, and records explicit `pointsDebt` on return reversals when points were already spent.
- **Reconciliation**: `LoyaltyLedgerService.reconcileAccount()` verifies `SUM(pointsCredited) - SUM(pointsDebited) === (pointsBalance - pointsDebt)`.
