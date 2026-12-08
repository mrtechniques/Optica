import { Global, Module } from '@nestjs/common';
import { LoyaltyLedgerService } from './loyalty-ledger.service';
import { LoyaltyProgramService } from './loyalty-program.service';
import { LoyaltyTiersRewardsService } from './loyalty-tiers-rewards.service';
import { MarketingCampaignsService } from './marketing-campaigns.service';
import { MarketingCouponsReferralsService } from './marketing-coupons-referrals.service';
import { MarketingController } from './marketing.controller';

@Global()
@Module({
  controllers: [MarketingController],
  providers: [
    LoyaltyLedgerService,
    LoyaltyProgramService,
    LoyaltyTiersRewardsService,
    MarketingCouponsReferralsService,
    MarketingCampaignsService,
  ],
  exports: [
    LoyaltyLedgerService,
    LoyaltyProgramService,
    LoyaltyTiersRewardsService,
    MarketingCouponsReferralsService,
    MarketingCampaignsService,
  ],
})
export class MarketingModule {}
