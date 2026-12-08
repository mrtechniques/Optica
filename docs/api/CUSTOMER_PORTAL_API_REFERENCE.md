# Customer Portal API Reference (`/api/v1/portal`)

- **Auth & Organizations**: `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `POST /auth/verify-email`, `POST /auth/forgot-password`, `POST /auth/reset-password`, `POST /auth/accept-invite`, `GET /organizations`, `POST /organizations/select`.
- **Dashboard, Profile & Family**: `GET /dashboard`, `GET /profile`, `PATCH /profile`, `GET /family`, `POST /family/requests`, `DELETE /family/:id`.
- **Clinical & Appointments**: `GET /prescriptions`, `GET /prescriptions/:id`, `GET /branches`, `GET /appointments`, `POST /appointments`, `GET /appointments/:id`, `POST /appointments/:id/cancel`, `POST /appointments/:id/reschedule`.
- **Orders, Financials & Documents**: `GET /orders`, `GET /orders/:id`, `GET /invoices`, `GET /invoices/:id`, `GET /payments`, `GET /documents/:id/access`.
- **Notifications & Support**: `GET /notifications`, `PATCH /notifications/:id/read`, `POST /notifications/read-all`, `GET /notification-preferences`, `PATCH /notification-preferences`, `GET /support`, `POST /support`, `GET /support/:id`, `POST /support/:id/messages`.
