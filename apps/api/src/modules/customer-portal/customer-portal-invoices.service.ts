import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';

@Injectable()
export class CustomerPortalInvoicesService {
  constructor(private readonly prisma: PrismaService) {}

  async listInvoices(organizationId: string, customerId: string) {
    return this.prisma.salesInvoice.findMany({
      where: {
        organizationId,
        sale: {
          OR: [{ customerId }, { payerCustomerId: customerId }],
        },
      },
      orderBy: { issuedAt: 'desc' },
      select: {
        id: true,
        invoiceNumber: true,
        invoiceType: true,
        status: true,
        issuedAt: true,
        discountAmount: true,
        taxableAmount: true,
        cgstAmount: true,
        sgstAmount: true,
        igstAmount: true,
        taxAmount: true,
        grandTotal: true,
        sale: {
          select: {
            paymentStatus: true,
            paidAmount: true,
            balanceDue: true,
          },
        },
        branch: { select: { id: true, name: true } },
      },
    });
  }

  async getInvoice(
    organizationId: string,
    customerId: string,
    invoiceId: string,
  ) {
    const invoice = await this.prisma.salesInvoice.findFirst({
      where: {
        id: invoiceId,
        organizationId,
        sale: {
          OR: [{ customerId }, { payerCustomerId: customerId }],
        },
      },
      select: {
        id: true,
        invoiceNumber: true,
        invoiceType: true,
        status: true,
        issuedAt: true,
        sellerSnapshot: true,
        buyerSnapshot: true,
        lineItemsSnapshot: true,
        discountAmount: true,
        taxableAmount: true,
        cgstAmount: true,
        sgstAmount: true,
        igstAmount: true,
        taxAmount: true,
        grandTotal: true,
        sale: {
          select: {
            paymentStatus: true,
            paidAmount: true,
            balanceDue: true,
          },
        },
        branch: { select: { id: true, name: true, city: true } },
      },
    });
    if (!invoice) {
      throw new NotFoundException('Invoice not found');
    }
    return invoice;
  }

  async listPayments(organizationId: string, customerId: string) {
    return this.prisma.salePayment.findMany({
      where: {
        organizationId,
        customerId,
      },
      orderBy: { paidAt: 'desc' },
      select: {
        id: true,
        paymentNumber: true,
        referenceNumber: true,
        paymentMethod: true,
        amount: true,
        status: true,
        paidAt: true,
      },
    });
  }
}
