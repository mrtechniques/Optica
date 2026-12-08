# Pricing, Proration & Entitlement Rules

- **Immutable Plan Snapshots**: Every plan creation/update writes a `SubscriptionPlanVersion` record so historical billing and active subscriptions are unaffected by future price edits.
- **Proration (`proration.util.ts`)**: Uses `Prisma.Decimal` (no JS floating point). Unused credit = `round2(currentPrice * remainingDays / totalDays)` where `remainingDays = ceil((periodEnd - now) / 1d)`. Net taxable charge = `max(0, targetPrice - unusedCredit)`.
- **Entitlement Hierarchy**:
  1. `PlatformModule.isActiveGlobally`
  2. `OrganizationModuleEntitlement` (Platform override)
  3. `SubscriptionPlan.includedModules` & `ModuleActivation`
  4. Employee RBAC (`PermissionsGuard`)
- **Limit Enforcement (`SubscriptionLimitsService`)**: Server-side transaction-safe checks for `maxBranches` and `maxUsers`, preserving existing tenant data on downgrade while blocking net-new creations over limit.
