# Module 17 API Reference

## Staff Endpoints (`/api/v1/marketing`)
- `GET /dashboard`
- `GET /loyalty/program`, `PUT /loyalty/program`
- `GET /loyalty/accounts`, `GET /loyalty/accounts/:id`, `GET /loyalty/accounts/:id/reconcile`, `GET /loyalty/transactions`
- `POST /loyalty/adjust`, `POST /loyalty/reserve`, `POST /loyalty/reservations/:id/consume`, `POST /loyalty/reservations/:id/release`, `POST /loyalty/expire`
- `GET /tiers`, `POST /tiers`, `GET /rewards`, `POST /rewards`, `POST /rewards/:id/redeem`
- `GET /coupons`, `POST /coupons`, `POST /coupons/validate`
- `GET /referrals/program`, `PUT /referrals/program`, `GET /referrals`, `POST /referrals`, `POST /referrals/:id/qualify`
- `GET /segments`, `POST /segments`
- `GET /campaigns`, `GET /campaigns/:id`, `POST /campaigns`, `POST /campaigns/:id/approve`, `POST /campaigns/:id/execute`

## Customer Portal Loyalty Endpoints (`/api/v1/portal/loyalty`)
- `GET /`, `GET /points`, `GET /rewards`, `POST /rewards/:id/redeem`, `GET /coupons`, `GET /referrals`
