import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import { DEFAULT_CUSTOMER_PORTAL_PERMISSIONS } from '@optica/shared';
import { PrismaService } from '../../../database/prisma.service';
import {
  IS_PORTAL_PUBLIC_KEY,
  PortalRequestUser,
  REQUIRE_PORTAL_ORG_KEY,
} from '../decorators/portal-security.decorators';

interface PortalJwtPayload {
  sub: string;
  email: string;
  sessionId: string;
  tokenScope: string;
  type: string;
}

type PortalHttpRequest = Request & { portalUser?: PortalRequestUser };

@Injectable()
export class CustomerPortalAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(
      IS_PORTAL_PUBLIC_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<PortalHttpRequest>();
    const authHeader = request.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('Customer portal bearer token required');
    }

    const token = authHeader.slice(7).trim();
    const secret =
      this.configService.get<string>('PORTAL_JWT_SECRET') ??
      this.configService.get<string>('auth.jwtAccessSecret') ??
      this.configService.get<string>('JWT_ACCESS_SECRET') ??
      this.configService.get<string>('JWT_SECRET');
    if (!secret) {
      throw new UnauthorizedException('JWT configuration missing');
    }

    let payload: PortalJwtPayload;
    try {
      payload = this.jwtService.verify<PortalJwtPayload>(token, { secret });
    } catch {
      throw new UnauthorizedException('Invalid or expired portal token');
    }

    if (
      payload.tokenScope !== 'PORTAL' ||
      payload.type !== 'portal_access' ||
      !payload.sub ||
      !payload.sessionId
    ) {
      throw new UnauthorizedException(
        'Staff or platform tokens are not permitted on customer portal routes',
      );
    }

    const session = await this.prisma.customerPortalSession.findUnique({
      where: { id: payload.sessionId },
      include: { portalAccount: true },
    });

    if (
      !session ||
      session.revokedAt ||
      session.expiresAt <= new Date() ||
      session.portalAccountId !== payload.sub
    ) {
      throw new UnauthorizedException(
        'Portal session has expired or been revoked',
      );
    }

    if (session.portalAccount.status !== 'ACTIVE') {
      throw new ForbiddenException('Customer portal account is not active');
    }

    const headerOrgId = request.headers['x-organization-id'];
    const requestedOrgId =
      typeof headerOrgId === 'string' && headerOrgId.trim()
        ? headerOrgId.trim()
        : session.activeOrganizationId;

    let verifiedCustomerId: string | null = null;
    let verifiedOrgId: string | null = null;

    if (requestedOrgId) {
      const link = await this.prisma.customerPortalLink.findUnique({
        where: {
          portalAccountId_organizationId: {
            portalAccountId: session.portalAccountId,
            organizationId: requestedOrgId,
          },
        },
        include: {
          organization: { select: { status: true } },
          customer: { select: { status: true } },
        },
      });

      if (
        !link ||
        link.revokedAt ||
        !link.isVerified ||
        link.organization.status !== 'ACTIVE' ||
        link.customer.status !== 'ACTIVE'
      ) {
        throw new ForbiddenException(
          'Customer is not linked or authorized for the requested organization',
        );
      }

      verifiedOrgId = link.organizationId;
      verifiedCustomerId = link.customerId;
    }

    const requireOrg =
      this.reflector.getAllAndOverride<boolean>(REQUIRE_PORTAL_ORG_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) ?? true;

    if (requireOrg && (!verifiedOrgId || !verifiedCustomerId)) {
      throw new ForbiddenException(
        'Active verified organization link is required for this portal resource',
      );
    }

    request.portalUser = {
      portalAccountId: session.portalAccount.id,
      email: session.portalAccount.email,
      fullName: session.portalAccount.fullName,
      sessionId: session.id,
      organizationId: verifiedOrgId,
      customerId: verifiedCustomerId,
      permissions: DEFAULT_CUSTOMER_PORTAL_PERMISSIONS,
      tokenScope: 'PORTAL',
    };

    return true;
  }
}
