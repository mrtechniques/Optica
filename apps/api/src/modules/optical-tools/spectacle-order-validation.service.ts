import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { CLINICAL_ASSISTANCE_DISCLAIMER } from './optical-math.util';

export interface OrderValidationFinding {
  severity: 'BLOCKING_ERROR' | 'WARNING' | 'INFORMATION';
  code: string;
  message: string;
}

@Injectable()
export class SpectacleOrderValidationService {
  constructor(private readonly prisma: PrismaService) {}

  async validateOrder(organizationId: string, orderId: string) {
    const order = await this.prisma.spectacleOrder.findFirst({
      where: { id: orderId, organizationId },
      include: {
        prescription: { include: { items: true } },
        frameSelection: true,
        lensConfigurations: true,
        fittingMeasurements: true,
      },
    });

    if (!order) {
      throw new NotFoundException('Spectacle order not found');
    }

    const findings: OrderValidationFinding[] = [];

    if (!order.prescription && !order.externalPrescriptionId) {
      findings.push({
        severity: 'BLOCKING_ERROR',
        code: 'MISSING_PRESCRIPTION',
        message:
          'Spectacle order requires an issued or external prescription before lab dispatch.',
      });
    } else if (order.prescription) {
      if (order.prescription.status !== 'ISSUED') {
        findings.push({
          severity: 'BLOCKING_ERROR',
          code: 'PRESCRIPTION_NOT_ISSUED',
          message: `Linked prescription status is ${order.prescription.status}, expected ISSUED.`,
        });
      }
      if (order.prescription.items.length === 0) {
        findings.push({
          severity: 'BLOCKING_ERROR',
          code: 'EMPTY_PRESCRIPTION_ITEMS',
          message: 'Linked prescription has no OD/OS eye power entries.',
        });
      }
      for (const item of order.prescription.items) {
        if (item.cylinder && !item.cylinder.isZero() && !item.axis) {
          findings.push({
            severity: 'BLOCKING_ERROR',
            code: 'MISSING_AXIS',
            message: `Eye ${item.eye} has cylinder power without an axis.`,
          });
        }
        if (item.sphere && item.sphere.abs().greaterThanOrEqualTo(4)) {
          findings.push({
            severity: 'WARNING',
            code: 'HIGH_POWER_VERTEX_CHECK',
            message: `Eye ${item.eye} sphere (${item.sphere.toFixed(2)} D) >= 4.00 D: verify vertex distance and high-index lens selection.`,
          });
        }
      }
    }

    if (order.lensConfigurations.length === 0) {
      findings.push({
        severity: 'BLOCKING_ERROR',
        code: 'MISSING_LENS_CONFIGURATION',
        message: 'At least one lens configuration is required before dispatch.',
      });
    }

    const hasPdMeasurement = order.fittingMeasurements.some((m) =>
      m.measurementCode.toUpperCase().includes('PD'),
    );
    if (!hasPdMeasurement) {
      findings.push({
        severity: 'WARNING',
        code: 'MISSING_PD_MEASUREMENT',
        message: 'No PD fitting measurement recorded on this order.',
      });
    }

    if (!order.frameSelection) {
      findings.push({
        severity: 'INFORMATION',
        code: 'NO_FRAME_SELECTION',
        message:
          'No in-store frame selection attached (customer own frame / lens-only order).',
      });
    }

    const blockingCount = findings.filter(
      (f) => f.severity === 'BLOCKING_ERROR',
    ).length;
    const warningCount = findings.filter(
      (f) => f.severity === 'WARNING',
    ).length;

    return {
      orderId: order.id,
      orderNumber: order.orderNumber,
      isReadyForLabDispatch: blockingCount === 0,
      blockingCount,
      warningCount,
      findings,
      disclaimer: CLINICAL_ASSISTANCE_DISCLAIMER,
    };
  }
}
