import { ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';

@Injectable()
export class CustomerPortalAccessService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Returns patientIds strictly owned by this customer OR where the customer
   * holds an ACTIVE, non-expired, explicitly authorized PatientRepresentative link.
   * Payer relationships NEVER grant clinical access.
   */
  async getAuthorizedPatientIds(
    organizationId: string,
    customerId: string,
  ): Promise<string[]> {
    const today = new Date();
    const [ownPatient, repLinks] = await Promise.all([
      this.prisma.patient.findFirst({
        where: { organizationId, customerId, status: 'ACTIVE' },
        select: { id: true },
      }),
      this.prisma.patientRepresentative.findMany({
        where: {
          organizationId,
          representativeCustomerId: customerId,
          status: 'ACTIVE',
          isAuthorizedRepresentative: true,
        },
        select: {
          patientId: true,
          validFrom: true,
          validUntil: true,
        },
      }),
    ]);

    const ids = new Set<string>();
    if (ownPatient) {
      ids.add(ownPatient.id);
    }

    for (const rep of repLinks) {
      if (rep.validFrom && rep.validFrom > today) continue;
      if (rep.validUntil && rep.validUntil < today) continue;
      ids.add(rep.patientId);
    }

    return Array.from(ids);
  }

  async assertPatientAccess(
    organizationId: string,
    customerId: string,
    patientId: string,
  ): Promise<void> {
    const allowed = await this.getAuthorizedPatientIds(
      organizationId,
      customerId,
    );
    if (!allowed.includes(patientId)) {
      throw new ForbiddenException(
        'Customer is not authorized to access this patient clinical record',
      );
    }
  }
}
