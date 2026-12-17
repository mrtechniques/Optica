import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';

export interface LinkedRecordEligibilityResult {
  eligible: boolean;
  blockingReason: string | null;
}

/**
 * Central interface for linked-record retention and active-transaction checks.
 * Modules 04, 06, 07, 08, and 10 rely on this guard rather than duplicating
 * retention rules across business modules.
 */
@Injectable()
export class RetentionLinkGuardService {
  async evaluateLinkedRecordEligibility(
    tx: Prisma.TransactionClient,
    doc: {
      organizationId: string;
      salesInvoiceId: string | null;
      purchaseOrderId: string | null;
      grnId: string | null;
      encounterId: string | null;
      spectacleOrderId: string | null;
    },
  ): Promise<LinkedRecordEligibilityResult> {
    if (doc.salesInvoiceId) {
      const invoice = await tx.salesInvoice.findFirst({
        where: {
          id: doc.salesInvoiceId,
          organizationId: doc.organizationId,
        },
        select: { status: true, invoiceNumber: true },
      });
      if (invoice && invoice.status === 'ISSUED') {
        return {
          eligible: false,
          blockingReason: `Linked SalesInvoice ${invoice.invoiceNumber} is still ISSUED`,
        };
      }
    }

    if (doc.purchaseOrderId) {
      const po = await tx.purchaseOrder.findFirst({
        where: {
          id: doc.purchaseOrderId,
          organizationId: doc.organizationId,
        },
        select: { status: true, purchaseOrderNumber: true },
      });
      if (po && !['CLOSED', 'CANCELLED', 'REJECTED'].includes(po.status)) {
        return {
          eligible: false,
          blockingReason: `Linked PurchaseOrder ${po.purchaseOrderNumber} is in active status ${po.status}`,
        };
      }
    }

    if (doc.grnId) {
      const grn = await tx.goodsReceivedNote.findFirst({
        where: { id: doc.grnId, organizationId: doc.organizationId },
        select: { status: true, grnNumber: true },
      });
      if (grn && ['DRAFT', 'PENDING_INSPECTION'].includes(grn.status)) {
        return {
          eligible: false,
          blockingReason: `Linked GRN ${grn.grnNumber} is in active status ${grn.status}`,
        };
      }
    }

    if (doc.encounterId) {
      const enc = await tx.clinicalEncounter.findFirst({
        where: {
          id: doc.encounterId,
          organizationId: doc.organizationId,
        },
        select: { status: true },
      });
      if (enc && !['COMPLETED', 'CANCELLED'].includes(enc.status)) {
        return {
          eligible: false,
          blockingReason: `Linked ClinicalEncounter is in active status ${enc.status}`,
        };
      }
    }

    if (doc.spectacleOrderId) {
      const order = await tx.spectacleOrder.findFirst({
        where: {
          id: doc.spectacleOrderId,
          organizationId: doc.organizationId,
        },
        select: { status: true, orderNumber: true },
      });
      if (
        order &&
        !['DELIVERED', 'COMPLETED', 'CANCELLED'].includes(order.status)
      ) {
        return {
          eligible: false,
          blockingReason: `Linked SpectacleOrder ${order.orderNumber} is in active status ${order.status}`,
        };
      }
    }

    return { eligible: true, blockingReason: null };
  }
}
