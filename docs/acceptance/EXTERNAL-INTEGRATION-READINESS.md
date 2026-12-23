# OPTICA — External Integration Readiness Matrix

**Date:** 2026-12-23

| Integration | Current Status | Verification / Notes |
|---|---|---|
| **PostgreSQL 18.4** | **CONFIGURED & VERIFIED** | Connected on `localhost:5432` (`Optica` & `Optica_test`); 38 migrations up to date |
| **Redis (BullMQ)** | **VERIFIED IN TEST / LOCAL** | Authenticated Redis container (`optica-m19-redis-test` on `127.0.0.1:6380`) verified; production Redis URL required at deploy |
| **ClamAV** | **VERIFIED IN TEST / LOCAL** | `ClamavScannerAdapter` verified against `optica-m19-clamav-test` (`127.0.0.1:3310`); production daemon required at deploy |
| **LocalStorageProvider** | **CONFIGURED & VERIFIED** | Verified across Module 19 upload/version/purge/reconciliation E2E tests |
| **OCI Object Storage (S3 API)** | **NOT CONFIGURED / UNVERIFIED LIVE** | `S3StorageProvider` hardened for OCI `ContentLength` & `DOCUMENT_S3_REQUEST_TIMEOUT_MS`; live OCI bucket credentials & testing pending |
| **Google OAuth** | **NOT CONFIGURED** | Production `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` / redirect URI required |
| **Razorpay** | **NOT CONFIGURED** | Live keys & production webhook signature verification pending |
| **Cashfree** | **NOT CONFIGURED** | Live keys & production webhook signature verification pending |
| **SMS (Indian DLT)** | **NOT CONFIGURED** | Mock/internal dispatch only; DLT-registered sender/template IDs & gateway keys required |
| **WhatsApp Business API** | **NOT CONFIGURED** | Mock/internal dispatch only; Meta/BSP approval & credentials required |
| **Email (SMTP / Provider)** | **NOT CONFIGURED** | Mock/internal dispatch only; production SMTP/SES/Postmark credentials required |
| **Automated Database Backups** | **NOT CONFIGURED** | Explicitly reported as `NOT_CONFIGURED` in `/platform/system-health` |
