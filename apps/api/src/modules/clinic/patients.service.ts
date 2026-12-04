import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { OPTICA_PERMISSIONS } from '@optica/shared';
import { PatientStatus } from '@prisma/client';
import { type FullTenantContext } from '../../common/decorators/security.decorators';
import { AuditService } from '../../core/audit/audit.service';
import { PrismaService } from '../../database/prisma.service';
import { ClinicNumberService } from './clinic-number.service';
import {
  AddMedicalHistoryDto,
  AddRepresentativeDto,
  CreateClinicalDocumentDto,
  CreatePatientDto,
  UpdatePatientDto,
} from './dto/clinic.dto';

@Injectable()
export class PatientsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly numberService: ClinicNumberService,
    private readonly auditService: AuditService,
  ) {}

  private hasPermission(
    context: FullTenantContext,
    permission: string,
  ): boolean {
    return context.isOwner || context.permissions.includes(permission);
  }

  async listPatients(
    context: FullTenantContext,
    query: {
      status?: PatientStatus;
      search?: string;
      page?: number;
      limit?: number;
    },
  ) {
    const page = Math.max(1, Number(query.page ?? 1));
    const limit = Math.min(100, Math.max(1, Number(query.limit ?? 20)));
    const where: Record<string, unknown> = {
      organizationId: context.organizationId,
      deletedAt: null,
    };
    if (query.status) where.status = query.status;
    if (query.search?.trim()) {
      const s = query.search.trim();
      where.OR = [
        { patientNumber: { contains: s, mode: 'insensitive' } },
        { firstName: { contains: s, mode: 'insensitive' } },
        { lastName: { contains: s, mode: 'insensitive' } },
        { primaryContact: { contains: s, mode: 'insensitive' } },
        { customer: { displayName: { contains: s, mode: 'insensitive' } } },
        { customer: { customerNumber: { contains: s, mode: 'insensitive' } } },
      ];
    }

    const canViewClinical = this.hasPermission(
      context,
      OPTICA_PERMISSIONS.CLINIC_VIEW_PATIENT_CLINICAL,
    );

    const [items, total] = await Promise.all([
      this.prisma.patient.findMany({
        where,
        select: {
          id: true,
          patientNumber: true,
          customerId: true,
          firstName: true,
          lastName: true,
          preferredName: true,
          dateOfBirth: true,
          gender: true,
          primaryContact: true,
          status: true,
          createdAt: true,
          medicalAlertSummary: canViewClinical,
          customer: {
            select: {
              id: true,
              customerNumber: true,
              displayName: true,
              primaryPhone: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.patient.count({ where }),
    ]);

    return {
      items,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  async getPatient(context: FullTenantContext, id: string) {
    const canViewClinical = this.hasPermission(
      context,
      OPTICA_PERMISSIONS.CLINIC_VIEW_PATIENT_CLINICAL,
    );

    const patient = await this.prisma.patient.findFirst({
      where: {
        id,
        organizationId: context.organizationId,
        deletedAt: null,
      },
      include: {
        customer: {
          select: {
            id: true,
            customerNumber: true,
            displayName: true,
            primaryPhone: true,
            email: true,
            primaryAccountHolderId: true,
          },
        },
        representatives: {
          include: {
            representativeCustomer: {
              select: {
                id: true,
                customerNumber: true,
                displayName: true,
                primaryPhone: true,
              },
            },
          },
        },
      },
    });

    if (!patient) {
      throw new NotFoundException('Patient not found');
    }

    if (!canViewClinical) {
      return {
        ...patient,
        medicalAlertSummary: null,
        bloodGroup: null,
      };
    }

    return patient;
  }

  async createPatient(context: FullTenantContext, dto: CreatePatientDto) {
    if (dto.customerId) {
      const customer = await this.prisma.customer.findFirst({
        where: {
          id: dto.customerId,
          organizationId: context.organizationId,
          deletedAt: null,
        },
      });
      if (!customer) {
        throw new BadRequestException(
          'Linked customer does not exist in this organization',
        );
      }
      const existingPatient = await this.prisma.patient.findFirst({
        where: {
          organizationId: context.organizationId,
          customerId: dto.customerId,
          deletedAt: null,
        },
      });
      if (existingPatient) {
        throw new ConflictException(
          `Customer is already registered as patient ${existingPatient.patientNumber}`,
        );
      }
    }

    const patient = await this.prisma.$transaction(async (tx) => {
      const patientNumber = await this.numberService.allocateNext(
        context.organizationId,
        'PAT',
        'PAT',
        tx,
      );

      return tx.patient.create({
        data: {
          organizationId: context.organizationId,
          customerId: dto.customerId ?? null,
          patientNumber,
          firstName: dto.firstName.trim(),
          lastName: dto.lastName?.trim() ?? null,
          preferredName:
            dto.preferredName?.trim() ??
            [dto.firstName.trim(), dto.lastName?.trim()]
              .filter(Boolean)
              .join(' '),
          dateOfBirth: dto.dateOfBirth ? new Date(dto.dateOfBirth) : null,
          gender: dto.gender ?? null,
          bloodGroup: dto.bloodGroup ?? null,
          occupation: dto.occupation ?? null,
          primaryContact: dto.primaryContact ?? null,
          emergencyContact: dto.emergencyContact ?? null,
          medicalAlertSummary: dto.medicalAlertSummary ?? null,
          createdById: context.userId,
        },
      });
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: context.activeBranchId,
      actorUserId: context.userId,
      action: 'clinic.patient.created',
      entityType: 'Patient',
      entityId: patient.id,
      metadata: {
        patientNumber: patient.patientNumber,
        customerId: patient.customerId,
      },
    });

    return patient;
  }

  async updatePatient(
    context: FullTenantContext,
    id: string,
    dto: UpdatePatientDto,
  ) {
    const existing = await this.prisma.patient.findFirst({
      where: {
        id,
        organizationId: context.organizationId,
        deletedAt: null,
      },
    });
    if (!existing) {
      throw new NotFoundException('Patient not found');
    }

    if (
      (dto.medicalAlertSummary !== undefined || dto.bloodGroup !== undefined) &&
      !this.hasPermission(
        context,
        OPTICA_PERMISSIONS.CLINIC_UPDATE_PATIENT_CLINICAL,
      )
    ) {
      throw new ForbiddenException(
        'Missing permission to update clinical patient fields',
      );
    }

    return this.prisma.patient.update({
      where: { id },
      data: {
        firstName: dto.firstName?.trim() ?? existing.firstName,
        lastName: dto.lastName !== undefined ? dto.lastName : existing.lastName,
        preferredName:
          dto.preferredName !== undefined
            ? dto.preferredName
            : existing.preferredName,
        dateOfBirth:
          dto.dateOfBirth !== undefined
            ? dto.dateOfBirth
              ? new Date(dto.dateOfBirth)
              : null
            : existing.dateOfBirth,
        bloodGroup:
          dto.bloodGroup !== undefined ? dto.bloodGroup : existing.bloodGroup,
        occupation:
          dto.occupation !== undefined ? dto.occupation : existing.occupation,
        primaryContact:
          dto.primaryContact !== undefined
            ? dto.primaryContact
            : existing.primaryContact,
        emergencyContact:
          dto.emergencyContact !== undefined
            ? dto.emergencyContact
            : existing.emergencyContact,
        medicalAlertSummary:
          dto.medicalAlertSummary !== undefined
            ? dto.medicalAlertSummary
            : existing.medicalAlertSummary,
        status: dto.status ?? existing.status,
      },
    });
  }

  async listRepresentatives(context: FullTenantContext, patientId: string) {
    await this.getPatient(context, patientId);
    return this.prisma.patientRepresentative.findMany({
      where: {
        organizationId: context.organizationId,
        patientId,
      },
      include: {
        representativeCustomer: {
          select: {
            id: true,
            customerNumber: true,
            displayName: true,
            primaryPhone: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async addRepresentative(
    context: FullTenantContext,
    patientId: string,
    dto: AddRepresentativeDto,
  ) {
    await this.getPatient(context, patientId);
    const customer = await this.prisma.customer.findFirst({
      where: {
        id: dto.representativeCustomerId,
        organizationId: context.organizationId,
        deletedAt: null,
      },
    });
    if (!customer) {
      throw new BadRequestException(
        'Representative customer does not exist in this organization',
      );
    }

    return this.prisma.patientRepresentative.create({
      data: {
        organizationId: context.organizationId,
        patientId,
        representativeCustomerId: dto.representativeCustomerId,
        relationship: dto.relationship,
        isGuardian: Boolean(dto.isGuardian),
        isAuthorizedRepresentative: Boolean(dto.isAuthorizedRepresentative),
        authorizationBasis: dto.authorizationBasis ?? null,
        validFrom: dto.validFrom ? new Date(dto.validFrom) : null,
        validUntil: dto.validUntil ? new Date(dto.validUntil) : null,
        consentRecordedById: context.userId,
        status: 'ACTIVE',
      },
      include: {
        representativeCustomer: {
          select: {
            id: true,
            customerNumber: true,
            displayName: true,
          },
        },
      },
    });
  }

  async removeRepresentative(
    context: FullTenantContext,
    patientId: string,
    representativeId: string,
  ) {
    const existing = await this.prisma.patientRepresentative.findFirst({
      where: {
        id: representativeId,
        patientId,
        organizationId: context.organizationId,
      },
    });
    if (!existing) {
      throw new NotFoundException('Representative link not found');
    }
    return this.prisma.patientRepresentative.update({
      where: { id: representativeId },
      data: { status: 'REVOKED' },
    });
  }

  async listMedicalHistory(context: FullTenantContext, patientId: string) {
    await this.getPatient(context, patientId);
    return this.prisma.patientMedicalHistory.findMany({
      where: {
        organizationId: context.organizationId,
        patientId,
      },
      orderBy: { recordedAt: 'desc' },
    });
  }

  async addMedicalHistory(
    context: FullTenantContext,
    patientId: string,
    dto: AddMedicalHistoryDto,
  ) {
    await this.getPatient(context, patientId);
    const entry = await this.prisma.patientMedicalHistory.create({
      data: {
        organizationId: context.organizationId,
        patientId,
        category: dto.category,
        description: dto.description.trim(),
        source: dto.source ?? null,
        recordedById: context.userId,
      },
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: context.activeBranchId,
      actorUserId: context.userId,
      action: 'clinic.medical_history.added',
      entityType: 'PatientMedicalHistory',
      entityId: entry.id,
      metadata: { patientId, category: entry.category },
    });

    return entry;
  }

  async listDocuments(context: FullTenantContext, patientId: string) {
    await this.getPatient(context, patientId);
    return this.prisma.clinicalDocument.findMany({
      where: {
        organizationId: context.organizationId,
        patientId,
      },
      orderBy: { uploadedAt: 'desc' },
    });
  }

  async addDocument(
    context: FullTenantContext,
    patientId: string,
    dto: CreateClinicalDocumentDto,
  ) {
    await this.getPatient(context, patientId);
    const doc = await this.prisma.clinicalDocument.create({
      data: {
        organizationId: context.organizationId,
        patientId,
        encounterId: dto.encounterId ?? null,
        documentType: dto.documentType,
        fileName: dto.fileName,
        storageReference: dto.storageReference,
        notes: dto.notes ?? null,
        uploadedById: context.userId,
      },
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: context.activeBranchId,
      actorUserId: context.userId,
      action: 'clinic.document.uploaded',
      entityType: 'ClinicalDocument',
      entityId: doc.id,
      metadata: { patientId, documentType: doc.documentType },
    });

    return doc;
  }

  async getPatientAppointments(context: FullTenantContext, patientId: string) {
    await this.getPatient(context, patientId);
    return this.prisma.appointment.findMany({
      where: {
        organizationId: context.organizationId,
        patientId,
      },
      orderBy: { startTime: 'desc' },
      take: 50,
    });
  }

  async getPatientPrescriptions(context: FullTenantContext, patientId: string) {
    await this.getPatient(context, patientId);
    const [inHouse, external] = await Promise.all([
      this.prisma.prescription.findMany({
        where: { organizationId: context.organizationId, patientId },
        include: { items: true },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.externalPrescription.findMany({
        where: { organizationId: context.organizationId, patientId },
        orderBy: { createdAt: 'desc' },
      }),
    ]);
    return { inHouse, external };
  }
}
