# Loyalty Earning & Redemption Rules

- **Earning (`LoyaltyProgramService`)**: Configurable `spendPerPoint`, `pointsPerUnit`, `minPurchaseAmount`, `maxPointsPerTx`, `expiryDays`, `earningBasis`, `eligibleBranchIds`, `eligibleCategories`, and `LoyaltyTier.earningMultiplier`.
- **Redemption (`reservePointsForCheckout` -> `consumeReservation` / `releaseReservation`)**: Server-side `Prisma.Decimal` calculation enforcing `minRedemptionPoints`, `maxRedemptionPercent`, and concurrent reservation locking.
- **POS & Tax Order**: Product discounts -> Coupon discount -> Loyalty redemption -> Module 07 GST calculation.
- **Accounting Isolation**: Outstanding loyalty points are displayed as an operational liability estimate (`estimatedOperationalLiability`) and never auto-post to Module 10 `AccountingVoucher`.
