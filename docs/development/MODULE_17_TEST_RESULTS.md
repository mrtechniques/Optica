# Module 17 Test Results

- **API Unit Tests** (`pnpm --filter ./apps/api test`): **34/34 suites passed (104/104 tests)** including `marketing-loyalty-engine.spec.ts`.
- **Module 17 E2E Suite** (`test/marketing-loyalty.e2e-spec.ts` on `Optica_test`): **3/3 E2E tests passed** covering programme configuration, idempotent earning, partial return reversal, ledger reconciliation (`isConsistent: true`), Org B isolation (`404`), reservation/consumption, portal reward redemption, coupon validation, referral fraud controls, consent-filtered campaign execution via Module 11, and staff/portal token separation (`401`).
- **Web Lint & Typecheck**: `eslint` (0 errors), `next typegen && tsc --noEmit` (0 errors).
