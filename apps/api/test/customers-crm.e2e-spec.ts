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
  user: { id: string; email: string };
  context: {
    organizationId: string;
    activeBranchId: string | null;
  } | null;
}

describeIfDb('Module 04 Customer & CRM Management (e2e)', () => {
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

  it('executes full multi-branch CRM lifecycle, concurrency-safe numbering, duplicate warning, CSV import/export, merge, and tenant/branch isolation', async () => {
    const suffix = Date.now();
    const ownerAEmail = `crm-owner-a-${suffix}@optica-test.in`;
    const ownerBEmail = `crm-owner-b-${suffix}@optica-test.in`;
    const staffEmail = `crm-staff-${suffix}@optica-test.in`;
    createdUserEmails.push(ownerAEmail, ownerBEmail, staffEmail);

    // 1. Register Organization A (Moodbidri HQ) and Organization B
    const regARes = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        firstName: 'Amina',
        lastName: 'Kareem',
        email: ownerAEmail,
        password: 'StrongPassword#2026',
        organizationName: `ABC Opticals ${suffix}`,
        branchName: 'Moodbidri',
      })
      .expect(201);

    const regA = (regARes.body as ApiSuccessResponse<AuthPayload>).data;
    const orgAId = regA.context!.organizationId;
    const branchMoodbidriId = regA.context!.activeBranchId!;
    createdOrgIds.push(orgAId);

    const regBRes = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        firstName: 'Other',
        lastName: 'Owner',
        email: ownerBEmail,
        password: 'StrongPassword#2026',
        organizationName: `XYZ Optics ${suffix}`,
        branchName: 'Mumbai HQ',
      })
      .expect(201);

    const regB = (regBRes.body as ApiSuccessResponse<AuthPayload>).data;
    const orgBId = regB.context!.organizationId;
    const branchBId = regB.context!.activeBranchId!;
    createdOrgIds.push(orgBId);

    // 2. Create second branch (Mangalore) in Org A
    const mangaloreRes = await request(app.getHttpServer())
      .post('/api/v1/branches')
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({
        code: 'MNG',
        name: 'Mangalore',
        branchType: 'RETAIL_AND_CLINIC',
        city: 'Mangalore',
        state: 'Karnataka',
      })
      .expect(201);

    const branchMangaloreId = (
      mangaloreRes.body as ApiSuccessResponse<{ id: string }>
    ).data.id;

    // 3. Create Customer in Moodbidri without email (verify CUS-000001 + consent default NOT_GIVEN)
    const createCustRes = await request(app.getHttpServer())
      .post('/api/v1/customers')
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .set(CONTEXT_HEADERS.BRANCH_ID, branchMoodbidriId)
      .send({
        firstName: 'Mohammed',
        lastName: 'Sheikh',
        primaryPhone: '+91 98765-43210',
        category: 'REGULAR',
        source: 'WALK_IN',
        address: {
          addressType: 'HOME',
          addressLine1: '101 Main Bazaar',
          city: 'Moodbidri',
          state: 'Karnataka',
          postalCode: '574227',
        },
        initialNote: 'Staff only note: prefers titanium frames',
      })
      .expect(201);

    const customer1 = (
      createCustRes.body as ApiSuccessResponse<{
        id: string;
        customerNumber: string;
        createdBranch: { id: string; name: string };
        consent: {
          smsMarketing: boolean;
          emailMarketing: boolean;
          whatsappMarketing: boolean;
          marketingConsentStatus: string;
        };
      }>
    ).data;

    expect(customer1.customerNumber).toBe('CUS-000001');
    expect(customer1.createdBranch.id).toBe(branchMoodbidriId);
    expect(customer1.consent.smsMarketing).toBe(false);
    expect(customer1.consent.emailMarketing).toBe(false);
    expect(customer1.consent.whatsappMarketing).toBe(false);
    expect(customer1.consent.marketingConsentStatus).toBe('NOT_GIVEN');

    // 4. Org B creates its own first customer -> independent sequence CUS-000001 and zero cross-org duplicate
    const dupInOrgB = await request(app.getHttpServer())
      .post('/api/v1/customers/check-duplicates')
      .set('Authorization', `Bearer ${regB.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgBId)
      .send({ primaryPhone: '9876543210', firstName: 'Mohammed' })
      .expect(200);

    expect(
      (dupInOrgB.body as ApiSuccessResponse<{ hasDuplicates: boolean }>).data
        .hasDuplicates,
    ).toBe(false);

    const custOrgBRes = await request(app.getHttpServer())
      .post('/api/v1/customers')
      .set('Authorization', `Bearer ${regB.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgBId)
      .set(CONTEXT_HEADERS.BRANCH_ID, branchBId)
      .send({
        firstName: 'Mohammed',
        primaryPhone: '9876543210',
      })
      .expect(201);

    expect(
      (custOrgBRes.body as ApiSuccessResponse<{ customerNumber: string }>).data
        .customerNumber,
    ).toBe('CUS-000001');

    // 5. Concurrent creation safety inside Org A (5 parallel requests -> CUS-000002..CUS-000006)
    const parallelCreates = await Promise.all(
      [1, 2, 3, 4, 5].map((i) =>
        request(app.getHttpServer())
          .post('/api/v1/customers')
          .set('Authorization', `Bearer ${regA.accessToken}`)
          .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
          .set(CONTEXT_HEADERS.BRANCH_ID, branchMoodbidriId)
          .send({
            firstName: `Parallel${i}`,
            primaryPhone: `900000001${i}`,
          }),
      ),
    );

    const parallelNumbers = parallelCreates.map((r) => {
      expect(r.status).toBe(201);
      return (r.body as ApiSuccessResponse<{ customerNumber: string }>).data
        .customerNumber;
    });
    expect(new Set(parallelNumbers).size).toBe(5);

    // 6. Duplicate Detection + Family Phone Reuse in Org A
    const dupCheckRes = await request(app.getHttpServer())
      .post('/api/v1/customers/check-duplicates')
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({
        firstName: 'Ayesha',
        lastName: 'Sheikh',
        primaryPhone: '09876543210',
      })
      .expect(200);

    const dupData = (
      dupCheckRes.body as ApiSuccessResponse<{
        hasDuplicates: boolean;
        hasExactContactMatch: boolean;
        matches: Array<{ id: string; matchReasons: string[] }>;
      }>
    ).data;
    expect(dupData.hasDuplicates).toBe(true);
    expect(dupData.hasExactContactMatch).toBe(true);
    expect(dupData.matches[0].matchReasons).toContain('EXACT_PHONE');

    // Family member shares phone cleanly with confirmDuplicate=true
    const familyRes = await request(app.getHttpServer())
      .post('/api/v1/customers')
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .set(CONTEXT_HEADERS.BRANCH_ID, branchMangaloreId)
      .send({
        firstName: 'Ayesha',
        lastName: 'Sheikh',
        primaryPhone: '9876543210',
        email: 'ayesha.sheikh@example.com',
        category: 'FAMILY',
        confirmDuplicate: true,
      })
      .expect(201);

    const customerFamily = (
      familyRes.body as ApiSuccessResponse<{
        id: string;
        customerNumber: string;
      }>
    ).data;

    // 7. Multi-branch visibility & branch-aware activity timeline
    const searchFromMangalore = await request(app.getHttpServer())
      .get('/api/v1/customers/search?q=9876543210')
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .set(CONTEXT_HEADERS.BRANCH_ID, branchMangaloreId)
      .expect(200);

    const foundItems = (
      searchFromMangalore.body as ApiSuccessResponse<{
        items: Array<{ id: string }>;
      }>
    ).data.items;
    expect(foundItems.some((c) => c.id === customer1.id)).toBe(true);

    // Record visit at Mangalore on customer1 originally registered at Moodbidri
    await request(app.getHttpServer())
      .post(`/api/v1/customers/${customer1.id}/interactions`)
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .set(CONTEXT_HEADERS.BRANCH_ID, branchMangaloreId)
      .send({
        eventType: 'BRANCH_VISIT',
        title: 'Visited Mangalore branch for frame adjustment',
      })
      .expect(201);

    const timelineRes = await request(app.getHttpServer())
      .get(`/api/v1/customers/${customer1.id}/activity`)
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .expect(200);

    const events = (
      timelineRes.body as ApiSuccessResponse<{
        items: Array<{ eventType: string; branch: { id: string } | null }>;
      }>
    ).data.items;
    expect(
      events.some(
        (ev) =>
          ev.eventType === 'BRANCH_VISIT' &&
          ev.branch?.id === branchMangaloreId,
      ),
    ).toBe(true);
    expect(
      events.some(
        (ev) =>
          ev.eventType === 'CUSTOMER_REGISTERED' &&
          ev.branch?.id === branchMoodbidriId,
      ),
    ).toBe(true);

    // 8. Addresses, Contacts, Tags, Notes, Consents
    const addrRes = await request(app.getHttpServer())
      .post(`/api/v1/customers/${customer1.id}/addresses`)
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({
        addressType: 'OFFICE',
        addressLine1: 'Tech Park Tower B',
        city: 'Mangalore',
        state: 'Karnataka',
        postalCode: '575001',
        isDefault: true,
      })
      .expect(201);

    const officeAddrId = (addrRes.body as ApiSuccessResponse<{ id: string }>)
      .data.id;

    await request(app.getHttpServer())
      .patch(`/api/v1/customers/${customer1.id}/addresses/${officeAddrId}`)
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({ city: 'Udupi', postalCode: '576101' })
      .expect(200);

    const tagRes = await request(app.getHttpServer())
      .post('/api/v1/customers/tags')
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({ name: 'Premium Customer', color: '#0f2942' })
      .expect(201);

    const tagId = (tagRes.body as ApiSuccessResponse<{ id: string }>).data.id;

    await request(app.getHttpServer())
      .post(`/api/v1/customers/${customer1.id}/tags`)
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({ tagId })
      .expect(201);

    // Duplicate tag assignment rejected cleanly
    await request(app.getHttpServer())
      .post(`/api/v1/customers/${customer1.id}/tags`)
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({ tagId })
      .expect(409);

    // Consent update + history
    await request(app.getHttpServer())
      .patch(`/api/v1/customers/${customer1.id}/consents`)
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .set(CONTEXT_HEADERS.BRANCH_ID, branchMangaloreId)
      .send({
        whatsappMarketing: true,
        consentSource: 'IN_STORE_OPT_IN',
        reason: 'Customer opted into WhatsApp frame offers',
      })
      .expect(200);

    const consentsRes = await request(app.getHttpServer())
      .get(`/api/v1/customers/${customer1.id}/consents`)
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .expect(200);

    expect(
      (
        consentsRes.body as ApiSuccessResponse<{
          consent: {
            marketingConsentStatus: string;
            whatsappMarketing: boolean;
          };
          history: unknown[];
        }>
      ).data.consent.marketingConsentStatus,
    ).toBe('OPTED_IN');
    expect(
      (consentsRes.body as ApiSuccessResponse<{ history: unknown[] }>).data
        .history.length,
    ).toBeGreaterThanOrEqual(1);

    // 9. Role-Restricted Staff: READ only on Moodbidri; verify unauthorized branch/notes/export/merge blocked
    const readOnlyRoleRes = await request(app.getHttpServer())
      .post('/api/v1/roles')
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({
        code: 'CRM_VIEWER',
        name: 'CRM Viewer',
        scope: 'BRANCH',
        permissionKeys: [OPTICA_PERMISSIONS.CUSTOMERS_READ],
      })
      .expect(201);

    const readOnlyRoleId = (
      readOnlyRoleRes.body as ApiSuccessResponse<{ id: string }>
    ).data.id;

    const inviteRes = await request(app.getHttpServer())
      .post('/api/v1/auth/invitations')
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({
        email: staffEmail,
        roleId: readOnlyRoleId,
        branchIds: [branchMoodbidriId],
      })
      .expect(201);

    const inviteToken = (
      inviteRes.body as ApiSuccessResponse<{ token: string }>
    ).data.token;

    const acceptRes = await request(app.getHttpServer())
      .post('/api/v1/auth/invitations/accept')
      .send({
        token: inviteToken,
        firstName: 'Viewer',
        lastName: 'Staff',
        password: 'StaffPassword#2026',
      })
      .expect(200);

    const staffToken = (acceptRes.body as ApiSuccessResponse<AuthPayload>).data
      .accessToken;

    // Staff cannot read internal notes directly OR via details
    await request(app.getHttpServer())
      .get(`/api/v1/customers/${customer1.id}/notes`)
      .set('Authorization', `Bearer ${staffToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .set(CONTEXT_HEADERS.BRANCH_ID, branchMoodbidriId)
      .expect(403);

    const staffDetailsRes = await request(app.getHttpServer())
      .get(`/api/v1/customers/${customer1.id}`)
      .set('Authorization', `Bearer ${staffToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .set(CONTEXT_HEADERS.BRANCH_ID, branchMoodbidriId)
      .expect(200);

    expect(
      (
        staffDetailsRes.body as ApiSuccessResponse<{
          canViewNotes: boolean;
          notes: unknown[];
        }>
      ).data.canViewNotes,
    ).toBe(false);
    expect(
      (staffDetailsRes.body as ApiSuccessResponse<{ notes: unknown[] }>).data
        .notes,
    ).toEqual([]);

    // Staff assigned only to Moodbidri gets 403 filtering activity by Mangalore
    await request(app.getHttpServer())
      .get(
        `/api/v1/customers/${customer1.id}/activity?branchId=${branchMangaloreId}`,
      )
      .set('Authorization', `Bearer ${staffToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .set(CONTEXT_HEADERS.BRANCH_ID, branchMoodbidriId)
      .expect(403);

    // Staff gets 403 on export & merge
    await request(app.getHttpServer())
      .get('/api/v1/customers/export')
      .set('Authorization', `Bearer ${staffToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .set(CONTEXT_HEADERS.BRANCH_ID, branchMoodbidriId)
      .expect(403);

    await request(app.getHttpServer())
      .post(`/api/v1/customers/${customer1.id}/merge`)
      .set('Authorization', `Bearer ${staffToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .set(CONTEXT_HEADERS.BRANCH_ID, branchMoodbidriId)
      .send({ sourceCustomerId: customerFamily.id, confirm: true })
      .expect(403);

    // 10. CSV Import (valid + duplicate + invalid row) & Export (formula injection protection)
    const csvPayload = [
      'firstName,lastName,primaryPhone,email,category',
      '"=HYPERLINK(""http://evil.com"",""Evil"")",Formula,9811122233,formula@example.com,REGULAR',
      'Duplicate,Phone,9876543210,dup@example.com,REGULAR',
      ',MissingName,9811122244,bad@example.com,REGULAR',
    ].join('\n');

    const importPreviewRes = await request(app.getHttpServer())
      .post('/api/v1/customers/import')
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .set(CONTEXT_HEADERS.BRANCH_ID, branchMoodbidriId)
      .send({
        fileName: 'batch-check.csv',
        csvContent: csvPayload,
      })
      .expect(201);

    const previewData = (
      importPreviewRes.body as ApiSuccessResponse<{
        jobId: string;
        validRows: number;
        duplicateRows: number;
        errorRows: number;
      }>
    ).data;
    expect(previewData.validRows).toBe(1);
    expect(previewData.duplicateRows).toBe(1);
    expect(previewData.errorRows).toBe(1);

    const confirmImportRes = await request(app.getHttpServer())
      .post(`/api/v1/customers/import/${previewData.jobId}/confirm`)
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({ skipDuplicates: true })
      .expect(200);

    expect(
      (confirmImportRes.body as ApiSuccessResponse<{ importedRows: number }>)
        .data.importedRows,
    ).toBe(1);

    // Export CSV neutralizes leading "=" and never exposes internal notes
    const exportRes = await request(app.getHttpServer())
      .get('/api/v1/customers/export')
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .expect(200);

    expect(exportRes.headers['content-type']).toContain('text/csv');
    expect(exportRes.text).toContain(`"'=HYPERLINK`);
    expect(exportRes.text).not.toContain('prefers titanium frames');

    // 11. Safe Merge & Deactivation & Cross-tenant block
    const extraDupRes = await request(app.getHttpServer())
      .post('/api/v1/customers')
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({
        firstName: 'Mohd',
        lastName: 'Sheikh',
        primaryPhone: '9876543210',
        confirmDuplicate: true,
      })
      .expect(201);

    const extraDupId = (extraDupRes.body as ApiSuccessResponse<{ id: string }>)
      .data.id;

    await request(app.getHttpServer())
      .post(`/api/v1/customers/${customer1.id}/merge`)
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({
        sourceCustomerId: extraDupId,
        confirm: true,
        reason: 'Confirmed same individual',
      })
      .expect(200);

    const mergedSourceCheck = await request(app.getHttpServer())
      .get(`/api/v1/customers/${extraDupId}`)
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .expect(200);

    expect(
      (
        mergedSourceCheck.body as ApiSuccessResponse<{
          status: string;
          mergedIntoCustomer: { id: string } | null;
        }>
      ).data.status,
    ).toBe('MERGED');
    expect(
      (
        mergedSourceCheck.body as ApiSuccessResponse<{
          mergedIntoCustomer: { id: string } | null;
        }>
      ).data.mergedIntoCustomer?.id,
    ).toBe(customer1.id);

    // Deactivate customer1 -> hidden from default ACTIVE list, visible in INACTIVE
    await request(app.getHttpServer())
      .patch(`/api/v1/customers/${customer1.id}/status`)
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({ status: 'INACTIVE', reason: 'Moved city' })
      .expect(200);

    const activeListRes = await request(app.getHttpServer())
      .get('/api/v1/customers')
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .expect(200);

    expect(
      (
        activeListRes.body as ApiSuccessResponse<{
          items: Array<{ id: string }>;
        }>
      ).data.items.some((c) => c.id === customer1.id),
    ).toBe(false);

    // Cross-tenant isolation: Org B owner gets 404 accessing Org A customer
    await request(app.getHttpServer())
      .get(`/api/v1/customers/${customer1.id}`)
      .set('Authorization', `Bearer ${regB.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgBId)
      .expect(404);
  });

  it('supports family relationships, C/O search, role distinction, independent promotion, safe relationship removal, and authorization boundaries', async () => {
    const suffix = Date.now() + 77;
    const ownerAEmail = `family-owner-a-${suffix}@optica-test.in`;
    const ownerBEmail = `family-owner-b-${suffix}@optica-test.in`;
    const readStaffEmail = `family-reader-${suffix}@optica-test.in`;
    createdUserEmails.push(ownerAEmail, ownerBEmail, readStaffEmail);

    const regARes = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        firstName: 'Zaid',
        lastName: 'Raza',
        email: ownerAEmail,
        password: 'StrongPassword#2026',
        organizationName: `Family Optics A ${suffix}`,
        branchName: 'Moodbidri HQ',
      })
      .expect(201);
    const regA = (regARes.body as ApiSuccessResponse<AuthPayload>).data;
    const orgAId = regA.context!.organizationId;
    const branchAId = regA.context!.activeBranchId!;
    createdOrgIds.push(orgAId);

    const regBRes = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        firstName: 'Other',
        lastName: 'Org',
        email: ownerBEmail,
        password: 'StrongPassword#2026',
        organizationName: `Family Optics B ${suffix}`,
        branchName: 'Mumbai HQ',
      })
      .expect(201);
    const regB = (regBRes.body as ApiSuccessResponse<AuthPayload>).data;
    const orgBId = regB.context!.organizationId;
    createdOrgIds.push(orgBId);

    // Register Father (Mohammed), Independent Customer (Solo), and Foreign Customer in Org B
    const fatherRes = await request(app.getHttpServer())
      .post('/api/v1/customers')
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .set(CONTEXT_HEADERS.BRANCH_ID, branchAId)
      .send({
        firstName: 'Mohammed',
        lastName: 'Pasha',
        primaryPhone: '9845111222',
        secondaryPhone: '9845111333',
        gender: 'MALE',
        initialNote: 'Father private internal note',
      })
      .expect(201);
    const fatherId = (fatherRes.body as ApiSuccessResponse<{ id: string }>).data
      .id;

    const soloRes = await request(app.getHttpServer())
      .post('/api/v1/customers')
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({
        firstName: 'Solo',
        lastName: 'Customer',
        primaryPhone: '9845999000',
      })
      .expect(201);
    const soloId = (soloRes.body as ApiSuccessResponse<{ id: string }>).data.id;

    const foreignRes = await request(app.getHttpServer())
      .post('/api/v1/customers')
      .set('Authorization', `Bearer ${regB.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgBId)
      .send({ firstName: 'Foreign', lastName: 'Person' })
      .expect(201);
    const foreignId = (foreignRes.body as ApiSuccessResponse<{ id: string }>)
      .data.id;

    // 1. Register new Son (Ahmed) under Father with C/O
    const sonRegRes = await request(app.getHttpServer())
      .post(`/api/v1/customers/${fatherId}/family/register`)
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .set(CONTEXT_HEADERS.BRANCH_ID, branchAId)
      .send({
        firstName: 'Ahmed',
        lastName: 'Pasha',
        dateOfBirth: '2012-04-10',
        gender: 'MALE',
        careOfName: 'Mohammed Pasha',
        relationshipType: 'SON',
        setAsPrimaryAccountDependent: true,
        confirmDuplicate: true,
      })
      .expect(201);

    const son = (
      sonRegRes.body as ApiSuccessResponse<{
        member: {
          id: string;
          customerNumber: string;
          primaryAccountHolderId: string;
        };
        relationship: { id: string };
      }>
    ).data;
    expect(son.member.customerNumber).toMatch(/^CUS-/);
    expect(son.member.primaryAccountHolderId).toBe(fatherId);

    // 2. Link existing Solo customer with OTHER + custom description
    const linkOtherRes = await request(app.getHttpServer())
      .post(`/api/v1/customers/${fatherId}/family/link`)
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({
        relatedCustomerId: soloId,
        relationshipType: 'OTHER',
        relationshipDescription: 'Family Optometry Sponsor',
      })
      .expect(201);
    const otherRelId = (linkOtherRes.body as ApiSuccessResponse<{ id: string }>)
      .data.id;

    // 3. Prevent duplicate relationship (both forward & reverse inverse)
    await request(app.getHttpServer())
      .post(`/api/v1/customers/${fatherId}/family/link`)
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({
        relatedCustomerId: son.member.id,
        relationshipType: 'SON',
      })
      .expect(409);

    await request(app.getHttpServer())
      .post(`/api/v1/customers/${son.member.id}/family/link`)
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({
        relatedCustomerId: fatherId,
        relationshipType: 'FATHER',
      })
      .expect(409);

    // 4. Prevent self-relationship & cross-organization relationship
    await request(app.getHttpServer())
      .post(`/api/v1/customers/${fatherId}/family/link`)
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({
        relatedCustomerId: fatherId,
        relationshipType: 'GUARDIAN',
      })
      .expect(400);

    await request(app.getHttpServer())
      .post(`/api/v1/customers/${fatherId}/family/link`)
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({
        relatedCustomerId: foreignId,
        relationshipType: 'GUARDIAN',
      })
      .expect(404);

    // 5. Search by C/O name, family member name, and normalized mobile, verifying accountRole distinction
    const searchByCoRes = await request(app.getHttpServer())
      .get('/api/v1/customers/search?q=Mohammed%20Pasha')
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .expect(200);
    const coItems = (
      searchByCoRes.body as ApiSuccessResponse<{
        items: Array<{ id: string; accountRole: string }>;
      }>
    ).data.items;
    expect(coItems.find((i) => i.id === fatherId)?.accountRole).toBe(
      'PRIMARY_ACCOUNT_HOLDER',
    );
    expect(coItems.find((i) => i.id === son.member.id)?.accountRole).toBe(
      'FAMILY_MEMBER',
    );

    // Searching by family member name ("Ahmed") returns Father too!
    const searchByFamilyName = await request(app.getHttpServer())
      .get('/api/v1/customers/search?q=Ahmed')
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .expect(200);
    expect(
      (
        searchByFamilyName.body as ApiSuccessResponse<{
          items: Array<{ id: string }>;
        }>
      ).data.items.some((i) => i.id === fatherId),
    ).toBe(true);

    // Searching by alternative mobile ("9845111333") finds Father
    const searchAltMobile = await request(app.getHttpServer())
      .get('/api/v1/customers/search?q=%2B91%209845111333')
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .expect(200);
    expect(
      (
        searchAltMobile.body as ApiSuccessResponse<{
          items: Array<{ id: string }>;
        }>
      ).data.items.some((i) => i.id === fatherId),
    ).toBe(true);

    // 6. Promote Son to Independent Account Holder without losing family relationship history
    await request(app.getHttpServer())
      .patch(`/api/v1/customers/${son.member.id}/primary-account-holder`)
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({
        primaryAccountHolderId: null,
        reason: 'Son became adult independent customer',
      })
      .expect(200);

    const sonFamilyAfterPromo = await request(app.getHttpServer())
      .get(`/api/v1/customers/${son.member.id}/family`)
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .expect(200);
    const sonFamData = (
      sonFamilyAfterPromo.body as ApiSuccessResponse<{
        accountRole: string;
        primaryAccountHolder: unknown;
        relationships: Array<{ member: { id: string } }>;
      }>
    ).data;
    expect(sonFamData.accountRole).toBe('INDEPENDENT');
    expect(sonFamData.primaryAccountHolder).toBeNull();
    expect(sonFamData.relationships.some((r) => r.member.id === fatherId)).toBe(
      true,
    );

    // 7. Removing relationship preserves both profiles completely
    await request(app.getHttpServer())
      .delete(`/api/v1/customers/${fatherId}/family/${otherRelId}`)
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .expect(200);

    await request(app.getHttpServer())
      .get(`/api/v1/customers/${soloId}`)
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .expect(200);

    // 8. Unauthorized user cannot mutate family links or access linked private notes
    const viewerRoleRes = await request(app.getHttpServer())
      .post('/api/v1/roles')
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({
        code: 'FAMILY_READER',
        name: 'Family Reader',
        scope: 'BRANCH',
        permissionKeys: [OPTICA_PERMISSIONS.CUSTOMERS_READ],
      })
      .expect(201);
    const viewerRoleId = (
      viewerRoleRes.body as ApiSuccessResponse<{ id: string }>
    ).data.id;

    const invRes = await request(app.getHttpServer())
      .post('/api/v1/auth/invitations')
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({
        email: readStaffEmail,
        roleId: viewerRoleId,
        branchIds: [branchAId],
      })
      .expect(201);
    const invToken = (invRes.body as ApiSuccessResponse<{ token: string }>).data
      .token;

    const accRes = await request(app.getHttpServer())
      .post('/api/v1/auth/invitations/accept')
      .send({
        token: invToken,
        firstName: 'Reader',
        lastName: 'Staff',
        password: 'StaffPassword#2026',
      })
      .expect(200);
    const readerToken = (accRes.body as ApiSuccessResponse<AuthPayload>).data
      .accessToken;

    await request(app.getHttpServer())
      .post(`/api/v1/customers/${fatherId}/family/link`)
      .set('Authorization', `Bearer ${readerToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .set(CONTEXT_HEADERS.BRANCH_ID, branchAId)
      .send({
        relatedCustomerId: soloId,
        relationshipType: 'OTHER',
        relationshipDescription: 'Test',
      })
      .expect(403);

    await request(app.getHttpServer())
      .get(`/api/v1/customers/${fatherId}/notes`)
      .set('Authorization', `Bearer ${readerToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .set(CONTEXT_HEADERS.BRANCH_ID, branchAId)
      .expect(403);
  });
});
