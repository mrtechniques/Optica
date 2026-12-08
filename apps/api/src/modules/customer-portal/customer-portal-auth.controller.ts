import {
  Body,
  Controller,
  Get,
  Post,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { Public } from '../../common/decorators/security.decorators';
import {
  PortalPublic,
  PortalRequestUser,
  SkipPortalOrgCheck,
} from './decorators/portal-security.decorators';
import {
  PortalAcceptInviteDto,
  PortalForgotPasswordDto,
  PortalLoginDto,
  PortalRefreshDto,
  PortalRegisterDto,
  PortalResetPasswordDto,
  PortalSelectOrganizationDto,
  PortalVerifyEmailDto,
} from './dto/customer-portal.dto';
import { CustomerPortalAuthService } from './customer-portal-auth.service';
import { CustomerPortalAuthGuard } from './guards/customer-portal-auth.guard';

const PORTAL_REFRESH_COOKIE = 'optica_portal_refresh';

type PortalHttpRequest = Request & {
  portalUser?: PortalRequestUser;
  cookies?: Record<string, string>;
};

@ApiTags('Customer Portal Auth & Organizations')
@Public()
@UseGuards(CustomerPortalAuthGuard)
@Controller('portal')
export class CustomerPortalAuthController {
  constructor(private readonly authService: CustomerPortalAuthService) {}

  private setRefreshCookie(res: Response, refreshToken: string) {
    res.cookie(PORTAL_REFRESH_COOKIE, refreshToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/api/v1/portal',
      maxAge: 14 * 24 * 60 * 60 * 1000,
    });
  }

  @PortalPublic()
  @Post('auth/register')
  async register(
    @Body() dto: PortalRegisterDto,
    @Req() req: PortalHttpRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.register(dto, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
    this.setRefreshCookie(res, result.refreshToken);
    return result;
  }

  @PortalPublic()
  @Post('auth/login')
  async login(
    @Body() dto: PortalLoginDto,
    @Req() req: PortalHttpRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.login(dto, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
    this.setRefreshCookie(res, result.refreshToken);
    return result;
  }

  @PortalPublic()
  @Post('auth/refresh')
  async refresh(
    @Body() dto: PortalRefreshDto,
    @Req() req: PortalHttpRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const cookieToken = req.cookies?.[PORTAL_REFRESH_COOKIE] as
      string | undefined;
    const token = dto.refreshToken || cookieToken || '';
    if (!token) {
      throw new UnauthorizedException('Portal refresh token is required');
    }
    const result = await this.authService.refresh(token, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
    this.setRefreshCookie(res, result.refreshToken);
    return result;
  }

  @SkipPortalOrgCheck()
  @ApiBearerAuth()
  @Post('auth/logout')
  async logout(
    @Req() req: PortalHttpRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    res.clearCookie(PORTAL_REFRESH_COOKIE, { path: '/api/v1/portal' });
    return this.authService.logout(req.portalUser!);
  }

  @PortalPublic()
  @Post('auth/verify-email')
  verifyEmail(@Body() dto: PortalVerifyEmailDto) {
    return this.authService.verifyEmail(dto);
  }

  @PortalPublic()
  @Post('auth/forgot-password')
  forgotPassword(@Body() dto: PortalForgotPasswordDto) {
    return this.authService.forgotPassword(dto);
  }

  @PortalPublic()
  @Post('auth/reset-password')
  resetPassword(@Body() dto: PortalResetPasswordDto) {
    return this.authService.resetPassword(dto);
  }

  @SkipPortalOrgCheck()
  @ApiBearerAuth()
  @Post('auth/accept-invite')
  acceptInvite(
    @Req() req: PortalHttpRequest,
    @Body() dto: PortalAcceptInviteDto,
  ) {
    return this.authService.acceptOrganizationInvite(req.portalUser!, dto);
  }

  @SkipPortalOrgCheck()
  @ApiBearerAuth()
  @Get('organizations')
  listOrganizations(@Req() req: PortalHttpRequest) {
    return this.authService.listOrganizations(req.portalUser!);
  }

  @SkipPortalOrgCheck()
  @ApiBearerAuth()
  @Post('organizations/select')
  selectOrganization(
    @Req() req: PortalHttpRequest,
    @Body() dto: PortalSelectOrganizationDto,
  ) {
    return this.authService.selectOrganization(req.portalUser!, dto);
  }
}
