# Module 17 — Marketing & Loyalty Architecture Audit

## 1. Existing Infrastructure Reused
- **Customer & Family (Modules 04 / 04.1)**: `Customer`, `CustomerConsent` (`marketingConsentStatus`, `smsMarketing`, `emailMarketing`, `whatsappMarketing`), `CustomerRelationship`. Loyalty accounts bind strictly per `(organizationId, customerId)`.
- **Sales, POS & Returns (Module 07)**: `SalesService.checkoutSale()`, `SalesReturnsService`, `Sale`, `SalesInvoice`, and `SalePayment`. Loyalty earning/redemption and coupon validation integrate with `Sale` checkout/return lifecycles without modifying posted Module 10 `AccountingVoucher` records.
- **Notifications (Module 11)**: `NotificationDispatcherService.sendNotification()` handles multi-channel campaign delivery (`IN_APP`, `EMAIL`, `SMS`, `WHATSAPP`), consent, suppression, idempotency, and retries.
- **Customer Portal (Module 16)**: `CustomerPortalAuthGuard`, `CustomerPortalPermissionsGuard`, and `/portal/*` UI extend cleanly to `/portal/loyalty/*`.
- **RBAC (`@optica/shared`)**: `OPTICA_PERMISSIONS` + `PermissionsGuard` enforce `marketing.*` staff permissions.

## 2. Proposed Database Design (`0017_module17_marketing_loyalty`)
- `LoyaltyProgram` + `LoyaltyProgramVersion` (immutable rule snapshots per version)
- `LoyaltyTier` + `LoyaltyTierHistory`
- `LoyaltyAccount` (`pointsBalance`, `lifetimeEarned`, `lifetimeRedeemed` — cached projection reconciled against ledger)
- `LoyaltyLedgerEntry` (append-only immutable ledger with `idempotencyKey`, `pointsCredited`, `pointsDebited`, `expiresAt`, `reversalOfEntryId`)
- `LoyaltyPointReservation` (atomic POS checkout reservation -> `CONSUMED` or `RELEASED`)
- `LoyaltyReward` + `LoyaltyRewardRedemption` (unique reward claim code)
- `MarketingCoupon` + `MarketingCouponRedemption`
- `ReferralProgram` + `CustomerReferral` (anti-self-referral, anti-duplicate, qualifying sale verification)
- `CustomerSegment` (predefined validated JSON filter criteria — zero arbitrary SQL)
- `MarketingCampaign` + `MarketingCampaignApproval` + `MarketingCampaignRecipient`
- `MarketingAttribution`

## 3. POS & Tax Calculation Order
1. Product-level discounts
2. Validated `MarketingCoupon` discount
3. `LoyaltyPointReservation` monetary redemption (computed strictly server-side using `Prisma.Decimal`)
4. Module 07 GST calculation & `SalesInvoice` snapshot
- Earning triggers on `COMPLETED` sales via idempotency key `earn_sale_<saleId>`. Full/partial returns post compensating `REFUND_REVERSAL` entries without mutating historical ledger rows or posted accounting vouchers.

## 4. Ledger Consistency Strategy
- All ledger mutations run inside `prisma.$transaction` with `FOR UPDATE` row locking on `LoyaltyAccount`.
- Cached `pointsBalance` is strictly a projection; `LoyaltyReconciliationService` verifies `SUM(pointsCredited) - SUM(pointsDebited) === pointsBalance`.
