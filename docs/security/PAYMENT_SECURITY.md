# Payment Security (Module 15)

- **Zero Card/CVV Storage**: OPTICA never accepts or stores raw card numbers or CVVs.
- **Credential Encryption**: Gateway API keys/secrets in `PaymentProviderConfiguration.encryptedCredentials` are encrypted at rest using AES-256-GCM (`notification-crypto.util.ts`) and never returned in decrypted form by any API endpoint.
- **Backend Verification & Webhook Idempotency**:
  - Frontend payment claims (`POST /subscriptions/verify-payment`) require HMAC-SHA256 signature verification against stored gateway secrets.
  - Webhooks (`POST /subscriptions/webhooks/:gateway`) verify provider signatures using timing-safe comparison and enforce `(gateway, providerEventId)` uniqueness in `payment_webhook_events` to prevent replay/duplicate activation.
