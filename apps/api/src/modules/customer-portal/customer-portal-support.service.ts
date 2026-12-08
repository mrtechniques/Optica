import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import {
  PortalCreateSupportTicketDto,
  PortalSupportReplyDto,
} from './dto/customer-portal.dto';

@Injectable()
export class CustomerPortalSupportService {
  constructor(private readonly prisma: PrismaService) {}

  async listTickets(
    organizationId: string,
    customerId: string,
    portalAccountId: string,
  ) {
    return this.prisma.customerPortalSupportTicket.findMany({
      where: { organizationId, customerId, portalAccountId },
      orderBy: { updatedAt: 'desc' },
      include: {
        _count: { select: { messages: true } },
      },
    });
  }

  async getTicket(
    organizationId: string,
    customerId: string,
    portalAccountId: string,
    ticketId: string,
  ) {
    const ticket = await this.prisma.customerPortalSupportTicket.findFirst({
      where: { id: ticketId, organizationId, customerId, portalAccountId },
      include: {
        messages: { orderBy: { createdAt: 'asc' } },
      },
    });
    if (!ticket) {
      throw new NotFoundException('Support enquiry not found');
    }
    return ticket;
  }

  async createTicket(
    organizationId: string,
    customerId: string,
    portalAccountId: string,
    dto: PortalCreateSupportTicketDto,
  ) {
    const ticketNumber = `ENQ-${Date.now().toString(36).toUpperCase()}`;
    return this.prisma.customerPortalSupportTicket.create({
      data: {
        organizationId,
        customerId,
        portalAccountId,
        ticketNumber,
        category: dto.category,
        status: 'OPEN',
        subject: dto.subject.trim(),
        orderId: dto.orderId ?? null,
        appointmentId: dto.appointmentId ?? null,
        messages: {
          create: {
            senderType: 'CUSTOMER',
            senderId: portalAccountId,
            body: dto.message.trim(),
          },
        },
      },
      include: { messages: true },
    });
  }

  async addMessage(
    organizationId: string,
    customerId: string,
    portalAccountId: string,
    ticketId: string,
    dto: PortalSupportReplyDto,
  ) {
    const ticket = await this.getTicket(
      organizationId,
      customerId,
      portalAccountId,
      ticketId,
    );

    return this.prisma.$transaction(async (tx) => {
      const msg = await tx.customerPortalSupportMessage.create({
        data: {
          ticketId: ticket.id,
          senderType: 'CUSTOMER',
          senderId: portalAccountId,
          body: dto.message.trim(),
        },
      });
      await tx.customerPortalSupportTicket.update({
        where: { id: ticket.id },
        data: { status: 'OPEN' },
      });
      return msg;
    });
  }
}
