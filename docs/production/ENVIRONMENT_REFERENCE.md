# OPTICA — Environment Reference

## Backend (`apps/api/.env`)
| Variable | Required in Production | Notes |
| --- | --- | --- |
| `NODE_ENV` | Yes (`production`) | Disables Swagger by default; enables `COOKIE_SECURE` & `HSTS`. |
| `DATABASE_URL` | Yes | PostgreSQL 18 connection string (least-privilege app role). |
| `REDIS_URL` | Recommended | Redis connection string (`redis://...`). |
| `JWT_ACCESS_SECRET` | Yes (min 16 chars) | Also used as key material for AES-256-GCM provider credential encryption. |
| `JWT_REFRESH_SECRET` | Yes (min 16 chars) | Separate secret for refresh token signing. |
| `CORS_ORIGINS` | Yes | Comma-separated allowed frontend origins (e.g. `https://app.optica.in`). |
| `APP_WEB_URL` | Yes | Public web URL for email/invite/reset links. |
| `SWAGGER_ENABLED` | Optional (`false`) | Keep `false` in production. |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` / `GOOGLE_REDIRECT_URI` | Optional | Required only if Google OAuth login is enabled. |

## Frontend (`apps/web/.env`)
| Variable | Required in Production | Notes |
| --- | --- | --- |
| `NEXT_PUBLIC_API_URL` | Yes | Public API base URL ending in `/api/v1`. |
