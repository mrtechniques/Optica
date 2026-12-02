import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { OPTICA_PERMISSIONS } from '@optica/shared';
import type { Request, Response } from 'express';
import {
  type AuthenticatedUser,
  CurrentUser,
  type FullTenantContext,
  Public,
  RequirePermissions,
  SkipOrganizationCheck,
  TenantContext,
} from '../../common/decorators/security.decorators';
import { authConfig } from '../../config/auth.config';
import {
  AuthService,
  type AuthTokenResult,
  type RequestMeta,
} from './auth.service';
import {
  AcceptInvitationDto,
  CreateInvitationDto,
  ForgotPasswordDto,
  GoogleAuthDto,
  LoginDto,
  RefreshTokenDto,
  RegisterDto,
  ResetPasswordDto,
  SwitchBranchDto,
  VerifyEmailDto,
} from './dto/auth.dto';

interface RequestWithContext extends Request {
  requestId?: string;
  cookies: Record<string, string | undefined>;
}

@ApiTags('Authentication')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    @Inject(authConfig.KEY)
    private readonly config: ConfigType<typeof authConfig>,
  ) {}

  @Public()
  @Post('register')
  @ApiOperation({ summary: 'Register user, organization, and initial branch' })
  async register(
    @Body() dto: RegisterDto,
    @Req() req: RequestWithContext,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.register(dto, this.extractMeta(req));
    this.setAuthCookies(res, result);
    return this.sanitizeAuthResponse(result);
  }

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Authenticate with email and password' })
  async login(
    @Body() dto: LoginDto,
    @Req() req: RequestWithContext,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.login(dto, this.extractMeta(req));
    this.setAuthCookies(res, result);
    return this.sanitizeAuthResponse(result);
  }

  @Public()
  @Get('google/config')
  @ApiOperation({ summary: 'Get public Google OAuth availability' })
  getGoogleConfig() {
    return this.authService.getGoogleConfig();
  }

  @Public()
  @Post('google')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Authenticate using Google OAuth token or code' })
  async googleAuth(
    @Body() dto: GoogleAuthDto,
    @Req() req: RequestWithContext,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.googleAuth(
      dto,
      this.extractMeta(req),
    );
    this.setAuthCookies(res, result);
    return this.sanitizeAuthResponse(result);
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Rotate refresh token and issue new access token' })
  async refresh(
    @Body() dto: RefreshTokenDto,
    @Req() req: RequestWithContext,
    @Res({ passthrough: true }) res: Response,
  ) {
    const rawToken =
      dto.refreshToken ?? req.cookies?.['optica_refresh_token'] ?? '';
    const result = await this.authService.refreshTokens(
      rawToken,
      this.extractMeta(req),
    );
    this.setAuthCookies(res, result);
    return this.sanitizeAuthResponse(result);
  }

  @SkipOrganizationCheck()
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Revoke current session and clear auth cookies' })
  async logout(
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.logout(
      user.sessionId,
      user.userId,
      this.extractMeta(req),
    );
    this.clearAuthCookies(res);
    return result;
  }

  @SkipOrganizationCheck()
  @Get('sessions')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List active sessions for current user' })
  listSessions(@CurrentUser() user: AuthenticatedUser) {
    return this.authService.listSessions(user.userId);
  }

  @SkipOrganizationCheck()
  @Delete('sessions/:sessionId')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Revoke a specific session' })
  revokeSession(
    @CurrentUser() user: AuthenticatedUser,
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @Req() req: RequestWithContext,
  ) {
    return this.authService.revokeSession(
      user.userId,
      sessionId,
      this.extractMeta(req),
    );
  }

  @SkipOrganizationCheck()
  @Post('sessions/revoke-all')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Revoke all active sessions for current user' })
  revokeAllSessions(
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
    @Res({ passthrough: true }) res: Response,
  ) {
    this.clearAuthCookies(res);
    return this.authService.revokeAllSessions(
      user.userId,
      this.extractMeta(req),
    );
  }

  @Public()
  @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Request password recovery token' })
  forgotPassword(
    @Body() dto: ForgotPasswordDto,
    @Req() req: RequestWithContext,
  ) {
    return this.authService.forgotPassword(dto, this.extractMeta(req));
  }

  @Public()
  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Complete password recovery with token' })
  resetPassword(@Body() dto: ResetPasswordDto, @Req() req: RequestWithContext) {
    return this.authService.resetPassword(dto, this.extractMeta(req));
  }

  @Public()
  @Post('verify-email')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Verify user email address' })
  verifyEmail(@Body() dto: VerifyEmailDto, @Req() req: RequestWithContext) {
    return this.authService.verifyEmail(dto, this.extractMeta(req));
  }

  @Post('invitations')
  @ApiBearerAuth()
  @RequirePermissions(OPTICA_PERMISSIONS.USERS_INVITE)
  @ApiOperation({
    summary: 'Invite user to active organization and authorized branches',
  })
  createInvitation(
    @TenantContext() context: FullTenantContext,
    @Body() dto: CreateInvitationDto,
    @Req() req: RequestWithContext,
  ) {
    return this.authService.createInvitation(
      context,
      dto,
      this.extractMeta(req),
    );
  }

  @Public()
  @Get('invitations/:token')
  @ApiOperation({ summary: 'Inspect pending invitation metadata by token' })
  getInvitation(@Param('token') token: string) {
    return this.authService.getInvitationDetails(token);
  }

  @Public()
  @Post('invitations/accept')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Accept organization & branch invitation' })
  async acceptInvitation(
    @Body() dto: AcceptInvitationDto,
    @Req() req: RequestWithContext,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.acceptInvitation(
      dto,
      this.extractMeta(req),
    );
    this.setAuthCookies(res, result);
    return this.sanitizeAuthResponse(result);
  }

  @SkipOrganizationCheck()
  @Get('me')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Get authenticated profile, organizations, and resolved context',
  })
  async getMe(
    @CurrentUser() user: AuthenticatedUser,
    @TenantContext() context?: FullTenantContext,
  ) {
    const profile = await this.authService.getUserProfileAndOrganizations(
      user.userId,
    );
    return {
      ...profile,
      context: context ?? null,
    };
  }

  @Get('context')
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      'Get resolved tenant and branch context for current headers (X-Organization-Id, X-Branch-Id)',
  })
  getContext(@TenantContext() context: FullTenantContext) {
    return context;
  }

  @Post('context/switch-branch')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @RequirePermissions(OPTICA_PERMISSIONS.BRANCHES_SWITCH)
  @ApiOperation({
    summary:
      'Validate and switch active branch context within current organization',
  })
  switchBranch(
    @CurrentUser() user: AuthenticatedUser,
    @TenantContext() context: FullTenantContext,
    @Body() dto: SwitchBranchDto,
    @Req() req: RequestWithContext,
  ) {
    return this.authService.switchBranch(
      user,
      context,
      dto.branchId,
      this.extractMeta(req),
    );
  }

  private extractMeta(req: RequestWithContext): RequestMeta {
    const userAgentHeader = req.headers['user-agent'];
    return {
      ipAddress: req.ip ?? req.socket?.remoteAddress,
      userAgent:
        typeof userAgentHeader === 'string'
          ? userAgentHeader.slice(0, 512)
          : undefined,
      requestId: req.requestId,
    };
  }

  private setAuthCookies(res: Response, result: AuthTokenResult): void {
    const cookieOptions = {
      httpOnly: true,
      secure: this.config.cookieSecure,
      sameSite: this.config.cookieSameSite,
      path: '/',
    } as const;

    res.cookie('optica_access_token', result.accessToken, {
      ...cookieOptions,
      maxAge: 15 * 60 * 1000,
    });

    res.cookie('optica_refresh_token', result.refreshToken, {
      ...cookieOptions,
      maxAge: this.config.jwtRefreshExpiresDays * 24 * 60 * 60 * 1000,
    });
  }

  private clearAuthCookies(res: Response): void {
    const clearOptions = {
      httpOnly: true,
      secure: this.config.cookieSecure,
      sameSite: this.config.cookieSameSite,
      path: '/',
    } as const;

    res.clearCookie('optica_access_token', clearOptions);
    res.clearCookie('optica_refresh_token', clearOptions);
  }

  private sanitizeAuthResponse(result: AuthTokenResult) {
    return {
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
      user: result.user,
      context: result.context,
    };
  }
}
