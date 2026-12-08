# Payment Gateway Setup

- **Adapters (`PaymentGatewayRegistry`)**: `MOCK_SANDBOX` (isolated local/test adapter), `RAZORPAY`, and `CASHFREE`.
- **Configuration**: Store gateway credentials encrypted via `POST /api/v1/platform/subscriptions/providers` and select the active gateway via `PATCH /api/v1/platform/subscriptions/settings`.
- **Production Readiness Note**: `MOCK_SANDBOX` is for development/E2E verification only. Live Razorpay/Cashfree processing requires real merchant sandbox/production API keys and webhook secrets configured in `PaymentProviderConfiguration` and verified against live provider test environments before going live.
