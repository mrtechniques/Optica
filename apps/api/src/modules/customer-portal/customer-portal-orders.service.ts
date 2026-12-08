import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';

const ORDER_TIMELINE_MAP: Record<string, { step: number; label: string }> = {
  DRAFT: { step: 1, label: 'Order received' },
  CONFIRMED: { step: 2, label: 'Order confirmed' },
  IN_PROGRESS: { step: 3, label: 'Processing' },
  SENT_TO_LAB: { step: 4, label: 'Sent to laboratory' },
  LAB_PROCESSING: { step: 5, label: 'Laboratory processing' },
  RECEIVED_FROM_LAB: { step: 6, label: 'Received from laboratory' },
  QC_PENDING: { step: 7, label: 'Quality inspection' },
  QC_PASSED: { step: 7, label: 'Quality inspection passed' },
  READY_FOR_DELIVERY: { step: 8, label: 'Ready for collection' },
  DELIVERED: { step: 9, label: 'Delivered' },
  CANCELLED: { step: 0, label: 'Cancelled' },
};

@Injectable()
export class CustomerPortalOrdersService {
  constructor(private readonly prisma: PrismaService) {}

  private mapTimeline(status: string) {
    return (
      ORDER_TIMELINE_MAP[status] ?? {
        step: 3,
        label: status.replace(/_/g, ' '),
      }
    );
  }

  async listOrders(organizationId: string, customerId: string) {
    const orders = await this.prisma.spectacleOrder.findMany({
      where: {
        organizationId,
        OR: [
          { customerId },
          { payerCustomerId: customerId },
          { orderingCustomerId: customerId },
          { wearerCustomerId: customerId },
        ],
      },
      orderBy: { orderDate: 'desc' },
      select: {
        id: true,
        orderNumber: true,
        orderType: true,
        status: true,
        orderDate: true,
        expectedCompletionDate: true,
        deliveryDate: true,
        branch: { select: { id: true, name: true, city: true } },
        sale: {
          select: {
            paymentStatus: true,
            paidAmount: true,
            balanceDue: true,
            grandTotal: true,
          },
        },
      },
    });

    return orders.map((o) => ({
      ...o,
      portalStage: this.mapTimeline(o.status),
    }));
  }

  async getOrder(organizationId: string, customerId: string, orderId: string) {
    const order = await this.prisma.spectacleOrder.findFirst({
      where: {
        id: orderId,
        organizationId,
        OR: [
          { customerId },
          { payerCustomerId: customerId },
          { orderingCustomerId: customerId },
          { wearerCustomerId: customerId },
        ],
      },
      select: {
        id: true,
        orderNumber: true,
        orderType: true,
        status: true,
        orderDate: true,
        expectedCompletionDate: true,
        deliveryDate: true,
        branch: { select: { id: true, name: true, city: true, phone: true } },
        frameSelection: {
          select: {
            frameBrandSnapshot: true,
            modelSnapshot: true,
            colour: true,
            eyeSize: true,
          },
        },
        lensConfigurations: {
          select: {
            eye: true,
            lensCategory: true,
            lensBrand: true,
            lensModel: true,
            lensMaterial: true,
            coating: true,
          },
        },
        sale: {
          select: {
            paymentStatus: true,
            paidAmount: true,
            balanceDue: true,
            grandTotal: true,
          },
        },
        deliveries: {
          select: {
            deliveryDate: true,
            deliveryMethod: true,
            status: true,
          },
        },
        warranties: {
          select: {
            id: true,
            coverageType: true,
            startDate: true,
            expiryDate: true,
            status: true,
          },
        },
      },
    });

    if (!order) {
      throw new NotFoundException('Spectacle order not found');
    }

    return {
      ...order,
      portalStage: this.mapTimeline(order.status),
    };
  }
}
