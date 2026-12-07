# OPTICA — Pilot Acceptance Tests

| # | Acceptance Scenario | Verification Method | Result |
| --- | --- | --- | --- |
| 1 | Self-service Organization & Owner onboarding | Live Browser UAT (`/register` -> `/organization`) | **PASS** |
| 2 | Accounting initialization, balanced voucher posting & Trial Balance | Live Browser UAT + `accounting.e2e-spec.ts` | **PASS** |
| 3 | Retail POS sale -> Invoice -> Payment -> Accounting -> Analytics consistency | `phase13-workflows.e2e-spec.ts` on `Optica_test` | **PASS** |
| 4 | Inter-branch stock transfer without accounting revenue/expense distortion | `phase13-workflows.e2e-spec.ts` + `catalog-inventory.e2e-spec.ts` | **PASS** |
| 5 | Clinic appointment, refraction, Rx & privacy isolation | `clinic.e2e-spec.ts` on `Optica_test` | **PASS** |
| 6 | Spectacle order, frame reservation, lab dispatch, QC, assembly & delivery | `spectacle-orders.e2e-spec.ts` on `Optica_test` | **PASS** |
| 7 | Notifications templates, inbox, mock dispatch & webhook HMAC verification | Live Browser UAT + `notifications.e2e-spec.ts` | **PASS** |
| 8 | Pilot Operations Monitor & Analytics Custom Report Builder | `analytics.e2e-spec.ts` + Live Browser UAT | **PASS** |
