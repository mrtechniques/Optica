import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import {
  API_PREFIX,
  ApiSuccessResponse,
  CONTEXT_HEADERS,
  OPTICA_PERMISSIONS,
} from '@optica/shared';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';
import { ResponseInterceptor } from '../src/common/interceptors/response.interceptor';
import { StructuredLoggerService } from '../src/common/logger/structured-logger.service';
import { PasswordService } from '../src/core/auth/password.service';
import { PrismaService } from '../src/database/prisma.service';

const hasDatabase = Boolean(process.env.DATABASE_URL);
const describeIfDb = hasDatabase ? describe : describe.skip;

interface AuthPayload {
  accessToken: string;
  refreshToken: string;
  user: {
    id: string;
    email: string;
    emailVerified: boolean;
    passwordHash?: string;
  };
  context: {
    organizationId: string;
    activeBranchId: string | null;
    authorizedBranchIds: string[];
  } | null;
}

describeIfDb('Module 01 Auth, Multi-Tenant & Multi-Branch (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let passwordService: PasswordService;

  const createdUserEmails: string[] = [];
  const createdOrgIds: string[] = [];

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    prisma = app.get(PrismaService);
    passwordService = app.get(PasswordService);
    const logger = app.get(StructuredLoggerService);

    app.setGlobalPrefix(API_PREFIX);
    app.use(cookieParser());
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    app.useGlobalFilters(new AllExceptionsFilter(logger));
    app.useGlobalInterceptors(new ResponseInterceptor());

    await app.init();
  });

  afterAll(async () => {
    if (prisma) {
      if (createdOrgIds.length > 0) {
        await prisma.organization.deleteMany({
          where: { id: { in: createdOrgIds } },
        });
      }
      if (createdUserEmails.length > 0) {
        await prisma.user.deleteMany({
          where: { email: { in: createdUserEmails } },
        });
      }
    }
    if (app) {
      await app.close();
    }
  });

  it('verifies full auth lifecycle, security controls, branch quotas, and multi-tenant isolation', async () => {
    const suffix = Date.now().toString(36);
    const ownerAEmail = `owner-a-${suffix}@optica.test`;
    const ownerBEmail = `owner-b-${suffix}@optica.test`;
    const managerEmail = `manager-${suffix}@optica.test`;
    const staffEmail = `staff-${suffix}@optica.test`;
    createdUserEmails.push(ownerAEmail, ownerBEmail, managerEmail, staffEmail);

    // 1. Register Organization A & Owner A; verify password hash & HTTP-only cookies
    const regA = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        firstName: 'Aarav',
        lastName: 'Owner',
        email: ownerAEmail,
        password: 'Password123!',
        organizationName: `Org Alpha ${suffix}`,
        branchName: 'Alpha HQ',
      })
      .expect(201);

    const bodyA = (regA.body as ApiSuccessResponse<AuthPayload>).data;
    const orgAId = bodyA.context!.organizationId;
    const branchA1Id = bodyA.context!.activeBranchId!;
    createdOrgIds.push(orgAId);

    expect(bodyA.user.passwordHash).toBeUndefined();
    const cookies = regA.headers['set-cookie'] as unknown as string[];
    expect(
      cookies.some(
        (c) => c.includes('optica_access_token=') && c.includes('HttpOnly'),
      ),
    ).toBe(true);
    expect(
      cookies.some(
        (c) => c.includes('optica_refresh_token=') && c.includes('HttpOnly'),
      ),
    ).toBe(true);

    const dbOwnerA = await prisma.user.findUniqueOrThrow({
      where: { email: ownerAEmail },
      select: { id: true, passwordHash: true },
    });
    expect(dbOwnerA.passwordHash?.startsWith('scrypt$')).toBe(true);

    // 2. Email verification endpoint & replay rejection
    const rawVerifyToken = passwordService.generateOpaqueToken(24);
    await prisma.emailVerificationToken.create({
      data: {
        userId: dbOwnerA.id,
        tokenHash: passwordService.hashToken(rawVerifyToken),
        expiresAt: new Date(Date.now() + 3600_000),
      },
    });
    await request(app.getHttpServer())
      .post('/api/v1/auth/verify-email')
      .send({ token: rawVerifyToken })
      .expect(200);
    await request(app.getHttpServer())
      .post('/api/v1/auth/verify-email')
      .send({ token: rawVerifyToken })
      .expect(400);

    // 3. Google OAuth config check
    const googleCfgRes = await request(app.getHttpServer())
      .get('/api/v1/auth/google/config')
      .expect(200);
    const googleCfg = (
      googleCfgRes.body as ApiSuccessResponse<{ enabled: boolean }>
    ).data;
    expect(typeof googleCfg.enabled).toBe('boolean');

    // 4. Invalid credentials rejected (401)
    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: ownerAEmail, password: 'WrongPassword!' })
      .expect(401);

    // 5. Login + Refresh token rotation + reuse detection
    const loginRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: ownerAEmail, password: 'Password123!' })
      .expect(200);

    const loginData = (loginRes.body as ApiSuccessResponse<AuthPayload>).data;
    expect(loginData.user.emailVerified).toBe(true);
    const firstRefresh = loginData.refreshToken;

    const rotatedRes = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: firstRefresh })
      .expect(200);

    const rotatedData = (rotatedRes.body as ApiSuccessResponse<AuthPayload>)
      .data;
    expect(rotatedData.refreshToken).not.toBe(firstRefresh);

    // Replay of old refresh token revokes the token family
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: firstRefresh })
      .expect(401);

    // Access token from revoked session family is rejected
    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${rotatedData.accessToken}`)
      .expect(401);

    // 6. Password reset flow revokes existing sessions
    const secondLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: ownerAEmail, password: 'Password123!' })
      .expect(200);
    const preResetToken = (secondLogin.body as ApiSuccessResponse<AuthPayload>)
      .data.accessToken;

    const forgotRes = await request(app.getHttpServer())
      .post('/api/v1/auth/forgot-password')
      .send({ email: ownerAEmail })
      .expect(200);
    const resetToken = (
      forgotRes.body as ApiSuccessResponse<{ resetToken?: string }>
    ).data.resetToken;
    expect(resetToken).toBeDefined();

    await request(app.getHttpServer())
      .post('/api/v1/auth/reset-password')
      .send({ token: resetToken, newPassword: 'NewPassword123!' })
      .expect(200);

    // Pre-reset access token rejected after password reset
    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${preResetToken}`)
      .expect(401);

    // Old password fails, new password succeeds
    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: ownerAEmail, password: 'Password123!' })
      .expect(401);

    const ownerSessionOne = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: ownerAEmail, password: 'NewPassword123!' })
      .expect(200);
    const ownerTokenOne = (
      ownerSessionOne.body as ApiSuccessResponse<AuthPayload>
    ).data.accessToken;

    const ownerSessionTwo = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: ownerAEmail, password: 'NewPassword123!' })
      .expect(200);
    const ownerTokenTwo = (
      ownerSessionTwo.body as ApiSuccessResponse<AuthPayload>
    ).data.accessToken;

    // 7. Session listing, single session revocation, and revoke-all
    const sessionsRes = await request(app.getHttpServer())
      .get('/api/v1/auth/sessions')
      .set('Authorization', `Bearer ${ownerTokenTwo}`)
      .expect(200);
    const sessions = (
      sessionsRes.body as ApiSuccessResponse<Array<{ id: string }>>
    ).data;
    expect(sessions.length).toBeGreaterThanOrEqual(2);

    // sessions are ordered DESC; sessions[1] is ownerSessionOne
    await request(app.getHttpServer())
      .delete(`/api/v1/auth/sessions/${sessions[1].id}`)
      .set('Authorization', `Bearer ${ownerTokenTwo}`)
      .expect(200);

    // Revoked session's access token is immediately rejected
    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${ownerTokenOne}`)
      .expect(401);

    await request(app.getHttpServer())
      .post('/api/v1/auth/sessions/revoke-all')
      .set('Authorization', `Bearer ${ownerTokenTwo}`)
      .expect(200);

    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${ownerTokenTwo}`)
      .expect(401);

    // Re-authenticate Owner A cleanly for branch & tenant checks
    const ownerLoginRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: ownerAEmail, password: 'NewPassword123!' })
      .expect(200);
    const ownerToken = (ownerLoginRes.body as ApiSuccessResponse<AuthPayload>)
      .data.accessToken;

    // Authenticated profile check
    const meRes = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    const meData = (
      meRes.body as ApiSuccessResponse<{
        user: { email: string };
        organizations: Array<{ id: string }>;
      }>
    ).data;
    expect(meData.user.email).toBe(ownerAEmail);
    expect(meData.organizations.map((o) => o.id)).toContain(orgAId);

    // 8. Multi-branch creation, duplicate branch code rejection, and subscription branch limit
    const b2Res = await request(app.getHttpServer())
      .post('/api/v1/branches')
      .set('Authorization', `Bearer ${ownerToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({ code: 'ALP-2', name: 'Alpha Branch 2' })
      .expect(201);
    const branchA2Id = (b2Res.body as ApiSuccessResponse<{ id: string }>).data
      .id;

    // Duplicate branch code rejected (409)
    await request(app.getHttpServer())
      .post('/api/v1/branches')
      .set('Authorization', `Bearer ${ownerToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({ code: 'alp-2', name: 'Duplicate Code Branch' })
      .expect(409);

    const b3Res = await request(app.getHttpServer())
      .post('/api/v1/branches')
      .set('Authorization', `Bearer ${ownerToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({ code: 'ALP-3', name: 'Alpha Branch 3' })
      .expect(201);
    const branchA3Id = (b3Res.body as ApiSuccessResponse<{ id: string }>).data
      .id;

    // 4th branch rejected by Starter subscription plan branch limit (maxBranches = 3)
    await request(app.getHttpServer())
      .post('/api/v1/branches')
      .set('Authorization', `Bearer ${ownerToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({ code: 'ALP-4', name: 'Alpha Branch 4' })
      .expect(403);

    // Owner accesses all 3 branches
    const ownerBranchesRes = await request(app.getHttpServer())
      .get('/api/v1/branches')
      .set('Authorization', `Bearer ${ownerToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .expect(200);
    const ownerBranches = (
      ownerBranchesRes.body as ApiSuccessResponse<{
        branches: Array<{ id: string }>;
      }>
    ).data.branches;
    expect(ownerBranches.map((b) => b.id)).toEqual(
      expect.arrayContaining([branchA1Id, branchA2Id, branchA3Id]),
    );

    // 9. Register Org B to test Cross-Tenant Isolation & Manipulated Headers
    const regB = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        firstName: 'Bhavya',
        lastName: 'OwnerB',
        email: ownerBEmail,
        password: 'Password123!',
        organizationName: `Org Beta ${suffix}`,
        branchName: 'Beta HQ',
      })
      .expect(201);

    const bodyB = (regB.body as ApiSuccessResponse<AuthPayload>).data;
    const orgBId = bodyB.context!.organizationId;
    const branchB1Id = bodyB.context!.activeBranchId!;
    createdOrgIds.push(orgBId);

    // Cross-tenant access rejected (403)
    await request(app.getHttpServer())
      .get('/api/v1/branches')
      .set('Authorization', `Bearer ${ownerToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgBId)
      .expect(403);

    // Cross-tenant branch header rejected (403)
    await request(app.getHttpServer())
      .get(`/api/v1/branches/${branchB1Id}/context`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .set(CONTEXT_HEADERS.BRANCH_ID, branchB1Id)
      .expect(403);

    // Malformed X-Organization-Id and X-Branch-Id headers rejected (400)
    await request(app.getHttpServer())
      .get('/api/v1/branches')
      .set('Authorization', `Bearer ${ownerToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, 'not-a-uuid')
      .expect(400);

    await request(app.getHttpServer())
      .get('/api/v1/branches')
      .set('Authorization', `Bearer ${ownerToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .set(CONTEXT_HEADERS.BRANCH_ID, 'not-a-uuid')
      .expect(400);

    // 10. Manager (assigned ONLY to Branch 2) & Staff (assigned to Branch 1 + Branch 2)
    const managerRole = await prisma.role.findUniqueOrThrow({
      where: {
        organizationId_code: { organizationId: orgAId, code: 'MANAGER' },
      },
    });
    const staffRole = await prisma.role.findUniqueOrThrow({
      where: { organizationId_code: { organizationId: orgAId, code: 'STAFF' } },
    });

    const mgrInviteRes = await request(app.getHttpServer())
      .post('/api/v1/auth/invitations')
      .set('Authorization', `Bearer ${ownerToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({
        email: managerEmail,
        roleId: managerRole.id,
        branchIds: [branchA2Id],
      })
      .expect(201);
    const mgrInviteToken = (
      mgrInviteRes.body as ApiSuccessResponse<{ token: string }>
    ).data.token;

    await request(app.getHttpServer())
      .get(`/api/v1/auth/invitations/${encodeURIComponent(mgrInviteToken)}`)
      .expect(200);

    const mgrAcceptRes = await request(app.getHttpServer())
      .post('/api/v1/auth/invitations/accept')
      .send({
        token: mgrInviteToken,
        firstName: 'Maya',
        lastName: 'Manager',
        password: 'Password123!',
      })
      .expect(200);
    const mgrToken = (mgrAcceptRes.body as ApiSuccessResponse<AuthPayload>).data
      .accessToken;

    await request(app.getHttpServer())
      .get(`/api/v1/branches/${branchA2Id}/context`)
      .set('Authorization', `Bearer ${mgrToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .set(CONTEXT_HEADERS.BRANCH_ID, branchA2Id)
      .expect(200);

    await request(app.getHttpServer())
      .get(`/api/v1/branches/${branchA3Id}/context`)
      .set('Authorization', `Bearer ${mgrToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .set(CONTEXT_HEADERS.BRANCH_ID, branchA3Id)
      .expect(403);

    await request(app.getHttpServer())
      .post('/api/v1/branches')
      .set('Authorization', `Bearer ${mgrToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({ code: 'DENIED', name: 'Should Fail' })
      .expect(403);

    const staffInviteRes = await request(app.getHttpServer())
      .post('/api/v1/auth/invitations')
      .set('Authorization', `Bearer ${ownerToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({
        email: staffEmail,
        roleId: staffRole.id,
        branchIds: [branchA1Id, branchA2Id],
      })
      .expect(201);
    const staffInviteToken = (
      staffInviteRes.body as ApiSuccessResponse<{ token: string }>
    ).data.token;

    const staffAcceptRes = await request(app.getHttpServer())
      .post('/api/v1/auth/invitations/accept')
      .send({
        token: staffInviteToken,
        firstName: 'Sam',
        lastName: 'Staff',
        password: 'Password123!',
      })
      .expect(200);
    const staffToken = (staffAcceptRes.body as ApiSuccessResponse<AuthPayload>)
      .data.accessToken;

    await request(app.getHttpServer())
      .get(`/api/v1/branches/${branchA1Id}/context`)
      .set('Authorization', `Bearer ${staffToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .set(CONTEXT_HEADERS.BRANCH_ID, branchA1Id)
      .expect(200);

    await request(app.getHttpServer())
      .get(`/api/v1/branches/${branchA2Id}/context`)
      .set('Authorization', `Bearer ${staffToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .set(CONTEXT_HEADERS.BRANCH_ID, branchA2Id)
      .expect(200);

    await request(app.getHttpServer())
      .get(`/api/v1/branches/${branchA3Id}/context`)
      .set('Authorization', `Bearer ${staffToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .set(CONTEXT_HEADERS.BRANCH_ID, branchA3Id)
      .expect(403);

    // 11. Branch-specific role & partial unique index enforcement
    const branchOnlyRole = await prisma.role.create({
      data: {
        organizationId: orgAId,
        code: 'B2_BILLER',
        name: 'Branch 2 Biller',
        permissions: {
          create: [{ permissionKey: OPTICA_PERMISSIONS.ROLES_READ }],
        },
      },
    });
    const staffUser = await prisma.user.findUniqueOrThrow({
      where: { email: staffEmail },
    });
    await prisma.userRole.create({
      data: {
        organizationId: orgAId,
        userId: staffUser.id,
        roleId: branchOnlyRole.id,
        branchId: branchA2Id,
      },
    });

    // Partial unique index rejects duplicate org-wide assignment (branchId: null)
    await expect(
      prisma.userRole.create({
        data: {
          organizationId: orgAId,
          userId: staffUser.id,
          roleId: staffRole.id,
          branchId: null,
        },
      }),
    ).rejects.toThrow();

    // Partial unique index rejects duplicate branch-scoped assignment
    await expect(
      prisma.userRole.create({
        data: {
          organizationId: orgAId,
          userId: staffUser.id,
          roleId: branchOnlyRole.id,
          branchId: branchA2Id,
        },
      }),
    ).rejects.toThrow();

    const ctxB1 = await request(app.getHttpServer())
      .get('/api/v1/auth/context')
      .set('Authorization', `Bearer ${staffToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .set(CONTEXT_HEADERS.BRANCH_ID, branchA1Id)
      .expect(200);
    expect(
      (ctxB1.body as ApiSuccessResponse<{ permissions: string[] }>).data
        .permissions,
    ).not.toContain(OPTICA_PERMISSIONS.ROLES_READ);

    const ctxB2 = await request(app.getHttpServer())
      .get('/api/v1/auth/context')
      .set('Authorization', `Bearer ${staffToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .set(CONTEXT_HEADERS.BRANCH_ID, branchA2Id)
      .expect(200);
    expect(
      (ctxB2.body as ApiSuccessResponse<{ permissions: string[] }>).data
        .permissions,
    ).toContain(OPTICA_PERMISSIONS.ROLES_READ);

    // 12. Inactive branch cannot be accessed (403)
    await prisma.branch.update({
      where: { id: branchA2Id },
      data: { isActive: false },
    });
    await request(app.getHttpServer())
      .get(`/api/v1/branches/${branchA2Id}/context`)
      .set('Authorization', `Bearer ${staffToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .set(CONTEXT_HEADERS.BRANCH_ID, branchA2Id)
      .expect(403);

    // 13. Inactive organization cannot be accessed (403)
    await prisma.organization.update({
      where: { id: orgAId },
      data: { status: 'SUSPENDED' },
    });
    await request(app.getHttpServer())
      .get('/api/v1/branches')
      .set('Authorization', `Bearer ${ownerToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .expect(403);

    // 14. Logout revokes session immediately
    await request(app.getHttpServer())
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(401);
  });
});
