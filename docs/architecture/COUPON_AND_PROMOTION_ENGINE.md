# Coupon & Promotion Engine

- **Supported Discount Types**: `PERCENTAGE`, `FIXED_AMOUNT`, `FRAME_DISCOUNT`, `LENS_DISCOUNT`, `CONTACT_LENS_DISCOUNT`, `ACCESSORY_DISCOUNT`.
- **Validation (`MarketingCouponsReferralsService.validateCoupon`)**: Verifies active status, start/expiry dates, branch eligibility, `minPurchaseAmount`, `totalUsageLimit`, and `perCustomerLimit` without reserving prematurely.
- **Atomic Redemption**: `redeemCoupon` locks the coupon row (`FOR UPDATE`) and writes an idempotent `MarketingCouponRedemption`.
