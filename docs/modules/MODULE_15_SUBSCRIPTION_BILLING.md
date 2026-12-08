# Module 15 — SaaS Subscription & Billing Management

## Overview
Module 15 implements OPTICA's commercial SaaS subscription, payment gateway abstraction, Indian GST invoicing, proration, renewals, refunds, and server-side usage limit enforcement across both the Platform Control Plane (`/api/v1/platform/subscriptions/*`, `/platform/subscriptions/*`) and Organization Owner Self-Service (`/api/v1/subscriptions/*`, `/organization/subscription/*`).

## Domain Separation
- Platform subscription billing (`SubscriptionInvoice`, `SubscriptionPayment`, `SubscriptionRefund`) is completely isolated from tenant optical-shop Module 10 `AccountingVoucher` records.
- Existing `SubscriptionPlan`, `Subscription`, and `ModuleActivation` models from Module 01 are extended in place without duplication.
