import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import {
  createHash,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from 'node:crypto';
import { PrismaService } from '../../database/prisma.service';
import { PortalRequestUser } from './decorators/portal-security.decorators';
import {
  PortalAcceptInviteDto,
  PortalForgotPasswordDto,
  PortalLoginDto,
  PortalRegisterDto,
  PortalResetPasswordDto,
  PortalSelectOrganizationDto,
  PortalVerifyEmailDto,
} from './dto/customer-portal.dto';

@Injectable()
export class CustomerPortalAuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  hashPassword(password: string): string {
    const salt = randomBytes(16).toString('hex');
    const hash = scryptSync(password, salt, 64).toString('hex');
    return `${salt}:${hash}`;
  }

  verifyPassword(password: string, storedHash: string): boolean {
    const [salt, keyHex] = storedHash.split(':');
    if (!salt || !keyHex) return false;
    const derived = scryptSync(password, salt, 64);
    const stored = Buffer.from(keyHex, 'hex');
    if (derived.length !== stored.length) return false;
    return timingSafeEqual(derived, stored);
  }

  hashToken(raw: string): string {
    return createHash('sha256').update(raw).digest('hex');
  }

  private getSigningSecret(): string {
    const secret =
      this.configService.get<string>('PORTAL_JWT_SECRET') ??
      this.configService.get<string>('auth.jwtAccessSecret') ??
      this.configService.get<string>('JWT_ACCESS_SECRET') ??
      this.configService.get<string>('JWT_SECRET');
    if (!secret) {
      throw new UnauthorizedException('JWT signing secret not configured');
    }
    return secret;
  }

  private async issueSession(
    account: {
      id: string;
      email: string;
      fullName: string;
      emailVerifiedAt: Date | null;
    },
    activeOrganizationId: string | null,
    meta?: { ipAddress?: string; userAgent?: string },
  ) {
    const rawRefresh = randomBytes(48).toString('hex');
    const refreshTokenHash = this.hashToken(rawRefresh);
    const expiresAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);

    const session = await this.prisma.customerPortalSession.create({
      data: {
        portalAccountId: account.id,
        activeOrganizationId,
        refreshTokenHash,
        ipAddress: meta?.ipAddress ?? null,
        userAgent: meta?.userAgent ?? null,
        expiresAt,
      },
    });

    const accessToken = this.jwtService.sign(
      {
        sub: account.id,
        email: account.email,
        sessionId: session.id,
        tokenScope: 'PORTAL',
        type: 'portal_access',
      },
      {
        secret: this.getSigningSecret(),
        expiresIn: 900,
      },
    );

    const links = await this.prisma.customerPortalLink.findMany({
      where: {
        portalAccountId: account.id,
        revokedAt: null,
        isVerified: true,
      },
      include: {
        organization: { select: { id: true, name: true, status: true } },
        customer: {
          select: { id: true, customerNumber: true, displayName: true },
        },
      },
    });

    return {
      accessToken,
      refreshToken: rawRefresh,
      sessionId: session.id,
      activeOrganizationId,
      account: {
        id: account.id,
        email: account.email,
        fullName: account.fullName,
        emailVerified: Boolean(account.emailVerifiedAt),
      },
      organizations: links.map((l) => ({
        organizationId: l.organizationId,
        organizationName: l.organization.name,
        organizationStatus: l.organization.status,
        customerId: l.customerId,
        customerNumber: l.customer.customerNumber,
        displayName: l.customer.displayName,
      })),
    };
  }

  async register(
    dto: PortalRegisterDto,
    meta?: { ipAddress?: string; userAgent?: string },
  ) {
    const normalizedEmail = dto.email.trim().toLowerCase();
    const existing = await this.prisma.customerPortalAccount.findUnique({
      where: { normalizedEmail },
    });
    if (existing) {
      throw new ConflictException(
        'A customer portal account with this email already exists',
      );
    }

    const rawVerifyToken = randomBytes(24).toString('hex');
    const emailVerifyTokenHash = this.hashToken(rawVerifyToken);

    const { account, activeOrgId } = await this.prisma.$transaction(
      async (tx) => {
        const created = await tx.customerPortalAccount.create({
          data: {
            email: normalizedEmail,
            normalizedEmail,
            passwordHash: this.hashPassword(dto.password),
            fullName: dto.fullName.trim(),
            phone: dto.phone?.trim() ?? null,
            emailVerifyTokenHash,
            status: 'ACTIVE',
          },
        });

        let linkedOrgId: string | null = null;
        if (dto.inviteToken) {
          const inviteHash = this.hashToken(dto.inviteToken);
          const invite = await tx.customerPortalInvitation.findUnique({
            where: { tokenHash: inviteHash },
          });
          if (
            !invite ||
            invite.revokedAt ||
            invite.acceptedAt ||
            invite.expiresAt <= new Date()
          ) {
            throw new BadRequestException(
              'Invalid or expired customer portal invitation token',
            );
          }

          await tx.customerPortalLink.create({
            data: {
              portalAccountId: created.id,
              organizationId: invite.organizationId,
              customerId: invite.customerId,
              isVerified: true,
            },
          });

          await tx.customerPortalInvitation.update({
            where: { id: invite.id },
            data: { acceptedAt: new Date() },
          });

          await tx.customerPortalAccount.update({
            where: { id: created.id },
            data: { emailVerifiedAt: new Date() },
          });

          linkedOrgId = invite.organizationId;
        }

        return { account: created, activeOrgId: linkedOrgId };
      },
    );

    const session = await this.issueSession(account, activeOrgId, meta);
    return {
      ...session,
      verificationToken: dto.inviteToken ? undefined : rawVerifyToken,
    };
  }

  async login(
    dto: PortalLoginDto,
    meta?: { ipAddress?: string; userAgent?: string },
  ) {
    const normalizedEmail = dto.email.trim().toLowerCase();
    const account = await this.prisma.customerPortalAccount.findUnique({
      where: { normalizedEmail },
    });
    if (!account || !this.verifyPassword(dto.password, account.passwordHash)) {
      throw new UnauthorizedException('Invalid email or password');
    }
    if (account.status !== 'ACTIVE') {
      throw new ForbiddenException(`Portal account is ${account.status}`);
    }

    const links = await this.prisma.customerPortalLink.findMany({
      where: {
        portalAccountId: account.id,
        revokedAt: null,
        isVerified: true,
      },
      orderBy: { linkedAt: 'asc' },
    });

    let activeOrganizationId: string | null = links[0]?.organizationId ?? null;
    if (dto.organizationId) {
      const matched = links.find(
        (l) => l.organizationId === dto.organizationId,
      );
      if (!matched) {
        throw new ForbiddenException(
          'No verified relationship with requested organization',
        );
      }
      activeOrganizationId = matched.organizationId;
    }

    await this.prisma.customerPortalAccount.update({
      where: { id: account.id },
      data: {
        lastLoginAt: new Date(),
        lastLoginIp: meta?.ipAddress ?? null,
      },
    });

    return this.issueSession(account, activeOrganizationId, meta);
  }

  async refresh(
    rawRefreshToken: string,
    meta?: { ipAddress?: string; userAgent?: string },
  ) {
    const hash = this.hashToken(rawRefreshToken);
    const session = await this.prisma.customerPortalSession.findUnique({
      where: { refreshTokenHash: hash },
      include: { portalAccount: true },
    });

    if (
      !session ||
      session.revokedAt ||
      session.expiresAt <= new Date() ||
      session.portalAccount.status !== 'ACTIVE'
    ) {
      throw new UnauthorizedException(
        'Invalid or expired portal refresh token',
      );
    }

    await this.prisma.customerPortalSession.update({
      where: { id: session.id },
      data: { revokedAt: new Date() },
    });

    return this.issueSession(
      session.portalAccount,
      session.activeOrganizationId,
      meta,
    );
  }

  async logout(user: PortalRequestUser) {
    await this.prisma.customerPortalSession.updateMany({
      where: { id: user.sessionId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return { loggedOut: true };
  }

  async verifyEmail(dto: PortalVerifyEmailDto) {
    const tokenHash = this.hashToken(dto.token);
    const account = await this.prisma.customerPortalAccount.findFirst({
      where: { emailVerifyTokenHash: tokenHash },
    });
    if (!account) {
      throw new BadRequestException('Invalid email verification token');
    }

    await this.prisma.customerPortalAccount.update({
      where: { id: account.id },
      data: {
        emailVerifiedAt: new Date(),
        emailVerifyTokenHash: null,
      },
    });
    return { verified: true };
  }

  async forgotPassword(dto: PortalForgotPasswordDto) {
    const normalizedEmail = dto.email.trim().toLowerCase();
    const account = await this.prisma.customerPortalAccount.findUnique({
      where: { normalizedEmail },
    });
    if (!account) {
      return { requested: true };
    }

    const rawResetToken = randomBytes(24).toString('hex');
    await this.prisma.customerPortalAccount.update({
      where: { id: account.id },
      data: {
        passwordResetTokenHash: this.hashToken(rawResetToken),
        passwordResetExpiresAt: new Date(Date.now() + 60 * 60 * 1000),
      },
    });

    return { requested: true, resetToken: rawResetToken };
  }

  async resetPassword(dto: PortalResetPasswordDto) {
    const tokenHash = this.hashToken(dto.token);
    const account = await this.prisma.customerPortalAccount.findFirst({
      where: {
        passwordResetTokenHash: tokenHash,
        passwordResetExpiresAt: { gt: new Date() },
      },
    });
    if (!account) {
      throw new BadRequestException('Invalid or expired password reset token');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.customerPortalAccount.update({
        where: { id: account.id },
        data: {
          passwordHash: this.hashPassword(dto.newPassword),
          passwordResetTokenHash: null,
          passwordResetExpiresAt: null,
        },
      });
      await tx.customerPortalSession.updateMany({
        where: { portalAccountId: account.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    });

    return { reset: true };
  }

  async acceptOrganizationInvite(
    user: PortalRequestUser,
    dto: PortalAcceptInviteDto,
  ) {
    const tokenHash = this.hashToken(dto.inviteToken);
    const invite = await this.prisma.customerPortalInvitation.findUnique({
      where: { tokenHash },
    });
    if (
      !invite ||
      invite.revokedAt ||
      invite.acceptedAt ||
      invite.expiresAt <= new Date()
    ) {
      throw new BadRequestException('Invalid or expired invitation');
    }

    const link = await this.prisma.$transaction(async (tx) => {
      const createdLink = await tx.customerPortalLink.upsert({
        where: {
          portalAccountId_organizationId: {
            portalAccountId: user.portalAccountId,
            organizationId: invite.organizationId,
          },
        },
        update: {
          customerId: invite.customerId,
          isVerified: true,
          revokedAt: null,
        },
        create: {
          portalAccountId: user.portalAccountId,
          organizationId: invite.organizationId,
          customerId: invite.customerId,
          isVerified: true,
        },
      });

      await tx.customerPortalInvitation.update({
        where: { id: invite.id },
        data: { acceptedAt: new Date() },
      });

      await tx.customerPortalSession.update({
        where: { id: user.sessionId },
        data: { activeOrganizationId: invite.organizationId },
      });

      return createdLink;
    });

    return link;
  }

  async listOrganizations(user: PortalRequestUser) {
    const links = await this.prisma.customerPortalLink.findMany({
      where: {
        portalAccountId: user.portalAccountId,
        revokedAt: null,
        isVerified: true,
      },
      include: {
        organization: { select: { id: true, name: true, status: true } },
        customer: {
          select: { id: true, customerNumber: true, displayName: true },
        },
      },
    });

    return links.map((l) => ({
      organizationId: l.organizationId,
      organizationName: l.organization.name,
      organizationStatus: l.organization.status,
      customerId: l.customerId,
      customerNumber: l.customer.customerNumber,
      displayName: l.customer.displayName,
      isActiveSelection: l.organizationId === user.organizationId,
    }));
  }

  async selectOrganization(
    user: PortalRequestUser,
    dto: PortalSelectOrganizationDto,
  ) {
    const link = await this.prisma.customerPortalLink.findUnique({
      where: {
        portalAccountId_organizationId: {
          portalAccountId: user.portalAccountId,
          organizationId: dto.organizationId,
        },
      },
      include: {
        organization: { select: { id: true, name: true, status: true } },
      },
    });

    if (
      !link ||
      link.revokedAt ||
      !link.isVerified ||
      link.organization.status !== 'ACTIVE'
    ) {
      throw new NotFoundException(
        'Verified active organization link not found for this customer',
      );
    }

    await this.prisma.customerPortalSession.update({
      where: { id: user.sessionId },
      data: { activeOrganizationId: dto.organizationId },
    });

    return {
      organizationId: link.organizationId,
      organizationName: link.organization.name,
      customerId: link.customerId,
    };
  }
}
