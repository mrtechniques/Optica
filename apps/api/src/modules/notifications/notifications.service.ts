import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { NotificationDispatcherService } from './notification-dispatcher.service';
import { NotificationPreferencesService } from './notification-preferences.service';
import { NotificationSchedulerService } from './notification-scheduler.service';
import { NotificationTemplateService } from './notification-template.service';

@Injectable()
export class NotificationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly templateService: NotificationTemplateService,
    private readonly preferencesService: NotificationPreferencesService,
    private readonly dispatcher: NotificationDispatcherService,
    private readonly scheduler: NotificationSchedulerService,
  ) {}

  async setupNotifications(organizationId: string, actorUserId: string) {
    const { createdTemplates } = await this.templateService.setupDefaults(
      organizationId,
      actorUserId,
    );

    const defaultRules = [
      {
        eventKey: 'clinic.appointment_reminder',
        name: 'Appointment Reminder (24h before)',
        category: 'REMINDER' as const,
        channels: ['SMS' as const, 'WHATSAPP' as const],
        leadTimeMinutes: 1440,
        templateCode: 'APPOINTMENT_REMINDER_SMS',
      },
      {
        eventKey: 'orders.ready_for_collection',
        name: 'Spectacle Order Ready for Collection',
        category: 'TRANSACTIONAL' as const,
        channels: ['WHATSAPP' as const, 'SMS' as const],
        leadTimeMinutes: 0,
        templateCode: 'ORDER_READY_WHATSAPP',
      },
      {
        eventKey: 'sales.payment_received',
        name: 'Customer Payment Receipt',
        category: 'TRANSACTIONAL' as const,
        channels: ['EMAIL' as const],
        leadTimeMinutes: 0,
        templateCode: 'PAYMENT_RECEIPT_EMAIL',
      },
      {
        eventKey: 'inventory.low_stock',
        name: 'Low Stock Staff Alert',
        category: 'ALERT' as const,
        channels: ['IN_APP' as const],
        leadTimeMinutes: 0,
        templateCode: 'LOW_STOCK_ALERT_INAPP',
      },
    ];

    let createdRules = 0;
    for (const r of defaultRules) {
      const existing = await this.prisma.notificationAutomationRule.findUnique({
        where: {
          organizationId_eventKey: { organizationId, eventKey: r.eventKey },
        },
      });
      if (!existing) {
        await this.prisma.notificationAutomationRule.create({
          data: {
            organizationId,
            eventKey: r.eventKey,
            name: r.name,
            category: r.category,
            channels: r.channels,
            isEnabled: true,
            leadTimeMinutes: r.leadTimeMinutes,
            templateCode: r.templateCode,
          },
        });
        createdRules += 1;
      }
    }

    return { createdTemplates, createdRules };
  }

  async scheduleAppointmentReminder(params: {
    organizationId: string;
    branchId: string;
    appointmentId: string;
    appointmentNumber: string;
    patientId: string;
    customerName: string;
    branchName: string;
    appointmentTime: Date;
    leadMinutes?: number;
  }) {
    const lead = params.leadMinutes ?? 1440;
    const scheduledFor = new Date(
      params.appointmentTime.getTime() - lead * 60 * 1000,
    );

    return this.scheduler.scheduleNotification(params.organizationId, null, {
      branchId: params.branchId,
      eventKey: 'clinic.appointment_reminder',
      sourceModule: 'CLINIC',
      sourceEntityType: 'Appointment',
      sourceEntityId: params.appointmentId,
      recipientType: 'PATIENT',
      recipientId: params.patientId,
      channel: 'SMS',
      category: 'REMINDER',
      scheduledFor: scheduledFor.toISOString(),
      payload: {
        customerName: params.customerName,
        branchName: params.branchName,
        appointmentNumber: params.appointmentNumber,
        appointmentTime: params.appointmentTime.toISOString(),
      },
    });
  }

  async rescheduleAppointmentReminder(params: {
    organizationId: string;
    branchId: string;
    appointmentId: string;
    appointmentNumber: string;
    patientId: string;
    customerName: string;
    branchName: string;
    newAppointmentTime: Date;
    leadMinutes?: number;
  }) {
    await this.scheduler.cancelSchedulesForEntity(
      params.organizationId,
      'Appointment',
      params.appointmentId,
      'Appointment rescheduled',
    );
    return this.scheduleAppointmentReminder({
      ...params,
      appointmentTime: params.newAppointmentTime,
    });
  }

  async cancelAppointmentReminders(
    organizationId: string,
    appointmentId: string,
  ) {
    return this.scheduler.cancelSchedulesForEntity(
      organizationId,
      'Appointment',
      appointmentId,
      'Appointment cancelled',
    );
  }

  async notifyOrderReady(params: {
    organizationId: string;
    branchId: string;
    orderId: string;
    orderNumber: string;
    customerId: string;
    customerName: string;
    branchName: string;
  }) {
    return this.dispatcher.sendNotification(params.organizationId, null, {
      branchId: params.branchId,
      recipientType: 'CUSTOMER',
      recipientId: params.customerId,
      channel: 'WHATSAPP',
      category: 'TRANSACTIONAL',
      eventKey: 'orders.ready_for_collection',
      variables: {
        customerName: params.customerName,
        orderNumber: params.orderNumber,
        branchName: params.branchName,
      },
      sourceModule: 'SPECTACLE_ORDERS',
      sourceEntityType: 'SpectacleOrder',
      sourceEntityId: params.orderId,
      idempotencyKey: `ORDER_READY:${params.orderId}`,
    });
  }

  async notifyPaymentReceived(params: {
    organizationId: string;
    branchId: string;
    paymentId: string;
    paymentNumber: string;
    customerId: string;
    customerName: string;
    branchName: string;
    amount: string | number;
  }) {
    return this.dispatcher.sendNotification(params.organizationId, null, {
      branchId: params.branchId,
      recipientType: 'CUSTOMER',
      recipientId: params.customerId,
      channel: 'EMAIL',
      category: 'TRANSACTIONAL',
      eventKey: 'sales.payment_received',
      variables: {
        customerName: params.customerName,
        paymentNumber: params.paymentNumber,
        branchName: params.branchName,
        amount: String(params.amount),
      },
      sourceModule: 'SALES',
      sourceEntityType: 'SalePayment',
      sourceEntityId: params.paymentId,
      idempotencyKey: `PAYMENT_RECEIPT:${params.paymentId}`,
    });
  }
}
