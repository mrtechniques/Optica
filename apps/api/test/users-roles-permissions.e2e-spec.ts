import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import {
  API_PREFIX,
  ApiSuccessResponse,
  CONTEXT_HEADERS,
  OPTICA_MODULE_KEYS,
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
  user: { id: string; email: string };
  context: {
    organizationId: string;
    activeBranchId: string | null;
  } | null;
}

describeIfDb('Module 03 Users, Roles & Permissions (e2e)', () => {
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

  it('verifies custom roles, multi-role & branch-scoped aggregation, delegation security, suspension & audit trail', async () => {
    const suffix = Date.now().toString(36);
    const ownerAEmail = `m3-owner-a-${suffix}@optica.test`;
    const ownerBEmail = `m3-owner-b-${suffix}@optica.test`;
    const empEmail = `m3-emp-${suffix}@optica.test`;
    const mgrEmail = `m3-mgr-${suffix}@optica.test`;
    createdUserEmails.push(ownerAEmail, ownerBEmail, empEmail, mgrEmail);

    // 1. Register Org A & Org B
    const regA = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        firstName: 'Rohan',
        lastName: 'Owner',
        email: ownerAEmail,
        password: 'Password123!',
        organizationName: `OpticRBAC A ${suffix}`,
        branchName: 'Main Branch',
      })
      .expect(201);
    const dataA = (regA.body as ApiSuccessResponse<AuthPayload>).data;
    const ownerAToken = dataA.accessToken;
    const orgAId = dataA.context!.organizationId;
    const branch1Id = dataA.context!.activeBranchId!;
    createdOrgIds.push(orgAId);

    const regB = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        firstName: 'Neha',
        lastName: 'OwnerB',
        email: ownerBEmail,
        password: 'Password123!',
        organizationName: `OpticRBAC B ${suffix}`,
        branchName: 'Beta Branch',
      })
      .expect(201);
    const dataB = (regB.body as ApiSuccessResponse<AuthPayload>).data;
    const ownerBToken = dataB.accessToken;
    const orgBId = dataB.context!.organizationId;
    createdOrgIds.push(orgBId);

    // Create Branch 2 in Org A
    const branch2Res = await request(app.getHttpServer())
      .post('/api/v1/branches')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({ code: 'BR-2', name: 'Satellite Clinic' })
      .expect(201);
    const branch2Id = (branch2Res.body as ApiSuccessResponse<{ id: string }>)
      .data.id;

    // 2. Permission Catalogue endpoint
    const permCatRes = await request(app.getHttpServer())
      .get('/api/v1/permissions')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .expect(200);
    expect(
      (permCatRes.body as ApiSuccessResponse<{ totalPermissions: number }>).data
        .totalPermissions,
    ).toBeGreaterThan(25);

    // 3. Create Custom Roles (CASHIER, RECEPTIONIST, OPTOMETRIST, ACCOUNTANT)
    const cashierRes = await request(app.getHttpServer())
      .post('/api/v1/roles')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({
        code: 'CASHIER',
        name: 'Cashier',
        description: 'POS billing',
        scope: 'BRANCH',
        permissionKeys: [
          OPTICA_PERMISSIONS.BRANCHES_READ,
          OPTICA_PERMISSIONS.BRANCHES_SWITCH,
          OPTICA_PERMISSIONS.SALES_READ,
          OPTICA_PERMISSIONS.SALES_WRITE,
        ],
      })
      .expect(201);
    const cashierRoleId = (
      cashierRes.body as ApiSuccessResponse<{ id: string }>
    ).data.id;

    const receptionistRes = await request(app.getHttpServer())
      .post('/api/v1/roles')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({
        code: 'RECEPTIONIST',
        name: 'Receptionist',
        scope: 'BRANCH',
        permissionKeys: [
          OPTICA_PERMISSIONS.CUSTOMERS_READ,
          OPTICA_PERMISSIONS.CUSTOMERS_WRITE,
        ],
      })
      .expect(201);
    const receptionistRoleId = (
      receptionistRes.body as ApiSuccessResponse<{ id: string }>
    ).data.id;

    const optomRes = await request(app.getHttpServer())
      .post('/api/v1/roles')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({
        code: 'OPTOMETRIST',
        name: 'Optometrist',
        scope: 'BRANCH',
        permissionKeys: [
          OPTICA_PERMISSIONS.CLINIC_READ,
          OPTICA_PERMISSIONS.CLINIC_PRESCRIBE,
        ],
      })
      .expect(201);
    const optomRoleId = (optomRes.body as ApiSuccessResponse<{ id: string }>)
      .data.id;

    const tempRoleRes = await request(app.getHttpServer())
      .post('/api/v1/roles')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({
        code: 'TEMP_CUSTOM',
        name: 'Temporary Role',
        scope: 'BRANCH',
        permissionKeys: [OPTICA_PERMISSIONS.DASHBOARD_VIEW],
      })
      .expect(201);
    const tempRoleId = (tempRoleRes.body as ApiSuccessResponse<{ id: string }>)
      .data.id;

    // Duplicate role & update role permissions
    const dupRes = await request(app.getHttpServer())
      .post(`/api/v1/roles/${cashierRoleId}/duplicate`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({ code: 'SENIOR_CASHIER', name: 'Senior Cashier' })
      .expect(201);
    const seniorCashierId = (dupRes.body as ApiSuccessResponse<{ id: string }>)
      .data.id;

    await request(app.getHttpServer())
      .put(`/api/v1/roles/${seniorCashierId}/permissions`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({
        permissionKeys: [
          OPTICA_PERMISSIONS.SALES_READ,
          OPTICA_PERMISSIONS.SALES_WRITE,
          OPTICA_PERMISSIONS.SALES_DISCOUNT,
        ],
      })
      .expect(200);

    // Unused custom role can be deleted
    await request(app.getHttpServer())
      .delete(`/api/v1/roles/${tempRoleId}`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .expect(200);

    // System OWNER role cannot be modified
    const ownerRole = await prisma.role.findUniqueOrThrow({
      where: { organizationId_code: { organizationId: orgAId, code: 'OWNER' } },
    });
    await request(app.getHttpServer())
      .patch(`/api/v1/roles/${ownerRole.id}`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({ name: 'Renamed Owner' })
      .expect(403);

    // Cross-tenant role access rejected
    await request(app.getHttpServer())
      .get(`/api/v1/roles/${cashierRoleId}`)
      .set('Authorization', `Bearer ${ownerBToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgBId)
      .expect(404);

    // 4. Invite Employee (STAFF baseline) assigned to Branch 1 & Branch 2
    const staffRole = await prisma.role.findUniqueOrThrow({
      where: { organizationId_code: { organizationId: orgAId, code: 'STAFF' } },
    });
    const empInvite = await request(app.getHttpServer())
      .post('/api/v1/auth/invitations')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({
        email: empEmail,
        roleId: staffRole.id,
        branchIds: [branch1Id, branch2Id],
      })
      .expect(201);
    const empInviteToken = (
      empInvite.body as ApiSuccessResponse<{ token: string }>
    ).data.token;

    const empAccept = await request(app.getHttpServer())
      .post('/api/v1/auth/invitations/accept')
      .send({
        token: empInviteToken,
        firstName: 'Meera',
        lastName: 'MultiRole',
        password: 'Password123!',
      })
      .expect(200);
    const empData = (empAccept.body as ApiSuccessResponse<AuthPayload>).data;
    const empUserId = empData.user.id;
    const empToken = empData.accessToken;

    // Staff cannot create custom roles (403)
    await request(app.getHttpServer())
      .post('/api/v1/roles')
      .set('Authorization', `Bearer ${empToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({
        code: 'ILLEGAL_ROLE',
        name: 'Illegal',
        scope: 'BRANCH',
        permissionKeys: [OPTICA_PERMISSIONS.ROLES_CREATE],
      })
      .expect(403);

    // 5. Assign MULTIPLE roles on Branch 1 (CASHIER + RECEPTIONIST) & different role on Branch 2 (OPTOMETRIST)
    await request(app.getHttpServer())
      .post(`/api/v1/users/${empUserId}/roles`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({
        assignments: [
          { roleId: cashierRoleId, branchId: branch1Id },
          { roleId: receptionistRoleId, branchId: branch1Id },
          { roleId: optomRoleId, branchId: branch2Id },
        ],
      })
      .expect(201);

    // Assigned role cannot be deleted while in use (409)
    await request(app.getHttpServer())
      .delete(`/api/v1/roles/${cashierRoleId}`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .expect(409);

    // Verify Branch 1 context aggregates CASHIER + RECEPTIONIST without Branch 2 OPTOMETRIST leak
    const ctxB1 = await request(app.getHttpServer())
      .get('/api/v1/auth/context')
      .set('Authorization', `Bearer ${empToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .set(CONTEXT_HEADERS.BRANCH_ID, branch1Id)
      .expect(200);
    const permsB1 = (
      ctxB1.body as ApiSuccessResponse<{ permissions: string[] }>
    ).data.permissions;
    expect(permsB1).toEqual(
      expect.arrayContaining([
        OPTICA_PERMISSIONS.SALES_WRITE,
        OPTICA_PERMISSIONS.CUSTOMERS_WRITE,
      ]),
    );
    expect(permsB1).not.toContain(OPTICA_PERMISSIONS.CLINIC_PRESCRIBE);

    // Verify Branch 2 context has OPTOMETRIST and NOT Branch 1 SALES_WRITE / CUSTOMERS_WRITE
    const ctxB2 = await request(app.getHttpServer())
      .get('/api/v1/auth/context')
      .set('Authorization', `Bearer ${empToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .set(CONTEXT_HEADERS.BRANCH_ID, branch2Id)
      .expect(200);
    const permsB2 = (
      ctxB2.body as ApiSuccessResponse<{ permissions: string[] }>
    ).data.permissions;
    expect(permsB2).toContain(OPTICA_PERMISSIONS.CLINIC_PRESCRIBE);
    expect(permsB2).not.toContain(OPTICA_PERMISSIONS.SALES_WRITE);
    expect(permsB2).not.toContain(OPTICA_PERMISSIONS.CUSTOMERS_WRITE);

    // Effective permissions endpoint filters inactive modules (e.g. clinic not enabled yet)
    const effRes = await request(app.getHttpServer())
      .get(
        `/api/v1/users/${empUserId}/effective-permissions?branchId=${branch2Id}`,
      )
      .set('Authorization', `Bearer ${ownerAToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .expect(200);
    const effData = (
      effRes.body as ApiSuccessResponse<{
        effectivePermissions: string[];
        blockedByInactiveModule: string[];
      }>
    ).data;
    expect(effData.blockedByInactiveModule).toContain(
      OPTICA_PERMISSIONS.CLINIC_PRESCRIBE,
    );
    expect(effData.effectivePermissions).not.toContain(
      OPTICA_PERMISSIONS.CLINIC_PRESCRIBE,
    );

    // Activate SALES module -> enable effective permission check; then deactivate RECEPTIONIST role -> permissions drop
    await prisma.moduleActivation.upsert({
      where: {
        organizationId_moduleKey: {
          organizationId: orgAId,
          moduleKey: OPTICA_MODULE_KEYS.CUSTOMERS,
        },
      },
      update: { isEnabled: true },
      create: {
        organizationId: orgAId,
        moduleKey: OPTICA_MODULE_KEYS.CUSTOMERS,
        isEnabled: true,
      },
    });

    await request(app.getHttpServer())
      .patch(`/api/v1/roles/${receptionistRoleId}/status`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({ isActive: false })
      .expect(200);

    const ctxAfterDeactivate = await request(app.getHttpServer())
      .get('/api/v1/auth/context')
      .set('Authorization', `Bearer ${empToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .set(CONTEXT_HEADERS.BRANCH_ID, branch1Id)
      .expect(200);
    expect(
      (ctxAfterDeactivate.body as ApiSuccessResponse<{ permissions: string[] }>)
        .data.permissions,
    ).not.toContain(OPTICA_PERMISSIONS.CUSTOMERS_WRITE);

    // 6. Delegation escalation test: Branch-1 Manager with users.assign_roles & roles.create cannot escalate or touch Branch 2
    const delegatorRoleRes = await request(app.getHttpServer())
      .post('/api/v1/roles')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({
        code: 'LIMITED_MGR',
        name: 'Limited Branch Manager',
        scope: 'BRANCH',
        permissionKeys: [
          OPTICA_PERMISSIONS.USERS_READ,
          OPTICA_PERMISSIONS.USERS_ASSIGN_ROLES,
          OPTICA_PERMISSIONS.ROLES_READ,
          OPTICA_PERMISSIONS.ROLES_CREATE,
          OPTICA_PERMISSIONS.SALES_READ,
        ],
      })
      .expect(201);
    const delegatorRoleId = (
      delegatorRoleRes.body as ApiSuccessResponse<{ id: string }>
    ).data.id;

    const mgrInvite = await request(app.getHttpServer())
      .post('/api/v1/auth/invitations')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({
        email: mgrEmail,
        roleId: delegatorRoleId,
        branchIds: [branch1Id],
      })
      .expect(201);
    const mgrInviteToken = (
      mgrInvite.body as ApiSuccessResponse<{ token: string }>
    ).data.token;

    const mgrAccept = await request(app.getHttpServer())
      .post('/api/v1/auth/invitations/accept')
      .send({
        token: mgrInviteToken,
        firstName: 'Dev',
        lastName: 'Manager',
        password: 'Password123!',
      })
      .expect(200);
    const mgrData = (mgrAccept.body as ApiSuccessResponse<AuthPayload>).data;
    const mgrToken = mgrData.accessToken;

    // Manager cannot assign CASHIER (contains SALES_WRITE which manager lacks) -> 403
    await request(app.getHttpServer())
      .post(`/api/v1/users/${empUserId}/roles`)
      .set('Authorization', `Bearer ${mgrToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .set(CONTEXT_HEADERS.BRANCH_ID, branch1Id)
      .send({ assignments: [{ roleId: cashierRoleId, branchId: branch1Id }] })
      .expect(403);

    // Manager cannot assign OPTOMETRIST on Branch 2 (outside manager's branch scope) -> 403
    await request(app.getHttpServer())
      .post(`/api/v1/users/${empUserId}/roles`)
      .set('Authorization', `Bearer ${mgrToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .set(CONTEXT_HEADERS.BRANCH_ID, branch1Id)
      .send({ assignments: [{ roleId: optomRoleId, branchId: branch2Id }] })
      .expect(403);

    // Manager cannot modify owner roles -> 403
    const ownerUser = await prisma.user.findUniqueOrThrow({
      where: { email: ownerAEmail },
    });
    await request(app.getHttpServer())
      .post(`/api/v1/users/${ownerUser.id}/roles`)
      .set('Authorization', `Bearer ${mgrToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .set(CONTEXT_HEADERS.BRANCH_ID, branch1Id)
      .send({ assignments: [{ roleId: delegatorRoleId, branchId: branch1Id }] })
      .expect(403);

    // 7. Suspend employee revokes active sessions immediately; reactivate restores login
    await request(app.getHttpServer())
      .post(`/api/v1/users/${empUserId}/suspend`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({ reason: 'Compliance audit check' })
      .expect(200);

    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${empToken}`)
      .expect(401);

    await request(app.getHttpServer())
      .post(`/api/v1/users/${empUserId}/reactivate`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .expect(200);

    // Re-login succeeds after reactivation, then deactivate blocks access
    const reLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: empEmail, password: 'Password123!' })
      .expect(200);
    const empToken2 = (reLogin.body as ApiSuccessResponse<AuthPayload>).data
      .accessToken;

    await request(app.getHttpServer())
      .post(`/api/v1/users/${empUserId}/deactivate`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .expect(200);

    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${empToken2}`)
      .expect(401);

    // 8. Verify Audit Logs recorded for Module 03 actions
    const auditLogs = await prisma.auditLog.findMany({
      where: { organizationId: orgAId },
      select: { action: true },
    });
    const actions = auditLogs.map((a) => a.action);
    expect(actions).toEqual(
      expect.arrayContaining([
        'ROLE_CREATED',
        'ROLE_UPDATED',
        'ROLE_DEACTIVATED',
        'ROLE_DELETED',
        'ROLE_ASSIGNED',
        'EMPLOYEE_SUSPENDED',
        'EMPLOYEE_REACTIVATED',
        'EMPLOYEE_DEACTIVATED',
      ]),
    );
  });
});
