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
import { PrismaService } from '../src/database/prisma.service';

const hasDatabase = Boolean(process.env.DATABASE_URL);
const describeIfDb = hasDatabase ? describe : describe.skip;

interface AuthPayload {
  accessToken: string;
  refreshToken: string;
  user: { id: string; email: string };
  context: {
    organizationId: string;
    activeBranchId: string | null;
    authorizedBranchIds: string[];
  } | null;
}

describeIfDb('Module 01 Auth, Multi-Tenant & Multi-Branch (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;

  const createdUserEmails: string[] = [];
  const createdOrgIds: string[] = [];

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    prisma = app.get(PrismaService);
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

  it('covers registration, auth, rotation, revocation, multi-branch limits, RBAC & cross-tenant/branch isolation', async () => {
    const suffix = Date.now().toString(36);
    const ownerAEmail = `owner-a-${suffix}@optica.test`;
    const ownerBEmail = `owner-b-${suffix}@optica.test`;
    const managerEmail = `manager-${suffix}@optica.test`;
    const staffEmail = `staff-${suffix}@optica.test`;
    createdUserEmails.push(ownerAEmail, ownerBEmail, managerEmail, staffEmail);

    // 1. Register Organization A & Owner A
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

    expect(regA.headers['set-cookie']).toBeDefined();

    // 2. Invalid credentials rejected
    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: ownerAEmail, password: 'WrongPassword!' })
      .expect(401);

    // 3. Valid login + Refresh token rotation + reuse detection
    const loginRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: ownerAEmail, password: 'Password123!' })
      .expect(200);

    const loginData = (loginRes.body as ApiSuccessResponse<AuthPayload>).data;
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

    // Re-authenticate Owner A cleanly
    const ownerLoginRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: ownerAEmail, password: 'Password123!' })
      .expect(200);
    const ownerToken = (ownerLoginRes.body as ApiSuccessResponse<AuthPayload>)
      .data.accessToken;

    // 4. Create multiple branches up to Starter plan limit (maxBranches = 3)
    const b2Res = await request(app.getHttpServer())
      .post('/api/v1/branches')
      .set('Authorization', `Bearer ${ownerToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({ code: 'ALP-2', name: 'Alpha Branch 2' })
      .expect(201);
    const branchA2Id = (b2Res.body as ApiSuccessResponse<{ id: string }>).data
      .id;

    const b3Res = await request(app.getHttpServer())
      .post('/api/v1/branches')
      .set('Authorization', `Bearer ${ownerToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({ code: 'ALP-3', name: 'Alpha Branch 3' })
      .expect(201);
    const branchA3Id = (b3Res.body as ApiSuccessResponse<{ id: string }>).data
      .id;

    // 4th branch rejected by subscription plan branch limit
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

    // 5. Register Org B to test Cross-Tenant Isolation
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
    createdOrgIds.push(orgBId);

    // Owner A attempting to access Org B is rejected
    await request(app.getHttpServer())
      .get('/api/v1/branches')
      .set('Authorization', `Bearer ${ownerToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgBId)
      .expect(403);

    // 6. Invite Manager (assigned ONLY to Branch 2) & Staff (assigned to Branch 1 + Branch 2)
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

    // Manager accesses assigned Branch 2
    await request(app.getHttpServer())
      .get(`/api/v1/branches/${branchA2Id}/context`)
      .set('Authorization', `Bearer ${mgrToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .set(CONTEXT_HEADERS.BRANCH_ID, branchA2Id)
      .expect(200);

    // Manager rejected on unassigned Branch 3 (Cross-branch rejection)
    await request(app.getHttpServer())
      .get(`/api/v1/branches/${branchA3Id}/context`)
      .set('Authorization', `Bearer ${mgrToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .set(CONTEXT_HEADERS.BRANCH_ID, branchA3Id)
      .expect(403);

    // Manager lacks BRANCHES_CREATE permission -> 403
    await request(app.getHttpServer())
      .post('/api/v1/branches')
      .set('Authorization', `Bearer ${mgrToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({ code: 'DENIED', name: 'Should Fail' })
      .expect(403);

    // Staff assigned to multiple authorized branches (Branch 1 + Branch 2)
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

    // Staff rejected on Branch 3
    await request(app.getHttpServer())
      .get(`/api/v1/branches/${branchA3Id}/context`)
      .set('Authorization', `Bearer ${staffToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .set(CONTEXT_HEADERS.BRANCH_ID, branchA3Id)
      .expect(403);

    // 7. Branch-specific permission override check (custom role granting SALES_WRITE only on Branch 2)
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

    const ctxB1 = await request(app.getHttpServer())
      .get('/api/v1/auth/context')
      .set('Authorization', `Bearer ${staffToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .set(CONTEXT_HEADERS.BRANCH_ID, branchA1Id)
      .expect(200);
    const permsB1 = (
      ctxB1.body as ApiSuccessResponse<{ permissions: string[] }>
    ).data.permissions;
    expect(permsB1).not.toContain(OPTICA_PERMISSIONS.ROLES_READ);

    const ctxB2 = await request(app.getHttpServer())
      .get('/api/v1/auth/context')
      .set('Authorization', `Bearer ${staffToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .set(CONTEXT_HEADERS.BRANCH_ID, branchA2Id)
      .expect(200);
    const permsB2 = (
      ctxB2.body as ApiSuccessResponse<{ permissions: string[] }>
    ).data.permissions;
    expect(permsB2).toContain(OPTICA_PERMISSIONS.ROLES_READ);

    // 8. Logout revokes session immediately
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
