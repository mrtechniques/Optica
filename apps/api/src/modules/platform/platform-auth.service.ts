import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import {
  createHash,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from 'node:crypto';
import { PLATFORM_ROLE_PERMISSIONS, PlatformRole } from '@optica/shared';
import { PrismaService } from '../../database/prisma.service';
import {
  PlatformAcceptInviteDto,
  PlatformBootstrapDto,
  PlatformLoginDto,
  PlatformRefreshDto,
} from './dto/platform.dto';
import { PlatformAuditService } from './platform-audit.service';
import { PlatformRequestUser } from './decorators/platform-security.decorators';

@Injectable()
export class PlatformAuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly auditService: PlatformAuditService,
  ) {}

  hashPassword(password: string): string {
    const salt = randomBytes(16).toString('hex');
    const hash = scryptSync(password, salt, 64).toString('hex');
    return `${salt}:${hash}`;
  }

  verifyPassword(password: string, storedHash: string): boolean {
    const parts = storedHash.split(':');
    if (parts.length !== 2) {
      return false;
    }
    const [salt, keyHex] = parts;
    if (!salt || !keyHex) {
      return false;
    }
    const derived = scryptSync(password, salt, 64);
    const stored = Buffer.from(keyHex, 'hex');
    if (derived.length !== stored.length) {
      return false;
    }
    return timingSafeEqual(derived, stored);
  }

  hashOpaqueToken(rawToken: string): string {
    return createHash('sha256').update(rawToken).digest('hex');
  }

  private getSigningSecret(): string {
    const secret =
      this.configService.get<string>('PLATFORM_JWT_SECRET') ??
      this.configService.get<string>('auth.jwtAccessSecret') ??
      this.configService.get<string>('JWT_ACCESS_SECRET') ??
      this.configService.get<string>('JWT_SECRET');
    if (!secret) {
      throw new UnauthorizedException(
        'Platform JWT signing secret is not configured',
      );
    }
    return secret;
  }

  private async createSessionTokens(
    admin: {
      id: string;
      email: string;
      fullName: string;
      role: string;
      customPermissions: unknown;
    },
    meta?: { ipAddress?: string; userAgent?: string },
  ) {
    const secret = this.getSigningSecret();

    const rawRefresh = randomBytes(48).toString('hex');
    const refreshHash = this.hashOpaqueToken(rawRefresh);
    const refreshDays = Number(
      this.configService.get<string>('PLATFORM_REFRESH_DAYS') ?? '7',
    );
    const expiresAt = new Date(
      Date.now() + Math.max(1, refreshDays) * 24 * 60 * 60 * 1000,
    );

    const session = await this.prisma.platformSession.create({
      data: {
        adminId: admin.id,
        refreshToken: refreshHash,
        ipAddress: meta?.ipAddress ?? null,
        userAgent: meta?.userAgent ?? null,
        expiresAt,
      },
    });

    const role = admin.role as PlatformRole;
    const accessTtlSeconds = Number(
      this.configService.get<string>('PLATFORM_JWT_EXPIRES_SECONDS') ?? '900',
    );
    const accessToken = this.jwtService.sign(
      {
        sub: admin.id,
        email: admin.email,
        role,
        sessionId: session.id,
        tokenScope: 'PLATFORM',
        type: 'platform_access',
      },
      {
        secret,
        expiresIn: accessTtlSeconds,
      },
    );

    const rolePermissions = PLATFORM_ROLE_PERMISSIONS[role] ?? [];
    const customPermissions = Array.isArray(admin.customPermissions)
      ? (admin.customPermissions as string[])
      : [];

    return {
      accessToken,
      refreshToken: rawRefresh,
      sessionId: session.id,
      expiresAt: expiresAt.toISOString(),
      admin: {
        id: admin.id,
        email: admin.email,
        fullName: admin.fullName,
        role,
        permissions: Array.from(
          new Set([...rolePermissions, ...customPermissions]),
        ),
      },
    };
  }

  async getBootstrapStatus() {
    const count = await this.prisma.platformAdministrator.count();
    return {
      requiresBootstrap: count === 0,
      adminCount: count,
    };
  }

  async bootstrap(
    dto: PlatformBootstrapDto,
    meta?: { ipAddress?: string; userAgent?: string },
  ) {
    const existingCount = await this.prisma.platformAdministrator.count();
    if (existingCount > 0) {
      throw new ConflictException(
        'Platform bootstrap is permanently disabled once an administrator exists',
      );
    }

    const expectedSecret = this.configService.get<string>(
      'PLATFORM_BOOTSTRAP_SECRET',
    );
    if (!expectedSecret) {
      throw new ForbiddenException(
        'PLATFORM_BOOTSTRAP_SECRET is not configured on this server',
      );
    }

    const expectedBuf = Buffer.from(expectedSecret, 'utf8');
    const providedBuf = Buffer.from(dto.bootstrapSecret, 'utf8');
    if (
      expectedBuf.length !== providedBuf.length ||
      !timingSafeEqual(expectedBuf, providedBuf)
    ) {
      throw new ForbiddenException('Invalid platform bootstrap secret');
    }

    const email = dto.email.trim().toLowerCase();
    const admin = await this.prisma.platformAdministrator.create({
      data: {
        email,
        fullName: dto.fullName.trim(),
        phone: dto.phone?.trim() ?? null,
        passwordHash: this.hashPassword(dto.password),
        role: 'SUPER_ADMIN',
        status: 'ACTIVE',
      },
    });

    await this.auditService.record({
      actorAdminId: admin.id,
      actorEmail: admin.email,
      actorRole: admin.role,
      action: 'PLATFORM_BOOTSTRAP_SUPER_ADMIN',
      resourceType: 'PlatformAdministrator',
      resourceId: admin.id,
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
      metadata: { email: admin.email },
    });

    return this.createSessionTokens(admin, meta);
  }

  async login(
    dto: PlatformLoginDto,
    meta?: { ipAddress?: string; userAgent?: string },
  ) {
    const email = dto.email.trim().toLowerCase();
    const admin = await this.prisma.platformAdministrator.findUnique({
      where: { email },
    });

    if (!admin || !this.verifyPassword(dto.password, admin.passwordHash)) {
      await this.auditService.record({
        actorEmail: email,
        action: 'PLATFORM_LOGIN_FAILED',
        resourceType: 'PlatformSession',
        ipAddress: meta?.ipAddress,
        userAgent: meta?.userAgent,
        metadata: { email },
      });
      throw new UnauthorizedException('Invalid platform credentials');
    }

    if (admin.status !== 'ACTIVE') {
      throw new ForbiddenException(
        `Platform administrator account is ${admin.status}`,
      );
    }

    await this.prisma.platformAdministrator.update({
      where: { id: admin.id },
      data: {
        lastLoginAt: new Date(),
        lastLoginIp: meta?.ipAddress ?? null,
      },
    });

    const tokens = await this.createSessionTokens(admin, meta);

    await this.auditService.record({
      actorAdminId: admin.id,
      actorEmail: admin.email,
      actorRole: admin.role,
      action: 'PLATFORM_LOGIN_SUCCESS',
      resourceType: 'PlatformSession',
      resourceId: tokens.sessionId,
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
    });

    return tokens;
  }

  async refresh(
    dto: PlatformRefreshDto,
    meta?: { ipAddress?: string; userAgent?: string },
  ) {
    const refreshHash = this.hashOpaqueToken(dto.refreshToken);
    const session = await this.prisma.platformSession.findUnique({
      where: { refreshToken: refreshHash },
      include: { admin: true },
    });

    if (
      !session ||
      session.revokedAt ||
      session.expiresAt <= new Date() ||
      session.admin.status !== 'ACTIVE'
    ) {
      throw new UnauthorizedException(
        'Invalid or expired platform refresh token',
      );
    }

    await this.prisma.platformSession.update({
      where: { id: session.id },
      data: { revokedAt: new Date() },
    });

    return this.createSessionTokens(session.admin, meta);
  }

  async logout(
    admin: PlatformRequestUser,
    meta?: { ipAddress?: string; userAgent?: string },
  ) {
    await this.prisma.platformSession.updateMany({
      where: { id: admin.sessionId, revokedAt: null },
      data: { revokedAt: new Date() },
    });

    await this.auditService.record({
      actorAdminId: admin.id,
      actorEmail: admin.email,
      actorRole: admin.role,
      action: 'PLATFORM_LOGOUT',
      resourceType: 'PlatformSession',
      resourceId: admin.sessionId,
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
    });

    return { loggedOut: true };
  }

  async acceptInvitation(
    dto: PlatformAcceptInviteDto,
    meta?: { ipAddress?: string; userAgent?: string },
  ) {
    const tokenHash = this.hashOpaqueToken(dto.token);
    const invite = await this.prisma.platformInvitation.findUnique({
      where: { tokenHash },
    });

    if (!invite) {
      throw new NotFoundException('Platform invitation not found');
    }
    if (invite.revokedAt) {
      throw new BadRequestException('Platform invitation has been revoked');
    }
    if (invite.acceptedAt) {
      throw new ConflictException('Platform invitation already accepted');
    }
    if (invite.expiresAt <= new Date()) {
      throw new BadRequestException('Platform invitation has expired');
    }

    const existing = await this.prisma.platformAdministrator.findUnique({
      where: { email: invite.email },
    });
    if (existing) {
      throw new ConflictException(
        'A platform administrator with this email already exists',
      );
    }

    const admin = await this.prisma.$transaction(async (tx) => {
      const created = await tx.platformAdministrator.create({
        data: {
          email: invite.email,
          fullName: dto.fullName?.trim() || invite.fullName,
          phone: dto.phone?.trim() ?? null,
          passwordHash: this.hashPassword(dto.password),
          role: invite.role,
          status: 'ACTIVE',
          customPermissions: invite.customPermissions ?? undefined,
          createdById: invite.invitedById,
        },
      });

      await tx.platformInvitation.update({
        where: { id: invite.id },
        data: { acceptedAt: new Date() },
      });

      return created;
    });

    await this.auditService.record({
      actorAdminId: admin.id,
      actorEmail: admin.email,
      actorRole: admin.role,
      action: 'PLATFORM_INVITE_ACCEPTED',
      resourceType: 'PlatformAdministrator',
      resourceId: admin.id,
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
      metadata: { invitationId: invite.id },
    });

    return this.createSessionTokens(admin, meta);
  }

  async getMe(admin: PlatformRequestUser) {
    const record = await this.prisma.platformAdministrator.findUnique({
      where: { id: admin.id },
      select: {
        id: true,
        email: true,
        fullName: true,
        phone: true,
        role: true,
        status: true,
        customPermissions: true,
        lastLoginAt: true,
        createdAt: true,
      },
    });
    if (!record) {
      throw new NotFoundException('Platform administrator not found');
    }
    return {
      ...record,
      permissions: admin.permissions,
    };
  }
}
