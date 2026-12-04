import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import {
  API_PREFIX,
  ApiSuccessResponse,
  CONTEXT_HEADERS,
  OPTICA_PERMISSIONS,
} from '@optica/shared';
import cookieParser from 'cookie-parser';
import request, { Response } from 'supertest';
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

function getData<T>(res: Response): T {
  return (res.body as ApiSuccessResponse<T>).data;
}

describeIfDb('Module 08 Clinic & Eye Testing (e2e)', () => {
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
    if (prisma && createdOrgIds.length > 0) {
      await prisma.externalPrescription.deleteMany({
        where: { organizationId: { in: createdOrgIds } },
      });
      await prisma.prescription.deleteMany({
        where: { organizationId: { in: createdOrgIds } },
      });
      await prisma.clinicalEncounter.deleteMany({
        where: { organizationId: { in: createdOrgIds } },
      });
      await prisma.clinicQueueEntry.deleteMany({
        where: { organizationId: { in: createdOrgIds } },
      });
      await prisma.appointment.deleteMany({
        where: { organizationId: { in: createdOrgIds } },
      });
      await prisma.patient.deleteMany({
        where: { organizationId: { in: createdOrgIds } },
      });
      await prisma.organization.deleteMany({
        where: { id: { in: createdOrgIds } },
      });
    }
    if (prisma && createdUserEmails.length > 0) {
      await prisma.user.deleteMany({
        where: { email: { in: createdUserEmails } },
      });
    }
    if (app) {
      await app.close();
    }
  });

  it('executes patient registration, family representatives, appointments with conflict detection, queue, encounter, refraction, prescriptions, external Rx, and clinical RBAC', async () => {
    const ts = Date.now();
    const ownerEmail = `clinic-owner-${ts}@optica.test`;
    const receptionistEmail = `clinic-recep-${ts}@optica.test`;
    createdUserEmails.push(ownerEmail, receptionistEmail);

    const regRes = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/auth/register`)
      .send({
        firstName: 'Dr',
        lastName: 'Rao',
        email: ownerEmail,
        password: 'Password@123',
        organizationName: `Optica Clinic ${ts}`,
        branchName: 'Clinic HQ',
      })
      .expect(201);

    const auth = getData<AuthPayload>(regRes);
    const orgId = auth.context!.organizationId;
    const branchId = auth.context!.activeBranchId!;
    createdOrgIds.push(orgId);

    const headers = {
      Authorization: `Bearer ${auth.accessToken}`,
      [CONTEXT_HEADERS.ORGANIZATION_ID]: orgId,
      [CONTEXT_HEADERS.BRANCH_ID]: branchId,
    };

    // Create Father (CRM Customer) & Son (CRM Customer)
    const fatherRes = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/customers`)
      .set(headers)
      .send({
        firstName: 'Mohammed',
        lastName: 'Ali',
        primaryPhone: '9820098200',
      })
      .expect(201);
    const fatherId = getData<{ id: string }>(fatherRes).id;

    const sonRes = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/customers`)
      .set(headers)
      .send({
        firstName: 'Ahmed',
        lastName: 'Ali',
        primaryAccountHolderId: fatherId,
      })
      .expect(201);
    const sonId = getData<{ id: string }>(sonRes).id;

    // 1. Register Son as Patient + Link Father as Guardian
    const patRes = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/clinic/patients`)
      .set(headers)
      .send({
        customerId: sonId,
        firstName: 'Ahmed',
        lastName: 'Ali',
        medicalAlertSummary: 'Mild seasonal allergy',
      })
      .expect(201);
    const patient = getData<{ id: string; patientNumber: string }>(patRes);
    expect(patient.patientNumber).toMatch(/^PAT-/);

    // Duplicate customer -> patient registration rejected (409)
    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/clinic/patients`)
      .set(headers)
      .send({
        customerId: sonId,
        firstName: 'Ahmed',
      })
      .expect(409);

    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/clinic/patients/${patient.id}/representatives`)
      .set(headers)
      .send({
        representativeCustomerId: fatherId,
        relationship: 'PARENT',
        isGuardian: true,
        isAuthorizedRepresentative: true,
        authorizationBasis: 'Parent / Legal Guardian',
      })
      .expect(201);

    // 2. Book Appointment + Conflict Detection
    const today = new Date().toISOString().slice(0, 10);
    const start1 = new Date(`${today}T10:00:00Z`).toISOString();
    const apptRes = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/clinic/appointments`)
      .set(headers)
      .send({
        patientId: patient.id,
        appointmentDate: today,
        startTime: start1,
        durationMinutes: 30,
        appointmentType: 'ROUTINE_EYE_TEST',
        assignedOptometristId: auth.user.id,
        bookingCustomerId: fatherId,
        guardianCustomerId: fatherId,
      })
      .expect(201);
    const appt = getData<{ id: string; appointmentNumber: string }>(apptRes);
    expect(appt.appointmentNumber).toMatch(/^APT-/);

    // Overlapping slot for same clinician rejected (409)
    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/clinic/appointments`)
      .set(headers)
      .send({
        patientId: patient.id,
        appointmentDate: today,
        startTime: new Date(`${today}T10:15:00Z`).toISOString(),
        durationMinutes: 30,
        assignedOptometristId: auth.user.id,
      })
      .expect(409);

    // 3. Check-in -> Queue -> Call -> Start Exam (creates Encounter)
    const checkInRes = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/clinic/appointments/${appt.id}/check-in`)
      .set(headers)
      .send({})
      .expect(201);
    const queueEntryId = getData<{ queueEntry: { id: string } }>(checkInRes)
      .queueEntry.id;

    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/clinic/queue/${queueEntryId}/call`)
      .set(headers)
      .send({})
      .expect(201);

    const startRes = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/clinic/queue/${queueEntryId}/start`)
      .set(headers)
      .send({})
      .expect(201);
    const encounterId = getData<{ encounter: { id: string } }>(startRes)
      .encounter.id;

    // 4. Visual Acuity, Refraction, Measurements & Validation
    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/clinic/encounters/${encounterId}/visual-acuity`)
      .set(headers)
      .send({
        eye: 'OD',
        measurementType: 'SNELLEN',
        distanceVision: '6/9',
        unaidedVision: '6/18',
      })
      .expect(201);

    // Invalid axis > 180 rejected (400)
    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/clinic/encounters/${encounterId}/refraction`)
      .set(headers)
      .send({
        refractionType: 'FINAL',
        eye: 'OD',
        sphere: '-1.25',
        cylinder: '-0.50',
        axis: 195,
      })
      .expect(400);

    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/clinic/encounters/${encounterId}/refraction`)
      .set(headers)
      .send({
        refractionType: 'FINAL',
        eye: 'OD',
        sphere: '-1.25',
        cylinder: '-0.50',
        axis: 90,
        pupillaryDistance: '62',
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/clinic/encounters/${encounterId}/measurements`)
      .set(headers)
      .send({
        measurementCode: 'IOP',
        measurementName: 'Intraocular Pressure',
        value: '14',
        unit: 'mmHg',
        eye: 'OD',
      })
      .expect(201);

    // 5. Prescription Draft -> Issue -> Amend -> Print HTML
    const rxRes = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/clinic/prescriptions`)
      .set(headers)
      .send({
        patientId: patient.id,
        encounterId,
        items: [
          {
            eye: 'OD',
            sphere: '-1.25',
            cylinder: '-0.50',
            axis: 90,
            distancePd: '62',
          },
          {
            eye: 'OS',
            sphere: '-1.00',
            cylinder: '-0.25',
            axis: 85,
            distancePd: '62',
          },
        ],
      })
      .expect(201);
    const rx = getData<{ id: string; prescriptionNumber: string }>(rxRes);
    expect(rx.prescriptionNumber).toMatch(/^RX-/);

    const issuedRx = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/clinic/prescriptions/${rx.id}/issue`)
      .set(headers)
      .send({})
      .expect(201);
    expect(getData<{ status: string }>(issuedRx).status).toBe('ISSUED');

    const amendRes = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/clinic/prescriptions/${rx.id}/amend`)
      .set(headers)
      .send({
        patientId: patient.id,
        items: [
          {
            eye: 'OD',
            sphere: '-1.50',
            cylinder: '-0.50',
            axis: 90,
            distancePd: '62',
          },
        ],
      })
      .expect(201);
    const amendedRx = getData<{ id: string; status: string }>(amendRes);
    expect(amendedRx.status).toBe('ISSUED');

    const origAfterAmend = await request(app.getHttpServer())
      .get(`/${API_PREFIX}/clinic/prescriptions/${rx.id}`)
      .set(headers)
      .expect(200);
    expect(getData<{ status: string }>(origAfterAmend).status).toBe(
      'SUPERSEDED',
    );

    const printRes = await request(app.getHttpServer())
      .get(`/${API_PREFIX}/clinic/prescriptions/${amendedRx.id}/print`)
      .set(headers)
      .expect(200);
    expect(printRes.text).toContain('Optical Prescription');

    // Complete encounter
    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/clinic/encounters/${encounterId}/complete`)
      .set(headers)
      .send({})
      .expect(201);

    // 6. External Prescription -> Verify
    const extRes = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/clinic/external-prescriptions`)
      .set(headers)
      .send({
        patientId: patient.id,
        externalPrescriberName: 'Dr. Nair',
        clinicOrHospitalName: 'City Eye Care',
        prescriptionDate: today,
        measurements: { OD: { sphere: '-1.00' }, OS: { sphere: '-1.00' } },
      })
      .expect(201);
    const extId = getData<{ id: string }>(extRes).id;

    const verifyExt = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/clinic/external-prescriptions/${extId}/verify`)
      .set(headers)
      .send({})
      .expect(201);
    expect(
      getData<{ verificationStatus: string }>(verifyExt).verificationStatus,
    ).toBe('VERIFIED');

    // 7. Security Boundary: Receptionist without clinical permissions is blocked from clinical notes/encounters/Rx
    const recepRoleRes = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/roles`)
      .set(headers)
      .send({
        code: `RECEP_${ts}`,
        name: 'Front Desk Receptionist',
        scope: 'BRANCH',
        permissionKeys: [
          OPTICA_PERMISSIONS.CLINIC_VIEW_DASHBOARD,
          OPTICA_PERMISSIONS.CLINIC_VIEW_APPOINTMENTS,
          OPTICA_PERMISSIONS.CLINIC_VIEW_PATIENT_BASIC,
        ],
      })
      .expect(201);
    const recepRoleId = getData<{ id: string }>(recepRoleRes).id;

    const invRes = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/auth/invitations`)
      .set(headers)
      .send({
        email: receptionistEmail,
        roleId: recepRoleId,
        branchIds: [branchId],
      })
      .expect(201);
    const invToken = getData<{ token: string }>(invRes).token;

    const acceptRes = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/auth/invitations/accept`)
      .send({
        token: invToken,
        firstName: 'Front',
        lastName: 'Desk',
        password: 'Password@123',
      })
      .expect(200);
    const recepToken = getData<AuthPayload>(acceptRes).accessToken;

    const recepHeaders = {
      Authorization: `Bearer ${recepToken}`,
      [CONTEXT_HEADERS.ORGANIZATION_ID]: orgId,
      [CONTEXT_HEADERS.BRANCH_ID]: branchId,
    };

    // Can view basic patient (medicalAlertSummary masked as null)
    const recepPatRes = await request(app.getHttpServer())
      .get(`/${API_PREFIX}/clinic/patients/${patient.id}`)
      .set(recepHeaders)
      .expect(200);
    expect(
      getData<{ medicalAlertSummary: string | null }>(recepPatRes)
        .medicalAlertSummary,
    ).toBeNull();

    // Blocked (403) from clinical encounters, prescriptions, and medical history
    await request(app.getHttpServer())
      .get(`/${API_PREFIX}/clinic/encounters/${encounterId}`)
      .set(recepHeaders)
      .expect(403);
    await request(app.getHttpServer())
      .get(`/${API_PREFIX}/clinic/prescriptions/${amendedRx.id}`)
      .set(recepHeaders)
      .expect(403);
    await request(app.getHttpServer())
      .get(`/${API_PREFIX}/clinic/patients/${patient.id}/history`)
      .set(recepHeaders)
      .expect(403);
  });
});
