# OPTICA — Module 11: Notifications & Communication

## Overview
Module 11 implements a centralized, multi-tenant, multi-branch Notifications & Communication engine for OPTICA across **In-App**, **Email**, **SMS**, and **WhatsApp Business** channels, with template versioning & approval, customer consent & suppression enforcement, encrypted provider credentials, database-backed scheduling & retries, and HMAC-signed webhook ingestion.

## Architecture & Flow
```mermaid
flowchart LR
  M["OPTICA Modules (04-10) / API"] --> NS["NotificationsService / Dispatcher"]
  NS --> EL["Consent, Suppression & Preference Check"]
  EL -->|Suppressed| SUP["Status: SUPPRESSED"]
  EL -->|Allowed| TPL["Safe Template Renderer ({{var}} + HTML escape)"]
  TPL --> Q["Notification (QUEUED)"]
  Q --> PROV["Provider Adapter (In-App / Mock / Resend / MSG91 / WhatsApp)"]
  PROV -->|Success| SENT["SENT / DELIVERED + Attempt Log"]
  PROV -->|Temp Fail| RET["RETRY_PENDING (Exp. Backoff)"]
  PROV -->|Perm Fail| FAIL["FAILED (Terminal)"]
  WH["Provider Webhook (HMAC-SHA256 + Replay Guard)"] --> SENT
```

## Database Schema (`0012_module11_notifications_communication`)
- `NotificationTemplate` & `NotificationTemplateVersion`: Versioned, approval-controlled templates (`DRAFT`, `PENDING`, `APPROVED`, `REJECTED`) with DLT template ID and WhatsApp template name metadata.
- `Notification` & `NotificationAttempt`: Immutable delivery history with recipient contact snapshots, idempotency keys, retry counts, backoff timestamps (`nextRetryAt`), and per-attempt provider logs.
- `NotificationPreference` & `NotificationSuppression`: Per-user channel/category preferences and organization-level opt-out/bounce suppression list.
- `NotificationProviderConfig`: AES-256-GCM encrypted provider credentials (`encryptedCredentials`), hashed webhook secrets (`webhookSecretHash`), and connectivity test tracking.
- `NotificationAutomationRule` & `NotificationSchedule`: Event-to-channel mappings and timezone-aware (`Organization.timezone`) scheduled reminders with entity cancellation support.
- `NotificationWebhookEvent`: Replay-protected webhook audit log (`@@unique([providerAdapter, providerEventId])`).

## Security & Privacy
- **Credential Encryption**: Provider API keys are encrypted at rest with AES-256-GCM (`notification-crypto.util.ts`) and never returned by API endpoints.
- **Consent & Opt-Out**: `NotificationPreferencesService` enforces `CustomerConsent.marketingConsentStatus` (`MARKETING` requires `OPTED_IN`) and `NotificationSuppression`.
- **Safe Templates**: `renderSafeTemplate` rejects arbitrary expressions (`{{...}}` restricted to `[a-zA-Z0-9_]+`) and HTML-escapes values for Email.
- **Webhook Security**: `POST /api/v1/notifications/webhooks/:adapterType` verifies `x-optica-signature` via `crypto.timingSafeEqual` and prevents replay attacks via `providerEventId`.

## Provider Setup & Known Limitations
- Development mock adapters (`MOCK_EMAIL`, `MOCK_SMS`, `MOCK_WHATSAPP`) are active by default when live provider credentials are not configured; mock deliveries are explicitly flagged (`isMockDelivery: true`).
- Live delivery via `RESEND`, `SENDGRID`, `MSG91`, `TWILIO`, or `WHATSAPP_CLOUD` requires configuring organization provider credentials (and Indian DLT template IDs for SMS / approved Meta templates for WhatsApp).

