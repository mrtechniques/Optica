import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { JwtService, type JwtSignOptions } from '@nestjs/jwt';
import { DEFAULT_ROLE_TEMPLATES, OPTICA_MODULE_KEYS } from '@optica/shared';
import { Prisma } from '@prisma/client';
import { OAuth2Client } from 'google-auth-library';
import {
  type AuthenticatedUser,
  FullTenantContext,
} from '../../common/decorators/security.decorators';
import { authConfig } from '../../config/auth.config';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { TenantContextService } from '../context/tenant-context.service';
import {
  AcceptInvitationDto,
  CreateInvitationDto,
  ForgotPasswordDto,
  GoogleAuthDto,
  LoginDto,
  RegisterDto,
  ResetPasswordDto,
  VerifyEmailDto,
} from './dto/auth.dto';
import { PasswordService } from './password.service';

export interface RequestMeta {
  ipAddress?: string;
  userAgent?: string;
  requestId?: string;
}

interface RefreshTokenPayload {
  sub: string;
  sid: string;
  jti: string;
  type: 'refresh';
}

export interface AuthTokenResult {
  accessToken: string;
  refreshToken: string;
  user: {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
    isSuperAdmin: boolean;
    emailVerified: boolean;
  };
  context: FullTenantContext | null;
}

