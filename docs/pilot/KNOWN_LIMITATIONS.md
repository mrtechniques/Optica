# OPTICA — Known Limitations (Pilot Release)

1. **External Messaging Providers**: Email (`RESEND`/`SENDGRID`), SMS (`MSG91`/`TWILIO` + Indian DLT template IDs), and WhatsApp Business Cloud API (`WHATSAPP_CLOUD`) run in development mock mode (`isMockDelivery: true`) until live organization credentials are configured.
2. **Google OAuth**: Sign-in with Google remains inactive until `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `GOOGLE_REDIRECT_URI` are configured.
3. **Bulk Opening Stock & Opening Balances CSV UI**: Customers and Products have dedicated CSV import UIs (`/customers/import`, `/products/import`); opening stock and opening ledger balances are currently entered per item/ledger via UI or API (`POST /inventory/opening-stock`, `POST /accounting/opening-balances`).
4. **Live OCI Infrastructure**: `infrastructure/docker/` and `infrastructure/nginx/` templates exist; live cloud deployment, TLS termination, and scheduled cron backups must be provisioned before external pilot access.
