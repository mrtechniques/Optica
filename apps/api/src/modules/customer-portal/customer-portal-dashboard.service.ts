import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { CustomerPortalAccessService } from './customer-portal-access.service';

@Injectable()
export class CustomerPortalDashboardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accessService: CustomerPortalAccessService,
  ) {}

  async getDashboard(organizationId: string, customerId: string) {
    const [org, customer, patientIds] = await Promise.all([
      this.prisma.organization.findUnique({
        where: { id: organizationId },
        select: { id: true, name: true, legalName: true },
      }),
      this.prisma.customer.findFirst({
        where: { id: customerId, organizationId },
        select: {
          id: true,
          customerNumber: true,
          displayName: true,
          firstName: true,
          lastName: true,
          primaryPhone: true,
          email: true,
          dateOfBirth: true,
        },
      }),
      this.accessService.getAuthorizedPatientIds(organizationId, customerId),
    ]);

    if (!org || !customer) {
      throw new NotFoundException('Customer or organization context not found');
    }

    const [
      upcomingAppointmentsCount,
      activeOrdersCount,
      latestPrescription,
      salesAgg,
      recentInvoices,
      unreadNotificationsCount,
    ] = await Promise.all([
      patientIds.length > 0
        ? this.prisma.appointment.count({
            where: {
              organizationId,
              patientId: { in: patientIds },
              appointmentDate: {
                gte: new Date(new Date().setHours(0, 0, 0, 0)),
              },
              status: { in: ['REQUESTED', 'CONFIRMED', 'CHECKED_IN'] },
            },
          })
        : Promise.resolve(0),
      this.prisma.spectacleOrder.count({
        where: {
          organizationId,
          OR: [
            { customerId },
            { orderingCustomerId: customerId },
            { wearerCustomerId: customerId },
          ],
          status: { notIn: ['DELIVERED', 'CANCELLED'] },
        },
      }),
      patientIds.length > 0
        ? this.prisma.prescription.findFirst({
            where: {
              organizationId,
              patientId: { in: patientIds },
              status: 'ISSUED',
            },
            orderBy: { issuedDate: 'desc' },
            select: { id: true, prescriptionNumber: true, issuedDate: true },
          })
        : Promise.resolve(null),
      this.prisma.sale.aggregate({
        where: {
          organizationId,
          OR: [{ customerId }, { payerCustomerId: customerId }],
          status: { notIn: ['CANCELLED', 'VOIDED'] },
        },
        _sum: { balanceDue: true },
      }),
      this.prisma.salesInvoice.findMany({
        where: {
          organizationId,
          sale: {
            OR: [{ customerId }, { payerCustomerId: customerId }],
          },
        },
        orderBy: { issuedAt: 'desc' },
        take: 5,
        select: {
          id: true,
          invoiceNumber: true,
          status: true,
          grandTotal: true,
          issuedAt: true,
        },
      }),
      this.prisma.notification.count({
        where: {
          organizationId,
          recipientType: 'CUSTOMER',
          recipientId: customerId,
          status: { not: 'READ' },
        },
      }),
    ]);

    const profileFields = [
      customer.firstName,
      customer.lastName,
      customer.primaryPhone,
      customer.email,
      customer.dateOfBirth,
    ];
    const completed = profileFields.filter(Boolean).length;
    const profileCompletionPercent = Math.round(
      (completed / profileFields.length) * 100,
    );

    return {
      organization: org,
      customer: {
        id: customer.id,
        customerNumber: customer.customerNumber,
        displayName: customer.displayName,
        profileCompletionPercent,
      },
      summary: {
        upcomingAppointmentsCount,
        activeOrdersCount,
        latestPrescriptionDate: latestPrescription?.issuedDate ?? null,
        latestPrescriptionNumber:
          latestPrescription?.prescriptionNumber ?? null,
        outstandingBalance: (
          salesAgg._sum?.balanceDue ?? new Prisma.Decimal('0.00')
        ).toFixed(2),
        unreadNotificationsCount,
      },
      recentInvoices: recentInvoices.map((inv) => ({
        id: inv.id,
        invoiceNumber: inv.invoiceNumber,
        status: inv.status,
        totalAmount: inv.grandTotal.toFixed(2),
        issuedAt: inv.issuedAt,
      })),
    };
  }
}
