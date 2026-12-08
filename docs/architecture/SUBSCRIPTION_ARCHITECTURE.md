# Module 15 — Subscription & Billing Architecture Audit

## 1. Existing Models Audited (`apps/api/prisma/schema.prisma`)
- **`SubscriptionPlan` (`subscription_plans`)**: Already defines `code` (unique), `name`, `description`, `maxBranches`, `maxUsers`, `includedModules` (`String[]`), `monthlyPrice` (`Decimal(14,2)`), `annualPrice` (`Decimal(14,2)`), `currencyCode` (`INR`), `isActive`.
- **`Subscription` (`subscriptions`)**: Already defines 1:1 `organizationId` (`@unique`), `planId`, `status` (`TRIAL`, `ACTIVE`, `PAST_DUE`, `CANCELLED`, `EXPIRED`), `billingCycle` (`MONTHLY`, `ANNUAL`), `branchLimitOverride`, `startsAt`, `endsAt`, `trialEndsAt`.
- **`ModuleActivation` (`module_activations`)**: Hybrid per-organization module toggle (`organizationId`, `moduleKey`, `isEnabled`).
- **`PlatformModule` & `OrganizationModuleEntitlement` (Module 14)**: Platform-level module catalogue and platform override entitlements.
- **`PermissionResolverService` (`apps/api/src/core/permissions/permission-resolver.service.ts`)**: Computes effective organization module activation from `Subscription.status`, `SubscriptionPlan.includedModules`, `ModuleActivation`, and `OrganizationModuleEntitlement`.
- **`BranchesService` (`apps/api/src/core/branches/branches.service.ts`)**: Enforces `branchLimitOverride ?? plan.maxBranches` on branch creation.
- **`notification-crypto.util.ts`**: Provides AES-256-GCM encryption/decryption for third-party gateway credentials.

## 2. Architectural Decisions
1. **Zero Model Duplication**: Extend `SubscriptionPlan`, `Subscription`, and `SubscriptionStatus` in place rather than creating competing plan/subscription tables.
2. **Domain Separation**: Platform subscription invoices (`subscription_invoices`), payments (`subscription_payments`), refunds (`subscription_refunds`), and webhooks (`payment_webhook_events`) live strictly in the platform billing domain and never create vouchers in tenant Module 10 `accounting_vouchers`.
3. **Immutable Pricing & Invoices**: Introduce `SubscriptionPlanVersion` snapshots so plan price edits do not retroactively mutate active subscriptions or historical invoices.
4. **Entitlement Hierarchy**: Platform global availability -> Platform org entitlement -> Plan `includedModules` & `ModuleActivation` -> Employee role/permission authorization.
