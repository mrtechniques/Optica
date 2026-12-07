# OPTICA — Production Readiness Checklist

- [x] **Modules 00–12 Implemented**: All 13 modules (`00` through `12`) implemented, migrated (`0001`–`0013`), and documented.
- [x] **Database Migrations**: `prisma migrate status` up to date on `Optica` and `Optica_test` (`13` migrations).
- [x] **Unit & E2E Tests**: `30/30` API unit test suites (`93/93` tests) and `14/14` PostgreSQL E2E suites (`16/16` tests including `phase13-workflows.e2e-spec.ts`) verified on `Optica_test`.
- [x] **Builds & Lint**: `api lint`, `api typecheck`, `api build`, `web lint` (`0` errors, `0` warnings), `web typecheck`, and `build:web` (`149/149` routes) verified.
- [x] **Live Browser UAT**: Interactive Chromium UAT passed on `http://localhost:3000` across Registration, Accounting setup/posting/Trial Balance, Notifications setup/mock dispatch/inbox/templates, and Analytics Executive/Finance/Custom Report Builder (`0` console errors).
- [x] **Backup & Restore**: `pg_dump` + `psql` verified against disposable database `optica_backup_verify` (`135` public tables restored cleanly).
- [ ] **External Provider Credentials (Manual Pre-Launch Step)**: Configure production `GOOGLE_CLIENT_ID`/`SECRET` (if OAuth enabled) and live Resend/SendGrid/MSG91/Twilio/WhatsApp Business credentials + Indian DLT template IDs before enabling live customer messaging.

**Overall Assessment**: **READY WITH LIMITATIONS** (all application, security, database, build, and UAT checks pass; live external OAuth/SMS/Email/WhatsApp vendor credentials remain to be configured in the target production environment).