const CORE_ENABLED_MODULES = [
  OPTICA_MODULE_KEYS.AUTH,
  OPTICA_MODULE_KEYS.ORGANIZATIONS,
  OPTICA_MODULE_KEYS.BRANCHES,
  OPTICA_MODULE_KEYS.USERS,
  OPTICA_MODULE_KEYS.ROLES,
  OPTICA_MODULE_KEYS.PERMISSIONS,
  OPTICA_MODULE_KEYS.DASHBOARD,
  OPTICA_MODULE_KEYS.CUSTOMERS,
  OPTICA_MODULE_KEYS.CATALOG,
  OPTICA_MODULE_KEYS.INVENTORY,
  OPTICA_MODULE_KEYS.SUPPLIERS,
  OPTICA_MODULE_KEYS.PURCHASES,
  OPTICA_MODULE_KEYS.SALES,
  OPTICA_MODULE_KEYS.CLINIC,
  OPTICA_MODULE_KEYS.ORDERS,
  OPTICA_MODULE_KEYS.LABORATORIES,
  OPTICA_MODULE_KEYS.ACCOUNTING,
  OPTICA_MODULE_KEYS.NOTIFICATIONS,
  OPTICA_MODULE_KEYS.REPORTS,
  OPTICA_MODULE_KEYS.DOCUMENTS,
  OPTICA_MODULE_KEYS.DATA_MANAGEMENT,
];

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwordService: PasswordService,
    private readonly jwtService: JwtService,
    private readonly tenantContextService: TenantContextService,
    private readonly auditService: AuditService,
    @Inject(authConfig.KEY)
    private readonly config: ConfigType<typeof authConfig>,
  ) {}

  async register(
    dto: RegisterDto,
    meta: RequestMeta,
  ): Promise<AuthTokenResult> {
    const email = dto.email.trim().toLowerCase();
    const existing = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });

    if (existing) {
      throw new ConflictException('An account with this email already exists');
    }

    const passwordHash = await this.passwordService.hashPassword(dto.password);
    const slug = await this.generateUniqueSlug(dto.organizationName);
    const starterPlan = await this.ensureStarterPlan();

    const verificationRawToken = this.passwordService.generateOpaqueToken(32);
    const verificationTokenHash =
      this.passwordService.hashToken(verificationRawToken);

    const created = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email,
          passwordHash,
          firstName: dto.firstName.trim(),
          lastName: dto.lastName.trim(),
          phone: dto.phone?.trim() || null,
          status: 'ACTIVE',
        },
      });

      const organization = await tx.organization.create({
        data: {
          name: dto.organizationName.trim(),
          slug,
          contactEmail: email,
          status: 'ACTIVE',
        },
      });

      const primaryBranch = await tx.branch.create({
        data: {
          organizationId: organization.id,
          code: 'HQ',
          name: dto.branchName?.trim() || 'Headquarters',
          isHeadquarters: true,
          isActive: true,
        },
      });

      await tx.organization.update({
        where: { id: organization.id },
        data: { defaultBranchId: primaryBranch.id },
      });

      await tx.organizationMembership.create({
        data: {
          organizationId: organization.id,
          userId: user.id,
          status: 'ACTIVE',
          defaultBranchId: primaryBranch.id,
          joinedAt: new Date(),
        },
      });

      await tx.organizationOwner.create({
        data: {
          organizationId: organization.id,
          userId: user.id,
          isPrimary: true,
          assignedById: user.id,
        },
      });

      let ownerRoleId = '';
      for (const template of Object.values(DEFAULT_ROLE_TEMPLATES)) {
        const role = await tx.role.create({
          data: {
            organizationId: organization.id,
            code: template.code,
            name: template.name,
            description: template.description,
            scope: template.scope,
            isSystem: true,
            isActive: true,
            createdById: user.id,
            permissions: {
              create: template.permissions.map((permissionKey) => ({
                permissionKey,
              })),
            },
          },
        });
        if (template.code === 'OWNER') {
          ownerRoleId = role.id;
        }
      }

      await tx.userRole.create({
        data: {
          organizationId: organization.id,
          userId: user.id,
          roleId: ownerRoleId,
          branchId: null,
          assignedById: user.id,
        },
      });

      const trialEndsAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
      await tx.subscription.create({
        data: {
          organizationId: organization.id,
          planId: starterPlan.id,
          status: 'TRIAL',
          billingCycle: 'MONTHLY',
          trialEndsAt,
        },
      });

      await tx.moduleActivation.createMany({
        data: CORE_ENABLED_MODULES.map((moduleKey) => ({
          organizationId: organization.id,
          moduleKey,
          isEnabled: true,
          enabledById: user.id,
          enabledAt: new Date(),
        })),
      });

      await tx.emailVerificationToken.create({
        data: {
          userId: user.id,
          tokenHash: verificationTokenHash,
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        },
      });

      return { user, organization, primaryBranch };
    });

    await this.recordLoginAttempt({
      userId: created.user.id,
      email,
      provider: 'EMAIL_PASSWORD',
      success: true,
      meta,
    });

    await this.auditService.log({
      organizationId: created.organization.id,
      branchId: created.primaryBranch.id,
      actorUserId: created.user.id,
      action: 'AUTH_REGISTERED',
      entityType: 'Organization',
      entityId: created.organization.id,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });

    return this.createSessionAndTokens(
      created.user,
      created.organization.id,
      created.primaryBranch.id,
      meta,
    );
  }

  async login(dto: LoginDto, meta: RequestMeta): Promise<AuthTokenResult> {
    const email = dto.email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({
      where: { email },
    });

    if (
      !user ||
      user.deletedAt !== null ||
      user.status !== 'ACTIVE' ||
      !user.passwordHash
    ) {
      await this.recordLoginAttempt({
        userId: user?.id ?? null,
        email,
        provider: 'EMAIL_PASSWORD',
        success: false,
        failureReason: 'invalid_credentials_or_inactive',
        meta,
      });
      throw new UnauthorizedException('Invalid email or password');
    }

    const isMatch = await this.passwordService.verifyPassword(
      dto.password,
      user.passwordHash,
    );
    if (!isMatch) {
      await this.recordLoginAttempt({
        userId: user.id,
        email,
        provider: 'EMAIL_PASSWORD',
        success: false,
        failureReason: 'password_mismatch',
        meta,
      });
      throw new UnauthorizedException('Invalid email or password');
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    await this.recordLoginAttempt({
      userId: user.id,
      email,
      provider: 'EMAIL_PASSWORD',
      success: true,
      meta,
    });

    const result = await this.createSessionAndTokens(user, null, null, meta);

    await this.auditService.log({
      organizationId: result.context?.organizationId ?? null,
      branchId: result.context?.activeBranchId ?? null,
      actorUserId: user.id,
      action: 'AUTH_LOGIN_SUCCESS',
      entityType: 'User',
      entityId: user.id,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });

    return result;
  }

  getGoogleConfig(): { enabled: boolean; clientId?: string } {
    return {
      enabled: Boolean(this.config.googleClientId),
      ...(this.config.googleClientId
        ? { clientId: this.config.googleClientId }
        : {}),
    };
  }

  async googleAuth(
    dto: GoogleAuthDto,
    meta: RequestMeta,
  ): Promise<AuthTokenResult> {
    if (!this.config.googleClientId) {
      throw new BadRequestException(
        'Google OAuth is not configured on this server',
      );
    }

    if (!dto.idToken && !dto.code) {
      throw new BadRequestException(
        'Either idToken or authorization code is required',
      );
    }

    const client = new OAuth2Client(
      this.config.googleClientId,
      this.config.googleClientSecret,
      this.config.googleRedirectUri,
    );

    let idTokenToVerify = dto.idToken;
    if (!idTokenToVerify && dto.code) {
      if (!this.config.googleClientSecret) {
        throw new BadRequestException(
          'Google OAuth client secret is required for authorization code flow',
        );
      }
      const { tokens } = await client.getToken(dto.code);
      idTokenToVerify = tokens.id_token ?? undefined;
    }

    if (!idTokenToVerify) {
      throw new UnauthorizedException('Unable to obtain Google ID token');
    }

    let googlePayload;
    try {
      const ticket = await client.verifyIdToken({
        idToken: idTokenToVerify,
        audience: this.config.googleClientId,
      });
      googlePayload = ticket.getPayload();
    } catch {
      throw new UnauthorizedException('Invalid Google ID token');
    }

    if (
      !googlePayload ||
      !googlePayload.sub ||
      !googlePayload.email ||
      !googlePayload.email_verified
    ) {
      throw new UnauthorizedException('Google account email must be verified');
    }

    const email = googlePayload.email.toLowerCase();
    let user = await this.prisma.user.findFirst({
      where: {
        OR: [{ googleId: googlePayload.sub }, { email }],
      },
    });

    if (!user || user.deletedAt !== null || user.status !== 'ACTIVE') {
      await this.recordLoginAttempt({
        userId: user?.id ?? null,
        email,
        provider: 'GOOGLE',
        success: false,
        failureReason: 'account_not_found_or_inactive',
        meta,
      });
      throw new ForbiddenException(
        'No active OPTICA account exists for this Google email. Please register or accept an invitation.',
      );
    }

    user = await this.prisma.user.update({
      where: { id: user.id },
      data: {
        googleId: user.googleId ?? googlePayload.sub,
        emailVerifiedAt: user.emailVerifiedAt ?? new Date(),
        lastLoginAt: new Date(),
      },
    });

    await this.recordLoginAttempt({
      userId: user.id,
      email,
      provider: 'GOOGLE',
      success: true,
      meta,
    });

    return this.createSessionAndTokens(user, null, null, meta);
  }

  async refreshTokens(
    rawRefreshToken: string,
    meta: RequestMeta,
  ): Promise<AuthTokenResult> {
    if (!rawRefreshToken) {
      throw new UnauthorizedException('Refresh token is required');
    }

    let payload: RefreshTokenPayload;
    try {
      payload = await this.jwtService.verifyAsync<RefreshTokenPayload>(
        rawRefreshToken,
        {
          secret: this.config.jwtRefreshSecret,
        },
      );
    } catch {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    if (payload.type !== 'refresh' || !payload.sid || !payload.sub) {
      throw new UnauthorizedException('Invalid refresh token payload');
    }

    const session = await this.prisma.userSession.findUnique({
      where: { id: payload.sid },
      include: { user: true },
    });

    if (!session || session.user.id !== payload.sub) {
      throw new UnauthorizedException('Session not found');
    }

    const incomingHash = this.passwordService.hashToken(rawRefreshToken);
    const isReuseAttempt =
      session.revokedAt !== null || session.refreshTokenHash !== incomingHash;

    if (isReuseAttempt) {
      await this.prisma.userSession.updateMany({
        where: {
          tokenFamily: session.tokenFamily,
          revokedAt: null,
        },
        data: {
          revokedAt: new Date(),
          revokedReason: 'refresh_token_reuse_detected',
        },
      });

      await this.auditService.log({
        organizationId: session.activeOrganizationId,
        branchId: session.activeBranchId,
        actorUserId: session.userId,
        action: 'REFRESH_TOKEN_REUSE_DETECTED',
        entityType: 'UserSession',
        entityId: session.id,
        ipAddress: meta.ipAddress,
        requestId: meta.requestId,
      });

      throw new UnauthorizedException(
        'Refresh token reuse detected; session family revoked',
      );
    }

    if (session.expiresAt <= new Date()) {
      throw new UnauthorizedException('Refresh session has expired');
    }

    if (session.user.deletedAt !== null || session.user.status !== 'ACTIVE') {
      throw new UnauthorizedException('User account is inactive');
    }

    const newRefreshToken = await this.signRefreshToken(
      session.user.id,
      session.id,
    );
    const newRefreshHash = this.passwordService.hashToken(newRefreshToken);
    const newExpiresAt = new Date(
      Date.now() + this.config.jwtRefreshExpiresDays * 24 * 60 * 60 * 1000,
    );

    await this.prisma.userSession.update({
      where: { id: session.id },
      data: {
        refreshTokenHash: newRefreshHash,
        lastUsedAt: new Date(),
        expiresAt: newExpiresAt,
        ipAddress: meta.ipAddress ?? session.ipAddress,
        userAgent: meta.userAgent ?? session.userAgent,
      },
    });

    const accessToken = await this.signAccessToken(
      session.user.id,
      session.user.email,
      session.user.isSuperAdmin,
      session.id,
    );

    const context = await this.safeResolveContext(
      session.user.id,
      session.user.email,
      session.user.isSuperAdmin,
      session.id,
      session.activeOrganizationId ?? undefined,
      session.activeBranchId ?? undefined,
    );

    return {
      accessToken,
      refreshToken: newRefreshToken,
      user: {
        id: session.user.id,
        email: session.user.email,
        firstName: session.user.firstName,
        lastName: session.user.lastName,
        isSuperAdmin: session.user.isSuperAdmin,
        emailVerified: Boolean(session.user.emailVerifiedAt),
      },
      context,
    };
  }

  async logout(
    sessionId: string | undefined,
    userId: string,
    meta: RequestMeta,
  ): Promise<{ loggedOut: true }> {
    if (sessionId) {
      await this.prisma.userSession.updateMany({
        where: {
          id: sessionId,
          userId,
          revokedAt: null,
        },
        data: {
          revokedAt: new Date(),
          revokedReason: 'user_logout',
        },
      });
    }

    await this.auditService.log({
      actorUserId: userId,
      action: 'AUTH_LOGOUT',
      entityType: 'UserSession',
      entityId: sessionId ?? null,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });

    return { loggedOut: true };
  }

  async listSessions(userId: string) {
    return this.prisma.userSession.findMany({
      where: {
        userId,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        activeOrganizationId: true,
        activeBranchId: true,
        ipAddress: true,
        userAgent: true,
        lastUsedAt: true,
        expiresAt: true,
        createdAt: true,
      },
    });
  }

  async revokeSession(
    userId: string,
    targetSessionId: string,
    meta: RequestMeta,
  ): Promise<{ revoked: true }> {
    const updated = await this.prisma.userSession.updateMany({
      where: {
        id: targetSessionId,
        userId,
        revokedAt: null,
      },
      data: {
        revokedAt: new Date(),
        revokedReason: 'manual_session_revocation',
      },
    });

    if (updated.count === 0) {
      throw new NotFoundException('Active session not found');
    }

    await this.auditService.log({
      actorUserId: userId,
      action: 'SESSION_REVOKED',
      entityType: 'UserSession',
      entityId: targetSessionId,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });

    return { revoked: true };
  }

  async revokeAllSessions(
    userId: string,
    meta: RequestMeta,
  ): Promise<{ revokedCount: number }> {
    const result = await this.prisma.userSession.updateMany({
      where: {
        userId,
        revokedAt: null,
      },
      data: {
        revokedAt: new Date(),
        revokedReason: 'revoke_all_sessions',
      },
    });

    await this.auditService.log({
      actorUserId: userId,
      action: 'ALL_SESSIONS_REVOKED',
      entityType: 'User',
      entityId: userId,
      metadata: { revokedCount: result.count },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });

    return { revokedCount: result.count };
  }

  async forgotPassword(
    dto: ForgotPasswordDto,
    meta: RequestMeta,
  ): Promise<{ message: string; resetToken?: string }> {
    const email = dto.email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true, status: true, deletedAt: true },
    });

    let devToken: string | undefined;

    if (user && user.deletedAt === null && user.status === 'ACTIVE') {
      const rawToken = this.passwordService.generateOpaqueToken(32);
      const tokenHash = this.passwordService.hashToken(rawToken);

      await this.prisma.passwordResetToken.create({
        data: {
          userId: user.id,
          tokenHash,
          expiresAt: new Date(Date.now() + 60 * 60 * 1000),
        },
      });

      await this.auditService.log({
        actorUserId: user.id,
        action: 'PASSWORD_RESET_REQUESTED',
        entityType: 'User',
        entityId: user.id,
        ipAddress: meta.ipAddress,
        requestId: meta.requestId,
      });

      if (process.env.NODE_ENV === 'test') {
        devToken = rawToken;
      }
    }

    return {
      message:
        'If an account exists for that email, password reset instructions have been issued.',
      ...(devToken ? { resetToken: devToken } : {}),
    };
  }

  async resetPassword(
    dto: ResetPasswordDto,
    meta: RequestMeta,
  ): Promise<{ reset: true }> {
    const tokenHash = this.passwordService.hashToken(dto.token);
    const record = await this.prisma.passwordResetToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (
      !record ||
      record.usedAt !== null ||
      record.expiresAt <= new Date() ||
      record.user.deletedAt !== null
    ) {
      throw new BadRequestException('Invalid or expired password reset token');
    }

    const newHash = await this.passwordService.hashPassword(dto.newPassword);

    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: record.userId },
        data: { passwordHash: newHash },
      });

      await tx.passwordResetToken.update({
        where: { id: record.id },
        data: { usedAt: new Date() },
      });

      await tx.userSession.updateMany({
        where: { userId: record.userId, revokedAt: null },
        data: {
          revokedAt: new Date(),
          revokedReason: 'password_reset',
        },
      });
    });

    await this.auditService.log({
      actorUserId: record.userId,
      action: 'PASSWORD_RESET_COMPLETED',
      entityType: 'User',
      entityId: record.userId,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });

    return { reset: true };
  }

  async verifyEmail(
    dto: VerifyEmailDto,
    meta: RequestMeta,
  ): Promise<{ verified: true }> {
    const tokenHash = this.passwordService.hashToken(dto.token);
    const record = await this.prisma.emailVerificationToken.findUnique({
      where: { tokenHash },
    });

    if (
      !record ||
      record.verifiedAt !== null ||
      record.expiresAt <= new Date()
    ) {
      throw new BadRequestException(
        'Invalid or expired email verification token',
      );
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.emailVerificationToken.update({
        where: { id: record.id },
        data: { verifiedAt: new Date() },
      });

      await tx.user.update({
        where: { id: record.userId },
        data: { emailVerifiedAt: new Date() },
      });
    });

    await this.auditService.log({
      actorUserId: record.userId,
      action: 'EMAIL_VERIFIED',
      entityType: 'User',
      entityId: record.userId,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });

    return { verified: true };
  }

  async createInvitation(
    tenantContext: FullTenantContext,
    dto: CreateInvitationDto,
    meta: RequestMeta,
  ) {
    const email = dto.email.trim().toLowerCase();

    const role = await this.prisma.role.findFirst({
      where: {
        id: dto.roleId,
        organizationId: tenantContext.organizationId,
        isActive: true,
        deletedAt: null,
      },
      select: { id: true, name: true },
    });
    if (!role) {
      throw new BadRequestException(
        'Selected role does not belong to this organization',
      );
    }

    const branches = await this.prisma.branch.findMany({
      where: {
        id: { in: dto.branchIds },
        organizationId: tenantContext.organizationId,
        isActive: true,
        deletedAt: null,
      },
      select: { id: true },
    });

    if (branches.length !== dto.branchIds.length) {
      throw new BadRequestException(
        'One or more selected branches are invalid or inactive for this organization',
      );
    }

    const rawToken = this.passwordService.generateOpaqueToken(32);
    const tokenHash = this.passwordService.hashToken(rawToken);
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    const invitation = await this.prisma.organizationInvitation.create({
      data: {
        organizationId: tenantContext.organizationId,
        email,
        invitedById: tenantContext.userId,
        roleId: role.id,
        branchIds: dto.branchIds,
        tokenHash,
        status: 'PENDING',
        expiresAt,
      },
      select: {
        id: true,
        email: true,
        status: true,
        expiresAt: true,
        branchIds: true,
      },
    });

    await this.auditService.log({
      organizationId: tenantContext.organizationId,
      branchId: tenantContext.activeBranchId,
      actorUserId: tenantContext.userId,
      action: 'USER_INVITATION_CREATED',
      entityType: 'OrganizationInvitation',
      entityId: invitation.id,
      metadata: {
        invitedEmail: email,
        roleId: role.id,
        branchIds: dto.branchIds,
      },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });

    return {
      invitation,
      ...(process.env.NODE_ENV === 'test' ||
      process.env.NODE_ENV === 'development'
        ? { token: rawToken }
        : {}),
    };
  }

  async getInvitationDetails(rawToken: string) {
    const tokenHash = this.passwordService.hashToken(rawToken);
    const invitation = await this.prisma.organizationInvitation.findUnique({
      where: { tokenHash },
      include: {
        organization: { select: { id: true, name: true, slug: true } },
        role: { select: { id: true, name: true, code: true } },
      },
    });

    if (
      !invitation ||
      invitation.status !== 'PENDING' ||
      invitation.expiresAt <= new Date()
    ) {
      throw new BadRequestException('Invalid or expired invitation token');
    }

    return {
      id: invitation.id,
      email: invitation.email,
      organization: invitation.organization,
      role: invitation.role,
      branchIds: invitation.branchIds,
      expiresAt: invitation.expiresAt,
    };
  }

  async acceptInvitation(
    dto: AcceptInvitationDto,
    meta: RequestMeta,
  ): Promise<AuthTokenResult> {
    const tokenHash = this.passwordService.hashToken(dto.token);
    const invitation = await this.prisma.organizationInvitation.findUnique({
      where: { tokenHash },
      include: {
        role: { select: { id: true, scope: true } },
      },
    });

    if (
      !invitation ||
      invitation.status !== 'PENDING' ||
      invitation.expiresAt <= new Date()
    ) {
      throw new BadRequestException('Invalid or expired invitation token');
    }

    const passwordHash = await this.passwordService.hashPassword(dto.password);
    const defaultBranchId = invitation.branchIds[0] ?? null;

    const user = await this.prisma.$transaction(async (tx) => {
      let existingUser = await tx.user.findUnique({
        where: { email: invitation.email },
      });

      if (existingUser) {
        existingUser = await tx.user.update({
          where: { id: existingUser.id },
          data: {
            passwordHash: existingUser.passwordHash ?? passwordHash,
            emailVerifiedAt: existingUser.emailVerifiedAt ?? new Date(),
            status: 'ACTIVE',
          },
        });
      } else {
        existingUser = await tx.user.create({
          data: {
            email: invitation.email,
            passwordHash,
            firstName: dto.firstName.trim(),
            lastName: dto.lastName.trim(),
            emailVerifiedAt: new Date(),
            status: 'ACTIVE',
          },
        });
      }

      await tx.organizationMembership.upsert({
        where: {
          organizationId_userId: {
            organizationId: invitation.organizationId,
            userId: existingUser.id,
          },
        },
        update: {
          status: 'ACTIVE',
          defaultBranchId,
          joinedAt: new Date(),
        },
        create: {
          organizationId: invitation.organizationId,
          userId: existingUser.id,
          status: 'ACTIVE',
          defaultBranchId,
          joinedAt: new Date(),
        },
      });

      for (let i = 0; i < invitation.branchIds.length; i += 1) {
        const branchId = invitation.branchIds[i];
        await tx.userBranch.upsert({
          where: {
            organizationId_userId_branchId: {
              organizationId: invitation.organizationId,
              userId: existingUser.id,
              branchId,
            },
          },
          update: {},
          create: {
            organizationId: invitation.organizationId,
            userId: existingUser.id,
            branchId,
            isDefault: i === 0,
            assignedById: invitation.invitedById,
          },
        });
      }

      const targetBranchIds =
        invitation.role.scope === 'BRANCH' && invitation.branchIds.length > 0
          ? invitation.branchIds
          : [null];

      for (const targetBranchId of targetBranchIds) {
        const existingRole = await tx.userRole.findFirst({
          where: {
            organizationId: invitation.organizationId,
            userId: existingUser.id,
            roleId: invitation.roleId,
            branchId: targetBranchId,
          },
        });

        if (!existingRole) {
          await tx.userRole.create({
            data: {
              organizationId: invitation.organizationId,
              userId: existingUser.id,
              roleId: invitation.roleId,
              branchId: targetBranchId,
              assignedById: invitation.invitedById,
            },
          });
        }
      }

      await tx.organizationInvitation.update({
        where: { id: invitation.id },
        data: {
          status: 'ACCEPTED',
          acceptedAt: new Date(),
        },
      });

      return existingUser;
    });

    await this.auditService.log({
      organizationId: invitation.organizationId,
      branchId: defaultBranchId,
      actorUserId: user.id,
      action: 'USER_INVITATION_ACCEPTED',
      entityType: 'OrganizationInvitation',
      entityId: invitation.id,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });

    return this.createSessionAndTokens(
      user,
      invitation.organizationId,
      defaultBranchId,
      meta,
    );
  }

  async switchBranch(
    authUser: AuthenticatedUser,
    currentContext: FullTenantContext,
    branchId: string,
    meta: RequestMeta,
  ): Promise<FullTenantContext> {
    const resolved = await this.tenantContextService.resolveForRequest({
      authUser,
      requestedOrganizationId: currentContext.organizationId,
      requestedBranchId: branchId,
      requireBranch: true,
      requestId: meta.requestId,
      ipAddress: meta.ipAddress,
    });

    if (!resolved || !resolved.activeBranchId) {
      throw new ForbiddenException('Unable to switch to selected branch');
    }

    if (authUser.sessionId) {
      await this.prisma.userSession.updateMany({
        where: {
          id: authUser.sessionId,
          userId: authUser.userId,
          revokedAt: null,
        },
        data: {
          activeOrganizationId: resolved.organizationId,
          activeBranchId: resolved.activeBranchId,
          lastUsedAt: new Date(),
        },
      });
    }

    await this.auditService.log({
      organizationId: resolved.organizationId,
      branchId: resolved.activeBranchId,
      actorUserId: authUser.userId,
      action: 'BRANCH_SWITCHED',
      entityType: 'Branch',
      entityId: resolved.activeBranchId,
      metadata: {
        previousBranchId: currentContext.activeBranchId,
        newBranchId: resolved.activeBranchId,
      },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });

    return resolved;
  }

  async getUserProfileAndOrganizations(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        phone: true,
        isSuperAdmin: true,
        emailVerifiedAt: true,
        status: true,
        memberships: {
          where: {
            status: 'ACTIVE',
            organization: { status: 'ACTIVE', deletedAt: null },
          },
          orderBy: { createdAt: 'asc' },
          select: {
            defaultBranchId: true,
            organization: {
              select: {
                id: true,
                name: true,
                slug: true,
                countryCode: true,
                currencyCode: true,
              },
            },
          },
        },
      },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    return {
      user: {
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        phone: user.phone,
        isSuperAdmin: user.isSuperAdmin,
        emailVerified: Boolean(user.emailVerifiedAt),
        status: user.status,
      },
      organizations: user.memberships.map((m) => ({
        ...m.organization,
        defaultBranchId: m.defaultBranchId,
      })),
    };
  }

  private async createSessionAndTokens(
    user: {
      id: string;
      email: string;
      firstName: string;
      lastName: string;
      isSuperAdmin: boolean;
      emailVerifiedAt: Date | null;
    },
    organizationId: string | null,
    branchId: string | null,
    meta: RequestMeta,
  ): Promise<AuthTokenResult> {
    const sessionId = randomUUID();
    const tokenFamily = randomUUID();
    const refreshToken = await this.signRefreshToken(user.id, sessionId);
    const refreshTokenHash = this.passwordService.hashToken(refreshToken);
    const expiresAt = new Date(
      Date.now() + this.config.jwtRefreshExpiresDays * 24 * 60 * 60 * 1000,
    );

    const context = await this.safeResolveContext(
      user.id,
      user.email,
      user.isSuperAdmin,
      sessionId,
      organizationId ?? undefined,
      branchId ?? undefined,
    );

    await this.prisma.userSession.create({
      data: {
        id: sessionId,
        userId: user.id,
        tokenFamily,
        refreshTokenHash,
        activeOrganizationId: context?.organizationId ?? organizationId,
        activeBranchId: context?.activeBranchId ?? branchId,
        ipAddress: meta.ipAddress ?? null,
        userAgent: meta.userAgent ?? null,
        expiresAt,
      },
    });

    const accessToken = await this.signAccessToken(
      user.id,
      user.email,
      user.isSuperAdmin,
      sessionId,
    );

    return {
      accessToken,
      refreshToken,
      user: {
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        isSuperAdmin: user.isSuperAdmin,
        emailVerified: Boolean(user.emailVerifiedAt),
      },
      context,
    };
  }

  private async safeResolveContext(
    userId: string,
    email: string,
    isSuperAdmin: boolean,
    sessionId: string,
    requestedOrganizationId?: string,
    requestedBranchId?: string,
  ): Promise<FullTenantContext | null> {
    try {
      const ctx = await this.tenantContextService.resolveForRequest({
        authUser: { userId, email, isSuperAdmin, sessionId },
        requestedOrganizationId,
        requestedBranchId,
        skipOrganizationCheck: true,
        requireBranch: false,
      });
      return ctx ?? null;
    } catch {
      return null;
    }
  }

  private signAccessToken(
    userId: string,
    email: string,
    isSuperAdmin: boolean,
    sessionId: string,
  ): Promise<string> {
    const expiresIn = this.config
      .jwtAccessExpiresIn as JwtSignOptions['expiresIn'];
    return this.jwtService.signAsync(
      {
        sub: userId,
        email,
        isSuperAdmin,
        sid: sessionId,
        type: 'access',
      },
      {
        secret: this.config.jwtAccessSecret,
        expiresIn,
      },
    );
  }

  private signRefreshToken(userId: string, sessionId: string): Promise<string> {
    return this.jwtService.signAsync(
      {
        sub: userId,
        sid: sessionId,
        jti: this.passwordService.generateOpaqueToken(16),
        type: 'refresh',
      },
      {
        secret: this.config.jwtRefreshSecret,
        expiresIn: `${this.config.jwtRefreshExpiresDays}d`,
      },
    );
  }

  private async ensureStarterPlan() {
    const existing = await this.prisma.subscriptionPlan.findUnique({
      where: { code: 'STARTER' },
    });
    if (existing) {
      return existing;
    }

    return this.prisma.subscriptionPlan.create({
      data: {
        code: 'STARTER',
        name: 'Starter Optical Plan',
        description: 'Multi-branch optical retail & clinic starter plan',
        maxBranches: 3,
        maxUsers: 15,
        includedModules: [
          ...CORE_ENABLED_MODULES,
          OPTICA_MODULE_KEYS.CUSTOMERS,
          OPTICA_MODULE_KEYS.CATALOG,
          OPTICA_MODULE_KEYS.INVENTORY,
          OPTICA_MODULE_KEYS.SALES,
        ],
        monthlyPrice: new Prisma.Decimal('1499.00'),
        annualPrice: new Prisma.Decimal('14990.00'),
        currencyCode: 'INR',
        isActive: true,
      },
    });
  }

  private async generateUniqueSlug(name: string): Promise<string> {
    const base =
      name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 80) || 'optica-org';

    const existing = await this.prisma.organization.findUnique({
      where: { slug: base },
      select: { id: true },
    });
    if (!existing) {
      return base;
    }

    return `${base}-${this.passwordService.generateOpaqueToken(4).toLowerCase()}`;
  }

  private async recordLoginAttempt(input: {
    userId: string | null;
    email: string;
    provider: 'EMAIL_PASSWORD' | 'GOOGLE';
    success: boolean;
    failureReason?: string;
    meta: RequestMeta;
  }): Promise<void> {
    await this.prisma.loginHistory.create({
      data: {
        userId: input.userId,
        email: input.email,
        provider: input.provider,
        success: input.success,
        failureReason: input.failureReason ?? null,
        ipAddress: input.meta.ipAddress ?? null,
        userAgent: input.meta.userAgent ?? null,
      },
    });
  }
}
