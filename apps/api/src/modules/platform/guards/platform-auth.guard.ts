import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { PLATFORM_ROLE_PERMISSIONS, PlatformRole } from '@optica/shared';
import { PrismaService } from '../../../database/prisma.service';
import type { Request } from 'express';
import {
  IS_PLATFORM_PUBLIC_KEY,
  PlatformRequestUser,
} from '../decorators/platform-security.decorators';

type PlatformAuthHttpRequest = Request & {
  platformAdmin?: PlatformRequestUser;
};

interface PlatformJwtPayload {
  sub: string;
  email: string;
  role: PlatformRole;
  sessionId: string;
  tokenScope: string;
  type: string;
}

@Injectable()
export class PlatformAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(
      IS_PLATFORM_PUBLIC_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (isPublic) {
      return true;
    }

    const request = context
      .switchToHttp()
      .getRequest<PlatformAuthHttpRequest>();
    const authHeader = request.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('Platform bearer token is required');
    }

    const token = authHeader.slice(7).trim();
    const secret =
      this.configService.get<string>('PLATFORM_JWT_SECRET') ??
      this.configService.get<string>('auth.jwtAccessSecret') ??
      this.configService.get<string>('JWT_ACCESS_SECRET') ??
      this.configService.get<string>('JWT_SECRET');
    if (!secret) {
      throw new UnauthorizedException('JWT configuration missing');
    }

    let payload: PlatformJwtPayload;
    try {
      payload = this.jwtService.verify<PlatformJwtPayload>(token, { secret });
    } catch {
      throw new UnauthorizedException('Invalid or expired platform token');
    }

    if (
      payload.tokenScope !== 'PLATFORM' ||
      payload.type !== 'platform_access' ||
      !payload.sub ||
      !payload.sessionId
    ) {
      throw new UnauthorizedException(
        'Organization or non-platform token is not valid on platform routes',
      );
    }

    const session = await this.prisma.platformSession.findUnique({
      where: { id: payload.sessionId },
      include: { admin: true },
    });

    if (
      !session ||
      session.revokedAt ||
      session.expiresAt <= new Date() ||
      session.adminId !== payload.sub
    ) {
      throw new UnauthorizedException(
        'Platform session has expired or been revoked',
      );
    }

    if (session.admin.status !== 'ACTIVE') {
      throw new UnauthorizedException(
        'Platform administrator account is not active',
      );
    }

    const role = session.admin.role;
    const rolePermissions = PLATFORM_ROLE_PERMISSIONS[role] ?? [];
    const customPermissions = Array.isArray(session.admin.customPermissions)
      ? (session.admin.customPermissions as string[])
      : [];

    const user: PlatformRequestUser = {
      id: session.admin.id,
      email: session.admin.email,
      fullName: session.admin.fullName,
      role,
      permissions: Array.from(
        new Set([...rolePermissions, ...customPermissions]),
      ),
      sessionId: session.id,
      tokenScope: 'PLATFORM',
    };

    request.platformAdmin = user;
    return true;
  }
}
