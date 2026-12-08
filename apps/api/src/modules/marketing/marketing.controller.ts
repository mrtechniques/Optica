import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
} from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiTags } from '@nestjs/swagger';
import { Prisma } from '@prisma/client';
import { CONTEXT_HEADERS, OPTICA_PERMISSIONS } from '@optica/shared';
import {
  type AuthenticatedUser,
  CurrentUser,
  type FullTenantContext,
  RequirePermissions,
  TenantContext,
} from '../../common/decorators/security.decorators';
import {
  CreateCampaignDto,
  CreateLoyaltyRewardDto,
  CreateLoyaltyTierDto,
  CreateMarketingCouponDto,
  CreateReferralDto,
  CreateSegmentDto,
  ManualLoyaltyAdjustmentDto,
  RedeemRewardDto,
  ReservePointsDto,
  UpsertLoyaltyProgramDto,
  UpsertReferralProgramDto,
  ValidateCouponDto,
} from './dto/marketing.dto';
import { LoyaltyLedgerService } from './loyalty-ledger.service';
import { LoyaltyProgramService } from './loyalty-program.service';
import { LoyaltyTiersRewardsService } from './loyalty-tiers-rewards.service';
import { MarketingCampaignsService } from './marketing-campaigns.service';
import { MarketingCouponsReferralsService } from './marketing-coupons-referrals.service';

@ApiTags('Marketing & Loyalty')
@ApiBearerAuth()
@ApiHeader({
  name: CONTEXT_HEADERS.ORGANIZATION_ID,
  required: false,
})
@Controller('marketing')
export class MarketingController {
  constructor(
    private readonly ledgerService: LoyaltyLedgerService,
    private readonly programService: LoyaltyProgramService,
    private readonly tiersRewardsService: LoyaltyTiersRewardsService,
    private readonly couponsReferralsService: MarketingCouponsReferralsService,
    private readonly campaignsService: MarketingCampaignsService,
  ) {}

  @Get('dashboard')
  @RequirePermissions(OPTICA_PERMISSIONS.MARKETING_DASHBOARD_VIEW)
  getDashboard(@TenantContext() context: FullTenantContext) {
    return this.campaignsService.getMarketingDashboard(context.organizationId);
  }

  @Get('loyalty/program')
  @RequirePermissions(OPTICA_PERMISSIONS.MARKETING_LOYALTY_VIEW)
  getProgram(@TenantContext() context: FullTenantContext) {
    return this.programService.getProgram(context.organizationId);
  }

  @Put('loyalty/program')
  @RequirePermissions(OPTICA_PERMISSIONS.MARKETING_LOYALTY_MANAGE)
  upsertProgram(
    @TenantContext() context: FullTenantContext,
    @Body() dto: UpsertLoyaltyProgramDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.programService.upsertProgram(
      context.organizationId,
      dto,
      user.userId,
    );
  }

  @Get('loyalty/accounts')
  @RequirePermissions(OPTICA_PERMISSIONS.MARKETING_LOYALTY_VIEW)
  listAccounts(@TenantContext() context: FullTenantContext) {
    return this.programService.listAccounts(context.organizationId);
  }

  @Get('loyalty/accounts/:id')
  @RequirePermissions(OPTICA_PERMISSIONS.MARKETING_LOYALTY_VIEW)
  getAccount(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.programService.getAccountDetail(context.organizationId, id);
  }

  @Get('loyalty/accounts/:id/reconcile')
  @RequirePermissions(OPTICA_PERMISSIONS.MARKETING_LOYALTY_VIEW)
  reconcileAccount(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.ledgerService.reconcileAccount(context.organizationId, id);
  }

  @Get('loyalty/transactions')
  @RequirePermissions(OPTICA_PERMISSIONS.MARKETING_LOYALTY_VIEW)
  listTransactions(@TenantContext() context: FullTenantContext) {
    return this.programService.listTransactions(context.organizationId);
  }

