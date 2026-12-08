# Subscription & Billing API Reference

## Tenant Endpoints (`/api/v1/subscriptions`)
- `GET /plans`, `GET /me`, `GET /history`
- `POST /preview-change`, `POST /checkout`, `POST /verify-payment`
- `POST /cancel`, `PATCH /billing-details`
- `GET /invoices`, `GET /invoices/:invoiceId`, `GET /invoices/:invoiceId/print`, `GET /payments`
- `POST /webhooks/:gateway` (`@Public()`, HMAC signature verified)

## Platform Endpoints (`/api/v1/platform/subscriptions`)
- `GET /dashboard`, `GET /list`
- `GET /plans`, `GET /plans/:id`, `POST /plans`, `PATCH /plans/:id`
- `POST /organizations/:organizationId/extend-trial`, `POST /organizations/:organizationId/renew`
- `GET /invoices`, `GET /payments`, `GET /refunds`, `POST /refunds`, `POST /refunds/:id/approve`
- `GET /settings`, `PATCH /settings`, `POST /providers`
