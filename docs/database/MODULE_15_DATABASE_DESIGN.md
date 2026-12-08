# Module 15 Database Design (`0015_module15_subscription_billing`)

- **Extended Enum**: `SubscriptionStatus` (+ `PENDING`, `GRACE_PERIOD`, `SUSPENDED`).
- **New Enums**: `PaymentGatewayType` (`MOCK_SANDBOX`, `RAZORPAY`, `CASHFREE`), `SubscriptionPaymentStatus`, `SubscriptionInvoiceStatus`, `SubscriptionRefundStatus`.
- **Extended Models**: `SubscriptionPlan` (added `maxStorageMb`, `monthlyTransactionLimit`, `trialDays`, `displayOrder`, `isPublic`, `isCustom`, `features`) and `Subscription` (added `planVersionId`, `userLimitOverride`, `autoRenew`, `cancelAtPeriodEnd`, `cancelledAt`, `cancellationReason`, `graceEndsAt`, `currentPeriodStart`, `currentPeriodEnd`, `nextBillingDate`, billing contact & GSTIN/state fields).
- **New Tables**: `subscription_plan_versions`, `subscription_history`, `subscription_billing_configs`, `payment_provider_configurations`, `subscription_invoices`, `subscription_invoice_lines`, `subscription_payments`, `payment_webhook_events`, `subscription_refunds`, `subscription_usage_snapshots`.