  @Post('loyalty/adjust')
  @RequirePermissions(OPTICA_PERMISSIONS.MARKETING_LOYALTY_ADJUST)
  manualAdjust(
    @TenantContext() context: FullTenantContext,
    @Body() dto: ManualLoyaltyAdjustmentDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.programService.manualAdjust(
      context.organizationId,
      dto,
      user.userId,
    );
  }

  @Post('loyalty/reserve')
  @RequirePermissions(OPTICA_PERMISSIONS.MARKETING_LOYALTY_REDEEM)
  reservePoints(
    @TenantContext() context: FullTenantContext,
    @Body() dto: ReservePointsDto,
  ) {
    return this.programService.reservePointsForCheckout(
      context.organizationId,
      context.activeBranchId ?? null,
      dto,
    );
  }

  @Post('loyalty/reservations/:id/consume')
  @RequirePermissions(OPTICA_PERMISSIONS.MARKETING_LOYALTY_REDEEM)
  consumeReservation(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: { saleId: string },
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.programService.consumeReservation(
      context.organizationId,
      id,
      body.saleId,
      user.userId,
    );
  }

  @Post('loyalty/reservations/:id/release')
  @RequirePermissions(OPTICA_PERMISSIONS.MARKETING_LOYALTY_REDEEM)
  releaseReservation(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.programService.releaseReservation(context.organizationId, id);
  }

  @Post('loyalty/expire')
  @RequirePermissions(OPTICA_PERMISSIONS.MARKETING_LOYALTY_MANAGE)
  expirePoints(@TenantContext() context: FullTenantContext) {
    return this.programService.expirePoints(context.organizationId);
  }

  @Get('tiers')
  @RequirePermissions(OPTICA_PERMISSIONS.MARKETING_LOYALTY_VIEW)
  listTiers(@TenantContext() context: FullTenantContext) {
    return this.tiersRewardsService.listTiers(context.organizationId);
  }

  @Post('tiers')
  @RequirePermissions(OPTICA_PERMISSIONS.MARKETING_TIERS_MANAGE)
  createTier(
    @TenantContext() context: FullTenantContext,
    @Body() dto: CreateLoyaltyTierDto,
  ) {
    return this.tiersRewardsService.createTier(context.organizationId, dto);
  }

  @Get('rewards')
  @RequirePermissions(OPTICA_PERMISSIONS.MARKETING_LOYALTY_VIEW)
  listRewards(@TenantContext() context: FullTenantContext) {
    return this.tiersRewardsService.listRewards(context.organizationId);
  }

  @Post('rewards')
  @RequirePermissions(OPTICA_PERMISSIONS.MARKETING_REWARDS_MANAGE)
  createReward(
    @TenantContext() context: FullTenantContext,
    @Body() dto: CreateLoyaltyRewardDto,
  ) {
    return this.tiersRewardsService.createReward(context.organizationId, dto);
  }

  @Post('rewards/:id/redeem')
  @RequirePermissions(OPTICA_PERMISSIONS.MARKETING_LOYALTY_REDEEM)
  redeemReward(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RedeemRewardDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.tiersRewardsService.redeemReward(
      context.organizationId,
      id,
      dto,
      user.userId,
    );
  }

  @Get('coupons')
  @RequirePermissions(OPTICA_PERMISSIONS.MARKETING_LOYALTY_VIEW)
  listCoupons(@TenantContext() context: FullTenantContext) {
    return this.couponsReferralsService.listCoupons(context.organizationId);
  }

  @Post('coupons')
  @RequirePermissions(OPTICA_PERMISSIONS.MARKETING_COUPONS_MANAGE)
  createCoupon(
    @TenantContext() context: FullTenantContext,
    @Body() dto: CreateMarketingCouponDto,
  ) {
    return this.couponsReferralsService.createCoupon(
      context.organizationId,
      dto,
    );
  }

  @Post('coupons/validate')
  @RequirePermissions(OPTICA_PERMISSIONS.MARKETING_LOYALTY_VIEW)
  validateCoupon(
    @TenantContext() context: FullTenantContext,
    @Body() dto: ValidateCouponDto,
  ) {
    return this.couponsReferralsService.validateCoupon(
      context.organizationId,
      dto,
    );
  }

