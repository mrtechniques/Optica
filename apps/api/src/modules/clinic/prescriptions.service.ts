import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  isValidOpticalAdd,
  isValidOpticalAxis,
  isValidOpticalCylinder,
  isValidOpticalSphere,
} from '@optica/validators';
import { PrescriptionStatus, Prisma } from '@prisma/client';
import { type FullTenantContext } from '../../common/decorators/security.decorators';
import { AuditService } from '../../core/audit/audit.service';
import { PrismaService } from '../../database/prisma.service';
import { ClinicNumberService } from './clinic-number.service';
import { ClinicSettingsService } from './clinic-settings.service';
import {
  CreatePrescriptionDto,
  PrescriptionItemInputDto,
} from './dto/clinic.dto';

@Injectable()
export class PrescriptionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly numberService: ClinicNumberService,
    private readonly settingsService: ClinicSettingsService,
    private readonly auditService: AuditService,
  ) {}

  private validateAndMapItems(
    organizationId: string,
    items: PrescriptionItemInputDto[],
  ) {
    const toDec = (val: string | number | null | undefined) =>
      val !== undefined && val !== null && String(val).trim() !== ''
        ? new Prisma.Decimal(val)
        : null;

    return items.map((item) => {
      if (
        item.sphere !== undefined &&
        item.sphere !== null &&
        item.sphere !== '' &&
        !isValidOpticalSphere(Number(item.sphere))
      ) {
        throw new BadRequestException(
          'Sphere must be between -30.00 and +30.00',
        );
      }
      if (
        item.cylinder !== undefined &&
        item.cylinder !== null &&
        item.cylinder !== '' &&
        !isValidOpticalCylinder(Number(item.cylinder))
      ) {
        throw new BadRequestException(
          'Cylinder must be between -12.00 and +12.00',
        );
      }
      if (
        item.axis !== undefined &&
        item.axis !== null &&
        !isValidOpticalAxis(item.axis)
      ) {
        throw new BadRequestException(
          'Axis must be an integer between 1 and 180',
        );
      }
      if (
        item.add !== undefined &&
        item.add !== null &&
        item.add !== '' &&
        !isValidOpticalAdd(Number(item.add))
      ) {
        throw new BadRequestException(
          'Addition must be between 0.00 and +5.00',
        );
      }

      return {
        organizationId,
        eye: item.eye,
        sphere: toDec(item.sphere),
        cylinder: toDec(item.cylinder),
        axis: item.axis ?? null,
        add: toDec(item.add),
        prism: toDec(item.prism),
        prismBase: item.prismBase ?? null,
        distancePd: toDec(item.distancePd),
        nearPd: toDec(item.nearPd),
        lensTypeRecommendation: item.lensTypeRecommendation ?? null,
        usageRecommendation: item.usageRecommendation ?? null,
        notes: item.notes ?? null,
      };
    });
  }

  async listPrescriptions(
    context: FullTenantContext,
    query: {
      status?: PrescriptionStatus;
      patientId?: string;
      page?: number;
      limit?: number;
    },
  ) {
    const branchId = context.activeBranchId;
    if (!branchId) {
      throw new BadRequestException('Active branch context is required');
    }
    const page = Math.max(1, Number(query.page ?? 1));
    const limit = Math.min(100, Math.max(1, Number(query.limit ?? 25)));
    const where: Prisma.PrescriptionWhereInput = {
      organizationId: context.organizationId,
      branchId,
      ...(query.status ? { status: query.status } : {}),
      ...(query.patientId ? { patientId: query.patientId } : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.prescription.findMany({
        where,
        include: {
          patient: {
            select: {
              id: true,
              patientNumber: true,
              firstName: true,
              lastName: true,
              preferredName: true,
            },
          },
          prescribingClinician: {
            select: { id: true, firstName: true, lastName: true },
          },
          items: true,
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.prescription.count({ where }),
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

  async getPrescription(context: FullTenantContext, id: string) {
    const rx = await this.prisma.prescription.findFirst({
      where: {
        id,
        organizationId: context.organizationId,
      },
      include: {
        patient: {
          select: {
            id: true,
            patientNumber: true,
            firstName: true,
            lastName: true,
            preferredName: true,
            dateOfBirth: true,
            gender: true,
          },
        },
        branch: {
          select: {
            id: true,
            name: true,
            code: true,
            phone: true,
            addressLine1: true,
            city: true,
          },
        },
        prescribingClinician: {
          select: { id: true, firstName: true, lastName: true },
        },
        items: true,
        supersededBy: { select: { id: true, prescriptionNumber: true } },
        amendsPrescription: { select: { id: true, prescriptionNumber: true } },
      },
    });
    if (!rx) {
      throw new NotFoundException('Prescription not found');
    }
    return rx;
  }

  async createDraft(context: FullTenantContext, dto: CreatePrescriptionDto) {
    const branchId = context.activeBranchId;
    if (!branchId) {
      throw new BadRequestException('Active branch context is required');
    }

    const patient = await this.prisma.patient.findFirst({
      where: {
        id: dto.patientId,
        organizationId: context.organizationId,
        deletedAt: null,
      },
    });
    if (!patient) {
      throw new NotFoundException('Patient not found');
    }

    const mappedItems = this.validateAndMapItems(
      context.organizationId,
      dto.items,
    );

    const created = await this.prisma.$transaction(async (tx) => {
      const prescriptionNumber = await this.numberService.allocateNext(
        context.organizationId,
        'RX',
        'RX',
        tx,
      );
      return tx.prescription.create({
        data: {
          organizationId: context.organizationId,
          branchId,
          patientId: dto.patientId,
          encounterId: dto.encounterId ?? null,
          prescriptionNumber,
          prescriptionType: 'IN_HOUSE',
          status: 'DRAFT',
          expiryDate: dto.expiryDate ? new Date(dto.expiryDate) : null,
          prescribingClinicianId: context.userId,
          clinicalNotes: dto.clinicalNotes ?? null,
          items: { create: mappedItems },
        },
        include: { items: true },
      });
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId,
      actorUserId: context.userId,
      action: 'clinic.prescription.created',
      entityType: 'Prescription',
      entityId: created.id,
      metadata: {
        prescriptionNumber: created.prescriptionNumber,
        patientId: created.patientId,
      },
    });

    return created;
  }

  async issuePrescription(context: FullTenantContext, id: string) {
    const rx = await this.getPrescription(context, id);
    if (rx.status !== 'DRAFT') {
      throw new BadRequestException(
        `Prescription in status ${rx.status} cannot be issued`,
      );
    }

    const settings = await this.settingsService.getSettings(context);
    const issuedDate = new Date();
    const expiryDate =
      rx.expiryDate ??
      new Date(
        issuedDate.getTime() +
          settings.defaultPrescriptionValidDays * 24 * 60 * 60 * 1000,
      );

    const issued = await this.prisma.prescription.update({
      where: { id },
      data: {
        status: 'ISSUED',
        issuedDate,
        expiryDate,
        prescribingClinicianId: rx.prescribingClinicianId ?? context.userId,
      },
      include: { items: true },
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: rx.branchId,
      actorUserId: context.userId,
      action: 'clinic.prescription.issued',
      entityType: 'Prescription',
      entityId: issued.id,
      metadata: { prescriptionNumber: issued.prescriptionNumber },
    });

    return issued;
  }

  async amendPrescription(
    context: FullTenantContext,
    id: string,
    dto: CreatePrescriptionDto,
  ) {
    const original = await this.getPrescription(context, id);
    if (original.status !== 'ISSUED') {
      throw new BadRequestException(
        'Only an ISSUED prescription can be amended via replacement',
      );
    }

    const mappedItems = this.validateAndMapItems(
      context.organizationId,
      dto.items,
    );
    const settings = await this.settingsService.getSettings(context);
    const issuedDate = new Date();
    const expiryDate = dto.expiryDate
      ? new Date(dto.expiryDate)
      : new Date(
          issuedDate.getTime() +
            settings.defaultPrescriptionValidDays * 24 * 60 * 60 * 1000,
        );

    const replacement = await this.prisma.$transaction(async (tx) => {
      const prescriptionNumber = await this.numberService.allocateNext(
        context.organizationId,
        'RX',
        'RX',
        tx,
      );

      const newRx = await tx.prescription.create({
        data: {
          organizationId: context.organizationId,
          branchId: original.branchId,
          patientId: original.patientId,
          encounterId: dto.encounterId ?? original.encounterId,
          prescriptionNumber,
          prescriptionType: original.prescriptionType,
          status: 'ISSUED',
          issuedDate,
          expiryDate,
          prescribingClinicianId: context.userId,
          clinicalNotes: dto.clinicalNotes ?? original.clinicalNotes,
          items: { create: mappedItems },
        },
        include: { items: true },
      });

      await tx.prescription.update({
        where: { id: original.id },
        data: {
          status: 'SUPERSEDED',
          supersededById: newRx.id,
        },
      });

      return newRx;
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: original.branchId,
      actorUserId: context.userId,
      action: 'clinic.prescription.amended',
      entityType: 'Prescription',
      entityId: replacement.id,
      metadata: {
        originalPrescriptionId: original.id,
        replacementNumber: replacement.prescriptionNumber,
      },
    });

    return replacement;
  }

  async cancelPrescription(context: FullTenantContext, id: string) {
    const rx = await this.getPrescription(context, id);
    if (['CANCELLED', 'SUPERSEDED'].includes(rx.status)) {
      throw new BadRequestException(`Prescription is already ${rx.status}`);
    }
    return this.prisma.prescription.update({
      where: { id },
      data: { status: 'CANCELLED' },
    });
  }

  renderPrintableHtml(
    rx: Awaited<ReturnType<PrescriptionsService['getPrescription']>>,
  ): string {
    const clinicianName = rx.prescribingClinician
      ? `${rx.prescribingClinician.firstName} ${rx.prescribingClinician.lastName}`
      : 'Optometrist';
    const patientName =
      rx.patient.preferredName ??
      `${rx.patient.firstName} ${rx.patient.lastName ?? ''}`.trim();

    const rows = rx.items
      .map(
        (item) => `
      <tr>
        <td><strong>${item.eye}</strong></td>
        <td>${item.sphere?.toString() ?? '—'}</td>
        <td>${item.cylinder?.toString() ?? '—'}</td>
        <td>${item.axis ?? '—'}</td>
        <td>${item.add?.toString() ?? '—'}</td>
        <td>${item.distancePd?.toString() ?? '—'}</td>
        <td>${item.nearPd?.toString() ?? '—'}</td>
        <td>${item.lensTypeRecommendation ?? '—'}</td>
      </tr>`,
      )
      .join('');

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Optical Prescription - ${rx.prescriptionNumber}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; color: #111827; margin: 24px; font-size: 13px; }
    .header { display: flex; justify-content: space-between; border-bottom: 2px solid #0f766e; padding-bottom: 12px; margin-bottom: 16px; }
    table { width: 100%; border-collapse: collapse; margin: 16px 0; }
    th, td { border: 1px solid #d1d5db; padding: 8px; text-align: center; }
    th { background: #f0fdfa; }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <h2 style="margin:0">${rx.branch.name}</h2>
      <div>${rx.branch.addressLine1 ?? ''} ${rx.branch.city ?? ''}</div>
      <div>${rx.branch.phone ?? ''}</div>
    </div>
    <div style="text-align:right">
      <div><strong>Prescription #:</strong> ${rx.prescriptionNumber}</div>
      <div><strong>Status:</strong> ${rx.status}</div>
      <div><strong>Issued:</strong> ${rx.issuedDate ? rx.issuedDate.toISOString().slice(0, 10) : 'Draft'}</div>
      ${rx.expiryDate ? `<div><strong>Valid Until:</strong> ${rx.expiryDate.toISOString().slice(0, 10)}</div>` : ''}
    </div>
  </div>
  <div>
    <strong>Patient:</strong> ${patientName} (${rx.patient.patientNumber})<br/>
    <strong>Prescribing Clinician:</strong> ${clinicianName}
  </div>
  <table>
    <thead>
      <tr>
        <th>Eye</th>
        <th>SPH</th>
        <th>CYL</th>
        <th>AXIS</th>
        <th>ADD</th>
        <th>Dist PD</th>
        <th>Near PD</th>
        <th>Lens Rec.</th>
      </tr>
    </thead>
    <tbody>${rows}</tbody>
  </table>
  ${rx.clinicalNotes ? `<p><strong>Notes:</strong> ${rx.clinicalNotes}</p>` : ''}
</body>
</html>`;
  }
}
