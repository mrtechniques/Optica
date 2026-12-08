-- CreateEnum
CREATE TYPE "LoyaltyLedgerType" AS ENUM ('PURCHASE_EARNED', 'REDEMPTION', 'REFUND_REVERSAL', 'CANCELLATION_REVERSAL', 'MANUAL_CREDIT', 'MANUAL_DEBIT', 'REFERRAL_REWARD', 'BIRTHDAY_REWARD', 'ANNIVERSARY_REWARD', 'PROMOTIONAL_BONUS', 'EXPIRY', 'ADMIN_ADJUSTMENT', 'REDEMPTION_REVERSAL');

-- CreateEnum
CREATE TYPE "LoyaltyReservationStatus" AS ENUM ('RESERVED', 'CONSUMED', 'RELEASED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "CouponDiscountType" AS ENUM ('PERCENTAGE', 'FIXED_AMOUNT', 'FRAME_DISCOUNT', 'LENS_DISCOUNT', 'CONTACT_LENS_DISCOUNT', 'ACCESSORY_DISCOUNT');

-- CreateEnum
CREATE TYPE "ReferralStatus" AS ENUM ('PENDING', 'QUALIFIED', 'REWARDED', 'REJECTED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "MarketingCampaignType" AS ENUM ('PROMOTIONAL', 'LOYALTY', 'BIRTHDAY', 'ANNIVERSARY', 'REFERRAL', 'WIN_BACK', 'NEW_CUSTOMER', 'SEASONAL', 'PRESCRIPTION_RENEWAL', 'PRODUCT_LAUNCH');

-- CreateEnum
CREATE TYPE "MarketingCampaignStatus" AS ENUM ('DRAFT', 'PENDING_APPROVAL', 'SCHEDULED', 'RUNNING', 'PAUSED', 'COMPLETED', 'CANCELLED', 'FAILED');

-- CreateTable
CREATE TABLE "loyalty_programs" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "description" VARCHAR(500),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "spend_per_point" DECIMAL(14,2) NOT NULL DEFAULT 100.00,
    "points_per_unit" INTEGER NOT NULL DEFAULT 1,
    "point_monetary_value" DECIMAL(14,4) NOT NULL DEFAULT 0.10,
    "min_purchase_amount" DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    "min_redemption_points" INTEGER NOT NULL DEFAULT 100,
    "max_redemption_percent" DECIMAL(5,2) NOT NULL DEFAULT 20.00,
    "max_points_per_tx" INTEGER,
    "expiry_days" INTEGER,
    "earning_basis" VARCHAR(40) NOT NULL DEFAULT 'NET_INVOICE',
    "eligible_branch_ids" TEXT[],
    "eligible_categories" TEXT[],
    "starts_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ends_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "loyalty_programs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "loyalty_program_versions" (
    "id" UUID NOT NULL,
    "program_id" UUID NOT NULL,
    "version_number" INTEGER NOT NULL,
    "spend_per_point" DECIMAL(14,2) NOT NULL,
    "points_per_unit" INTEGER NOT NULL,
    "point_monetary_value" DECIMAL(14,4) NOT NULL,
    "min_redemption_points" INTEGER NOT NULL,
    "max_redemption_percent" DECIMAL(5,2) NOT NULL,
    "expiry_days" INTEGER,
    "earning_basis" VARCHAR(40) NOT NULL,
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "loyalty_program_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "loyalty_tiers" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "code" VARCHAR(40) NOT NULL,
    "description" VARCHAR(400),
    "min_lifetime_spend" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "min_lifetime_points" INTEGER NOT NULL DEFAULT 0,
    "earning_multiplier" DECIMAL(5,2) NOT NULL DEFAULT 1.00,
    "birthday_bonus_points" INTEGER NOT NULL DEFAULT 0,
    "priority_service" BOOLEAN NOT NULL DEFAULT false,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "loyalty_tiers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "loyalty_accounts" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "account_number" VARCHAR(40) NOT NULL,
    "tier_id" UUID,
    "points_balance" INTEGER NOT NULL DEFAULT 0,
    "lifetime_earned" INTEGER NOT NULL DEFAULT 0,
    "lifetime_redeemed" INTEGER NOT NULL DEFAULT 0,
    "points_debt" INTEGER NOT NULL DEFAULT 0,
    "status" VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "loyalty_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "loyalty_tier_history" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "previous_tier_id" UUID,
    "new_tier_id" UUID,
    "reason" VARCHAR(300) NOT NULL,
    "changed_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "loyalty_tier_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "loyalty_ledger_entries" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "branch_id" UUID,
    "transaction_type" "LoyaltyLedgerType" NOT NULL,
    "points_credited" INTEGER NOT NULL DEFAULT 0,
    "points_debited" INTEGER NOT NULL DEFAULT 0,
    "reference_type" VARCHAR(60),
    "reference_id" VARCHAR(120),
    "idempotency_key" VARCHAR(160) NOT NULL,
    "reversal_of_entry_id" UUID,
    "expires_at" TIMESTAMPTZ(6),
    "is_expired" BOOLEAN NOT NULL DEFAULT false,
    "description" VARCHAR(500),
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "loyalty_ledger_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "loyalty_point_reservations" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "branch_id" UUID,
    "points" INTEGER NOT NULL,
    "monetary_value" DECIMAL(14,2) NOT NULL,
    "status" "LoyaltyReservationStatus" NOT NULL DEFAULT 'RESERVED',
    "reference_id" VARCHAR(120),
    "idempotency_key" VARCHAR(160) NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "loyalty_point_reservations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "loyalty_rewards" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "description" VARCHAR(500),
    "reward_type" VARCHAR(60) NOT NULL DEFAULT 'DISCOUNT_VOUCHER',
    "points_required" INTEGER NOT NULL,
    "monetary_value" DECIMAL(14,2),
    "total_limit" INTEGER,
    "per_customer_limit" INTEGER,
    "redeemed_count" INTEGER NOT NULL DEFAULT 0,
    "valid_until" TIMESTAMPTZ(6),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "loyalty_rewards_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "loyalty_reward_redemptions" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "reward_id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "redemption_code" VARCHAR(60) NOT NULL,
    "points_spent" INTEGER NOT NULL,
    "status" VARCHAR(30) NOT NULL DEFAULT 'ISSUED',
    "idempotency_key" VARCHAR(160) NOT NULL,
    "redeemed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "loyalty_reward_redemptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "marketing_coupons" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "code" VARCHAR(60) NOT NULL,
    "description" VARCHAR(400),
    "discount_type" "CouponDiscountType" NOT NULL,
    "discount_value" DECIMAL(14,2) NOT NULL,
    "max_discount" DECIMAL(14,2),
    "min_purchase_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "starts_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(6),
    "total_usage_limit" INTEGER,
    "per_customer_limit" INTEGER DEFAULT 1,
    "used_count" INTEGER NOT NULL DEFAULT 0,
    "eligible_branch_ids" TEXT[],
    "is_stackable" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "marketing_coupons_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "marketing_coupon_redemptions" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "coupon_id" UUID NOT NULL,
    "customer_id" UUID,
    "branch_id" UUID,
    "sale_id" UUID,
    "discount_amount" DECIMAL(14,2) NOT NULL,
    "idempotency_key" VARCHAR(160) NOT NULL,
    "redeemed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "marketing_coupon_redemptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "referral_programs" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "min_qualifying_spend" DECIMAL(14,2) NOT NULL DEFAULT 500.00,
    "referrer_bonus_points" INTEGER NOT NULL DEFAULT 200,
    "referred_bonus_points" INTEGER NOT NULL DEFAULT 100,
    "max_referrals_per_user" INTEGER DEFAULT 25,
    "expiry_days" INTEGER NOT NULL DEFAULT 30,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "referral_programs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_referrals" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "program_id" UUID NOT NULL,
    "referral_code" VARCHAR(40) NOT NULL,
    "referrer_customer_id" UUID NOT NULL,
    "referred_customer_id" UUID NOT NULL,
    "qualifying_sale_id" UUID,
    "status" "ReferralStatus" NOT NULL DEFAULT 'PENDING',
    "rewarded_at" TIMESTAMPTZ(6),
    "expires_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customer_referrals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_segments" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "description" VARCHAR(400),
    "is_dynamic" BOOLEAN NOT NULL DEFAULT true,
    "filter_rules" JSONB NOT NULL,
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "customer_segments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "marketing_campaigns" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "description" VARCHAR(500),
    "campaign_type" "MarketingCampaignType" NOT NULL,
    "status" "MarketingCampaignStatus" NOT NULL DEFAULT 'DRAFT',
    "segment_id" UUID,
    "branch_ids" TEXT[],
    "channel" VARCHAR(30) NOT NULL DEFAULT 'IN_APP',
    "message_subject" VARCHAR(200),
    "message_body" TEXT NOT NULL,
    "coupon_id" UUID,
    "scheduled_at" TIMESTAMPTZ(6),
    "executed_at" TIMESTAMPTZ(6),
    "created_by_id" UUID,
    "approved_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "marketing_campaigns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "marketing_campaign_recipients" (
    "id" UUID NOT NULL,
    "campaign_id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "notification_id" UUID,
    "delivery_status" VARCHAR(40) NOT NULL DEFAULT 'QUEUED',
    "sent_at" TIMESTAMPTZ(6),

    CONSTRAINT "marketing_campaign_recipients_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "loyalty_programs_organization_id_is_active_idx" ON "loyalty_programs"("organization_id", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "loyalty_program_versions_program_id_version_number_key" ON "loyalty_program_versions"("program_id", "version_number");

-- CreateIndex
CREATE UNIQUE INDEX "loyalty_tiers_organization_id_code_key" ON "loyalty_tiers"("organization_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "loyalty_accounts_customer_id_key" ON "loyalty_accounts"("customer_id");

-- CreateIndex
CREATE INDEX "loyalty_accounts_organization_id_status_idx" ON "loyalty_accounts"("organization_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "loyalty_accounts_organization_id_account_number_key" ON "loyalty_accounts"("organization_id", "account_number");

-- CreateIndex
CREATE INDEX "loyalty_tier_history_account_id_created_at_idx" ON "loyalty_tier_history"("account_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "loyalty_ledger_entries_idempotency_key_key" ON "loyalty_ledger_entries"("idempotency_key");

-- CreateIndex
CREATE INDEX "loyalty_ledger_entries_organization_id_customer_id_created__idx" ON "loyalty_ledger_entries"("organization_id", "customer_id", "created_at");

-- CreateIndex
CREATE INDEX "loyalty_ledger_entries_account_id_created_at_idx" ON "loyalty_ledger_entries"("account_id", "created_at");

-- CreateIndex
CREATE INDEX "loyalty_ledger_entries_expires_at_is_expired_idx" ON "loyalty_ledger_entries"("expires_at", "is_expired");

-- CreateIndex
CREATE UNIQUE INDEX "loyalty_point_reservations_idempotency_key_key" ON "loyalty_point_reservations"("idempotency_key");

-- CreateIndex
CREATE INDEX "loyalty_point_reservations_account_id_status_idx" ON "loyalty_point_reservations"("account_id", "status");

-- CreateIndex
CREATE INDEX "loyalty_rewards_organization_id_is_active_idx" ON "loyalty_rewards"("organization_id", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "loyalty_reward_redemptions_redemption_code_key" ON "loyalty_reward_redemptions"("redemption_code");

-- CreateIndex
CREATE UNIQUE INDEX "loyalty_reward_redemptions_idempotency_key_key" ON "loyalty_reward_redemptions"("idempotency_key");

-- CreateIndex
CREATE INDEX "loyalty_reward_redemptions_organization_id_customer_id_idx" ON "loyalty_reward_redemptions"("organization_id", "customer_id");

-- CreateIndex
CREATE INDEX "marketing_coupons_organization_id_is_active_idx" ON "marketing_coupons"("organization_id", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "marketing_coupons_organization_id_code_key" ON "marketing_coupons"("organization_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "marketing_coupon_redemptions_idempotency_key_key" ON "marketing_coupon_redemptions"("idempotency_key");

-- CreateIndex
CREATE INDEX "marketing_coupon_redemptions_coupon_id_customer_id_idx" ON "marketing_coupon_redemptions"("coupon_id", "customer_id");

-- CreateIndex
CREATE INDEX "referral_programs_organization_id_is_active_idx" ON "referral_programs"("organization_id", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "customer_referrals_qualifying_sale_id_key" ON "customer_referrals"("qualifying_sale_id");

-- CreateIndex
CREATE INDEX "customer_referrals_organization_id_status_idx" ON "customer_referrals"("organization_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "customer_referrals_organization_id_referrer_customer_id_ref_key" ON "customer_referrals"("organization_id", "referrer_customer_id", "referred_customer_id");

-- CreateIndex
CREATE INDEX "customer_segments_organization_id_idx" ON "customer_segments"("organization_id");

-- CreateIndex
CREATE INDEX "marketing_campaigns_organization_id_status_idx" ON "marketing_campaigns"("organization_id", "status");

-- CreateIndex
CREATE INDEX "marketing_campaign_recipients_organization_id_customer_id_idx" ON "marketing_campaign_recipients"("organization_id", "customer_id");

-- CreateIndex
CREATE UNIQUE INDEX "marketing_campaign_recipients_campaign_id_customer_id_key" ON "marketing_campaign_recipients"("campaign_id", "customer_id");

-- AddForeignKey
ALTER TABLE "loyalty_programs" ADD CONSTRAINT "loyalty_programs_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "loyalty_program_versions" ADD CONSTRAINT "loyalty_program_versions_program_id_fkey" FOREIGN KEY ("program_id") REFERENCES "loyalty_programs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "loyalty_tiers" ADD CONSTRAINT "loyalty_tiers_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "loyalty_accounts" ADD CONSTRAINT "loyalty_accounts_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "loyalty_accounts" ADD CONSTRAINT "loyalty_accounts_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "loyalty_accounts" ADD CONSTRAINT "loyalty_accounts_tier_id_fkey" FOREIGN KEY ("tier_id") REFERENCES "loyalty_tiers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "loyalty_tier_history" ADD CONSTRAINT "loyalty_tier_history_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "loyalty_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "loyalty_ledger_entries" ADD CONSTRAINT "loyalty_ledger_entries_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "loyalty_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "loyalty_point_reservations" ADD CONSTRAINT "loyalty_point_reservations_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "loyalty_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "loyalty_rewards" ADD CONSTRAINT "loyalty_rewards_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "loyalty_reward_redemptions" ADD CONSTRAINT "loyalty_reward_redemptions_reward_id_fkey" FOREIGN KEY ("reward_id") REFERENCES "loyalty_rewards"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "loyalty_reward_redemptions" ADD CONSTRAINT "loyalty_reward_redemptions_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "loyalty_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "marketing_coupons" ADD CONSTRAINT "marketing_coupons_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "marketing_coupon_redemptions" ADD CONSTRAINT "marketing_coupon_redemptions_coupon_id_fkey" FOREIGN KEY ("coupon_id") REFERENCES "marketing_coupons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "marketing_coupon_redemptions" ADD CONSTRAINT "marketing_coupon_redemptions_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "referral_programs" ADD CONSTRAINT "referral_programs_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_referrals" ADD CONSTRAINT "customer_referrals_program_id_fkey" FOREIGN KEY ("program_id") REFERENCES "referral_programs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_referrals" ADD CONSTRAINT "customer_referrals_referrer_customer_id_fkey" FOREIGN KEY ("referrer_customer_id") REFERENCES "customers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_referrals" ADD CONSTRAINT "customer_referrals_referred_customer_id_fkey" FOREIGN KEY ("referred_customer_id") REFERENCES "customers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_segments" ADD CONSTRAINT "customer_segments_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "marketing_campaigns" ADD CONSTRAINT "marketing_campaigns_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "marketing_campaigns" ADD CONSTRAINT "marketing_campaigns_segment_id_fkey" FOREIGN KEY ("segment_id") REFERENCES "customer_segments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "marketing_campaign_recipients" ADD CONSTRAINT "marketing_campaign_recipients_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "marketing_campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "marketing_campaign_recipients" ADD CONSTRAINT "marketing_campaign_recipients_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