  @Get('referrals/program')
  @RequirePermissions(OPTICA_PERMISSIONS.MARKETING_LOYALTY_VIEW)
  getReferralProgram(@TenantContext() context: FullTenantContext) {
    return this.couponsReferralsService.getReferralProgram(
      context.organizationId,
    );
  }

  @Put('referrals/program')
  @RequirePermissions(OPTICA_PERMISSIONS.MARKETING_REFERRALS_MANAGE)
  upsertReferralProgram(
    @TenantContext() context: FullTenantContext,
    @Body() dto: UpsertReferralProgramDto,
  ) {
    return this.couponsReferralsService.upsertReferralProgram(
      context.organizationId,
      dto,
    );
  }

  @Get('referrals')
  @RequirePermissions(OPTICA_PERMISSIONS.MARKETING_LOYALTY_VIEW)
  listReferrals(@TenantContext() context: FullTenantContext) {
    return this.couponsReferralsService.listReferrals(context.organizationId);
  }

  @Post('referrals')
  @RequirePermissions(OPTICA_PERMISSIONS.MARKETING_REFERRALS_MANAGE)
  createReferral(
    @TenantContext() context: FullTenantContext,
    @Body() dto: CreateReferralDto,
  ) {
    return this.couponsReferralsService.createReferral(
      context.organizationId,
      dto,
    );
  }

  @Post('referrals/:id/qualify')
  @RequirePermissions(OPTICA_PERMISSIONS.MARKETING_REFERRALS_MANAGE)
  qualifyReferral(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: { saleId: string; saleAmount: number },
  ) {
    return this.couponsReferralsService.qualifyAndRewardReferral(
      context.organizationId,
      id,
      body.saleId,
      new Prisma.Decimal(body.saleAmount.toFixed(2)),
    );
  }

  @Get('segments')
  @RequirePermissions(OPTICA_PERMISSIONS.MARKETING_SEGMENTS_VIEW)
  listSegments(@TenantContext() context: FullTenantContext) {
    return this.campaignsService.listSegments(context.organizationId);
  }

  @Post('segments')
  @RequirePermissions(OPTICA_PERMISSIONS.MARKETING_SEGMENTS_MANAGE)
  createSegment(
    @TenantContext() context: FullTenantContext,
    @Body() dto: CreateSegmentDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.campaignsService.createSegment(
      context.organizationId,
      dto,
      user.userId,
    );
  }

  @Get('campaigns')
  @RequirePermissions(OPTICA_PERMISSIONS.MARKETING_CAMPAIGNS_VIEW)
  listCampaigns(@TenantContext() context: FullTenantContext) {
    return this.campaignsService.listCampaigns(context.organizationId);
  }

  @Get('campaigns/:id')
  @RequirePermissions(OPTICA_PERMISSIONS.MARKETING_CAMPAIGNS_VIEW)
  getCampaign(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.campaignsService.getCampaign(context.organizationId, id);
  }

  @Post('campaigns')
  @RequirePermissions(OPTICA_PERMISSIONS.MARKETING_CAMPAIGNS_CREATE)
  createCampaign(
    @TenantContext() context: FullTenantContext,
    @Body() dto: CreateCampaignDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.campaignsService.createCampaign(
      context.organizationId,
      dto,
      user.userId,
    );
  }

  @Post('campaigns/:id/approve')
  @RequirePermissions(OPTICA_PERMISSIONS.MARKETING_CAMPAIGNS_APPROVE)
  approveCampaign(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.campaignsService.approveCampaign(
      context.organizationId,
      id,
      user.userId,
    );
  }

  @Post('campaigns/:id/execute')
  @RequirePermissions(OPTICA_PERMISSIONS.MARKETING_CAMPAIGNS_EXECUTE)
  executeCampaign(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.campaignsService.executeCampaign(context.organizationId, id);
  }
}
