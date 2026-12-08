import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { PortalUpdateNotificationPreferencesDto } from './dto/customer-portal.dto';

@Injectable()
export class CustomerPortalNotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  async listNotifications(organizationId: string, customerId: string) {
    return this.prisma.notification.findMany({
      where: {
        organizationId,
        recipientType: 'CUSTOMER',
        recipientId: customerId,
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: {
        id: true,
        channel: true,
        category: true,
        eventKey: true,
        renderedSubject: true,
        renderedBody: true,
        status: true,
        readAt: true,
        createdAt: true,
      },
    });
  }

  async markRead(
    organizationId: string,
    customerId: string,
    notificationId: string,
  ) {
    const notif = await this.prisma.notification.findFirst({
      where: {
        id: notificationId,
        organizationId,
        recipientType: 'CUSTOMER',
        recipientId: customerId,
      },
    });
    if (!notif) {
      throw new NotFoundException('Notification not found');
    }

    return this.prisma.notification.update({
      where: { id: notif.id },
      data: {
        status: 'READ',
        readAt: notif.readAt ?? new Date(),
      },
      select: { id: true, status: true, readAt: true },
    });
  }

  async markAllRead(organizationId: string, customerId: string) {
    const result = await this.prisma.notification.updateMany({
      where: {
        organizationId,
        recipientType: 'CUSTOMER',
        recipientId: customerId,
        readAt: null,
      },
      data: {
        status: 'READ',
        readAt: new Date(),
      },
    });
    return { updatedCount: result.count };
  }

  async getPreferences(organizationId: string, customerId: string) {
    const consent = await this.prisma.customerConsent.findUnique({
      where: { customerId },
    });
    return {
      organizationId,
      customerId,
      emailEnabled: consent?.emailTransactional ?? true,
      smsEnabled: consent?.smsTransactional ?? true,
      whatsappEnabled: consent?.whatsappTransactional ?? true,
      inAppEnabled: true,
      consentStatus: consent?.marketingConsentStatus ?? 'NOT_GIVEN',
    };
  }

  async updatePreferences(
    organizationId: string,
    customerId: string,
    dto: PortalUpdateNotificationPreferencesDto,
  ) {
    await this.prisma.customerConsent.upsert({
      where: { customerId },
      update: {
        ...(dto.emailEnabled !== undefined
          ? { emailTransactional: dto.emailEnabled }
          : {}),
        ...(dto.smsEnabled !== undefined
          ? { smsTransactional: dto.smsEnabled }
          : {}),
        ...(dto.whatsappEnabled !== undefined
          ? { whatsappTransactional: dto.whatsappEnabled }
          : {}),
      },
      create: {
        organizationId,
        customerId,
        marketingConsentStatus: 'OPTED_IN',
        emailTransactional: dto.emailEnabled ?? true,
        smsTransactional: dto.smsEnabled ?? true,
        whatsappTransactional: dto.whatsappEnabled ?? true,
      },
    });
    return this.getPreferences(organizationId, customerId);
  }
}
