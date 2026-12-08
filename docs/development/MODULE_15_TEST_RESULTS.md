# Module 15 Test Results

- **API Unit Tests** (`pnpm --filter ./apps/api test`): **32/32 suites passed (100/100 tests)** including `subscriptions-engine.spec.ts` (proration, intra/inter-state GST, HMAC signature verification).
- **Module 15 E2E Financial Integrity Suite** (`test/subscriptions.e2e-spec.ts` on `Optica_test`): **3/3 E2E tests passed** covering tenant isolation, `PLATFORM_VIEWER` 403 enforcement, checkout order creation, forged frontend signature rejection (401), invalid webhook rejection (401), signed webhook capture + idempotent duplicate ignore, zero leakage into tenant `accounting_vouchers`, double-renewal prevention (409), refund bounds (400) + approval, and cancelled subscription renewal blocking (409).
- **Web Lint, Typecheck & Production Build**: `eslint` (0 errors), `next typegen && tsc --noEmit` (0 errors), `next build` (**180/180 routes**).
