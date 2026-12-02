import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import {
  API_PREFIX,
  ApiSuccessResponse,
  CONTEXT_HEADERS,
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
  user: { id: string; email: string };
  context: {
    organizationId: string;
    activeBranchId: string | null;
  } | null;
}

describeIfDb('Module 02 Organization & Branch Management (e2e)', () => {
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

  it('covers organization profile, GST/non-GST validation, full branch lifecycle, manager/employee allocation, and branch switching', async () => {
    const suffix = Date.now().toString(36);
    const ownerAEmail = `m2-owner-a-${suffix}@optica.test`;
    const ownerBEmail = `m2-owner-b-${suffix}@optica.test`;
    const staffEmail = `m2-staff-${suffix}@optica.test`;
    createdUserEmails.push(ownerAEmail, ownerBEmail, staffEmail);

    // 1. Register Org A (Owner A) & Org B (Owner B)
    const regA = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        firstName: 'Ananya',
        lastName: 'Owner',
        email: ownerAEmail,
        password: 'Password123!',
        organizationName: `OpticChain A ${suffix}`,
        branchName: 'MG Road HQ',
      })
      .expect(201);

    const dataA = (regA.body as ApiSuccessResponse<AuthPayload>).data;
    const ownerAToken = dataA.accessToken;
    const orgAId = dataA.context!.organizationId;
    const branchA1Id = dataA.context!.activeBranchId!;
    createdOrgIds.push(orgAId);

    const regB = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        firstName: 'Vikram',
        lastName: 'OwnerB',
        email: ownerBEmail,
        password: 'Password123!',
        organizationName: `OpticChain B ${suffix}`,
        branchName: 'Beta HQ',
      })
      .expect(201);
    const dataB = (regB.body as ApiSuccessResponse<AuthPayload>).data;
    const ownerBToken = dataB.accessToken;
    const orgBId = dataB.context!.organizationId;
    const branchB1Id = dataB.context!.activeBranchId!;
    createdOrgIds.push(orgBId);

    // 2. Organization Profile Retrieval
    const orgRes = await request(app.getHttpServer())
      .get('/api/v1/organizations/current')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .expect(200);
    const orgData = (
      orgRes.body as ApiSuccessResponse<{
        organization: { name: string; isGstRegistered: boolean };
        summary: { totalBranches: number; maxBranches: number | null };
      }>
    ).data;
    expect(orgData.organization.isGstRegistered).toBe(false);
    expect(orgData.summary.totalBranches).toBe(1);
    expect(orgData.summary.maxBranches).toBe(3);

    // 3. Non-GST organization update succeeds without GSTIN
    await request(app.getHttpServer())
      .patch('/api/v1/organizations/current')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({
        name: `OpticChain A Updated ${suffix}`,
        businessType: 'RETAIL_AND_CLINIC',
        isGstRegistered: false,
        city: 'Bengaluru',
        state: 'Karnataka',
      })
      .expect(200);

    // 4. GST-registered org rejects missing/invalid GSTIN and accepts valid GSTIN
    await request(app.getHttpServer())
      .patch('/api/v1/organizations/current')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({ isGstRegistered: true, gstin: null })
      .expect(400);

    await request(app.getHttpServer())
      .patch('/api/v1/organizations/current')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({ isGstRegistered: true, gstin: 'INVALID_GST' })
      .expect(400);

    await request(app.getHttpServer())
      .patch('/api/v1/organizations/current')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({
        isGstRegistered: true,
        gstin: '29ABCDE1234F1Z5',
        pan: 'ABCDE1234F',
      })
      .expect(200);

    // 5. Create Branch 2 & Branch 3; verify duplicate code (409) and subscription limit (403 on 4th)
    const createB2 = await request(app.getHttpServer())
      .post('/api/v1/branches')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({
        code: 'BLR-02',
        name: 'Indiranagar Clinic',
        branchType: 'CLINIC',
        contactPerson: 'Dr. Rao',
        city: 'Bengaluru',
        openingDate: '2026-04-01',
      })
      .expect(201);
    const branchA2Id = (createB2.body as ApiSuccessResponse<{ id: string }>)
      .data.id;

    await request(app.getHttpServer())
      .post('/api/v1/branches')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({ code: 'BLR-02', name: 'Dup Branch' })
      .expect(409);

    const createB3 = await request(app.getHttpServer())
      .post('/api/v1/branches')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({ code: 'BLR-03', name: 'Koramangala Studio' })
      .expect(201);
    const branchA3Id = (createB3.body as ApiSuccessResponse<{ id: string }>)
      .data.id;

    await request(app.getHttpServer())
      .post('/api/v1/branches')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({ code: 'BLR-04', name: 'Limit Exceeded' })
      .expect(403);

    // 6. Get & Update Branch 2
    await request(app.getHttpServer())
      .get(`/api/v1/branches/${branchA2Id}`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .expect(200);

    await request(app.getHttpServer())
      .patch(`/api/v1/branches/${branchA2Id}`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({ name: 'Indiranagar Eye Clinic', city: 'Bengaluru' })
      .expect(200);

    // Cross-org branch access rejected
    await request(app.getHttpServer())
      .get(`/api/v1/branches/${branchB1Id}`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .expect(403);

    // 7. Invite Staff user into Org A (assigned initially only to Branch 1)
    const staffRole = await prisma.role.findUniqueOrThrow({
      where: { organizationId_code: { organizationId: orgAId, code: 'STAFF' } },
    });
    const inviteRes = await request(app.getHttpServer())
      .post('/api/v1/auth/invitations')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({
        email: staffEmail,
        roleId: staffRole.id,
        branchIds: [branchA1Id],
      })
      .expect(201);
    const inviteToken = (
      inviteRes.body as ApiSuccessResponse<{ token: string }>
    ).data.token;

    const acceptRes = await request(app.getHttpServer())
      .post('/api/v1/auth/invitations/accept')
      .send({
        token: inviteToken,
        firstName: 'Kiran',
        lastName: 'Staff',
        password: 'Password123!',
      })
      .expect(200);
    const staffData = (acceptRes.body as ApiSuccessResponse<AuthPayload>).data;
    const staffUserId = staffData.user.id;
    const staffToken = staffData.accessToken;

    // Staff cannot update organization profile (403)
    await request(app.getHttpServer())
      .patch('/api/v1/organizations/current')
      .set('Authorization', `Bearer ${staffToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({ name: 'Unauthorized Rename' })
      .expect(403);

    // 8. Multi-branch employee allocation + branch manager assignment
    await request(app.getHttpServer())
      .post(`/api/v1/employees/${staffUserId}/branches`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({
        branchIds: [branchA1Id, branchA2Id],
        isManager: false,
        defaultBranchId: branchA2Id,
      })
      .expect(201);

    const empBranchesRes = await request(app.getHttpServer())
      .get(`/api/v1/employees/${staffUserId}/branches`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .expect(200);
    const empBranches = (
      empBranchesRes.body as ApiSuccessResponse<{
        branches: Array<{ branchId: string }>;
      }>
    ).data.branches;
    expect(empBranches.map((b) => b.branchId)).toEqual(
      expect.arrayContaining([branchA1Id, branchA2Id]),
    );

    // Assign staff as branch manager for Branch 2
    await request(app.getHttpServer())
      .post(`/api/v1/branches/${branchA2Id}/manager`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({ userId: staffUserId })
      .expect(201);

    // Cross-organization employee allocation rejected (Owner B cannot allocate Staff in Org A)
    await request(app.getHttpServer())
      .post(`/api/v1/employees/${staffUserId}/branches`)
      .set('Authorization', `Bearer ${ownerBToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgBId)
      .send({ branchIds: [branchB1Id] })
      .expect(403);

    // 9. Branch switching (staff switches from Branch 1 to Branch 2; rejected on unassigned Branch 3)
    const switchRes = await request(app.getHttpServer())
      .post('/api/v1/auth/context/switch-branch')
      .set('Authorization', `Bearer ${staffToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({ branchId: branchA2Id })
      .expect(200);
    const switchedCtx = (
      switchRes.body as ApiSuccessResponse<{
        activeBranchId: string;
        isOwner: boolean;
      }>
    ).data;
    expect(switchedCtx.activeBranchId).toBe(branchA2Id);
    expect(switchedCtx.isOwner).toBe(false);

    // Switching to unassigned Branch 3 is rejected (403)
    await request(app.getHttpServer())
      .post('/api/v1/auth/context/switch-branch')
      .set('Authorization', `Bearer ${staffToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({ branchId: branchA3Id })
      .expect(403);

    // 10. Branch deactivation & inactive branch switch rejection + default branch protection
    // Default HQ branch cannot be deactivated directly (400)
    await request(app.getHttpServer())
      .patch(`/api/v1/branches/${branchA1Id}/status`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({ isActive: false })
      .expect(400);

    // Deactivate Branch 2 -> staff can no longer switch to Branch 2 (403)
    await request(app.getHttpServer())
      .patch(`/api/v1/branches/${branchA2Id}/status`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({ isActive: false })
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/auth/context/switch-branch')
      .set('Authorization', `Bearer ${staffToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({ branchId: branchA2Id })
      .expect(403);

    // Re-activate Branch 2 -> remove employee from Branch 2
    await request(app.getHttpServer())
      .patch(`/api/v1/branches/${branchA2Id}/status`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({ isActive: true })
      .expect(200);

    await request(app.getHttpServer())
      .delete(`/api/v1/employees/${staffUserId}/branches/${branchA2Id}`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .expect(200);

    // 11. Audit logs recorded for org update, branch creation, manager assignment, branch switch
    const auditActions = await prisma.auditLog.findMany({
      where: { organizationId: orgAId },
      select: { action: true },
    });
    const actionNames = auditActions.map((a) => a.action);
    expect(actionNames).toEqual(
      expect.arrayContaining([
        'ORGANIZATION_UPDATED',
        'BRANCH_CREATED',
        'BRANCH_UPDATED',
        'BRANCH_MANAGER_ASSIGNED',
        'EMPLOYEE_BRANCHES_ASSIGNED',
        'EMPLOYEE_BRANCH_REMOVED',
        'BRANCH_SWITCHED',
        'BRANCH_DEACTIVATED',
        'BRANCH_ACTIVATED',
      ]),
    );
  });
});
