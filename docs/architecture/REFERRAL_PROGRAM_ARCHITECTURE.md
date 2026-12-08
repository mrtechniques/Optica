# Referral Program Architecture

- **Fraud Controls (`MarketingCouponsReferralsService`)**: Blocks self-referrals (`referrerCustomerId === referredCustomerId`), duplicate referrals, circular referrals, expired referrals, and enforces `maxReferralsPerUser`.
- **Qualification**: `qualifyAndRewardReferral` verifies `minQualifyingSpend` on `qualifyingSaleId` and posts idempotent `REFERRAL_REWARD` entries (`ref_referrer_<id>`, `ref_referred_<id>`) into `LoyaltyLedgerEntry`.
