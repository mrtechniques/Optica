import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { CustomerPortalAccessService } from './customer-portal-access.service';

@Injectable()
export class CustomerPortalPrescriptionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accessService: CustomerPortalAccessService,
  ) {}

  async listPrescriptions(organizationId: string, customerId: string) {
    const patientIds = await this.accessService.getAuthorizedPatientIds(
      organizationId,
      customerId,
    );
    if (patientIds.length === 0) {
      return { prescriptions: [], externalPrescriptions: [] };
    }

    const [prescriptions, externalPrescriptions] = await Promise.all([
      this.prisma.prescription.findMany({
        where: {
          organizationId,
          patientId: { in: patientIds },
          status: 'ISSUED',
        },
        orderBy: { issuedDate: 'desc' },
        select: {
          id: true,
          prescriptionNumber: true,
          prescriptionType: true,
          status: true,
          issuedDate: true,
          expiryDate: true,
          patient: {
            select: {
              id: true,
              patientNumber: true,
              firstName: true,
              lastName: true,
            },
          },
          prescribingClinician: {
            select: { firstName: true, lastName: true },
          },
          externalPrescriberName: true,
          items: {
            select: {
              id: true,
              eye: true,
              sphere: true,
              cylinder: true,
              axis: true,
              add: true,
              distancePd: true,
              nearPd: true,
              prism: true,
              lensTypeRecommendation: true,
            },
          },
        },
      }),
      this.prisma.externalPrescription.findMany({
        where: {
          organizationId,
          patientId: { in: patientIds },
        },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          externalPrescriberName: true,
          clinicOrHospitalName: true,
          prescriptionDate: true,
          verificationStatus: true,
          patient: {
            select: { id: true, firstName: true, lastName: true },
          },
        },
      }),
    ]);

    return { prescriptions, externalPrescriptions };
  }

  async getPrescription(
    organizationId: string,
    customerId: string,
    prescriptionId: string,
  ) {
    const rx = await this.prisma.prescription.findFirst({
      where: {
        id: prescriptionId,
        organizationId,
        status: 'ISSUED',
      },
      select: {
        id: true,
        patientId: true,
        prescriptionNumber: true,
        prescriptionType: true,
        status: true,
        issuedDate: true,
        expiryDate: true,
        externalPrescriberName: true,
        sourceDocumentReference: true,
        patient: {
          select: {
            id: true,
            patientNumber: true,
            firstName: true,
            lastName: true,
          },
        },
        prescribingClinician: {
          select: { firstName: true, lastName: true },
        },
        items: {
          select: {
            id: true,
            eye: true,
            sphere: true,
            cylinder: true,
            axis: true,
            add: true,
            distancePd: true,
            nearPd: true,
            prism: true,
            lensTypeRecommendation: true,
          },
        },
      },
    });

    if (!rx) {
      throw new NotFoundException('Prescription not found');
    }

    await this.accessService.assertPatientAccess(
      organizationId,
      customerId,
      rx.patientId,
    );

    const { sourceDocumentReference, ...safeRx } = rx;
    return {
      ...safeRx,
      hasAttachedDocument: Boolean(sourceDocumentReference),
    };
  }
}
