import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  NotificationCategory,
  NotificationChannel,
  NotificationStatus,
  Prisma,
  ProviderAdapterType,
} from '@prisma/client';
import { AuditService } from '../../core/audit/audit.service';
import { PrismaService } from '../../database/prisma.service';
import { SendNotificationDto } from './dto/notifications.dto';
import { verifyHmacSignature } from './notification-crypto.util';
import { NotificationPreferencesService } from './notification-preferences.service';
import { NotificationProviderService } from './notification-provider.service';
import { NotificationTemplateService } from './notification-template.service';
import { renderSafeTemplate } from './notification-template.renderer';

export function computeNextRetryDelayMs(retryCount: number): number {
  const seconds = Math.min(3600, Math.pow(2, Math.max(0, retryCount)) * 60);
  return seconds * 1000;
}

@Injectable()
export class NotificationDispatcherService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly templateService: NotificationTemplateService,
    private readonly preferencesService: NotificationPreferencesService,
    private readonly providerService: NotificationProviderService,
  ) {}

  private async resolveRecipientDetails(
    organizationId: string,
    dto: SendNotificationDto,
  ): Promise<{
    recipientUserId: string | null;
    recipientContact: string | null;
    recipientName: string | null;
  }> {
    let recipientUserId = dto.recipientUserId ?? null;
    let recipientContact = dto.recipientContact?.trim() ?? null;
    let recipientName = dto.recipientName?.trim() ?? null;

    if (dto.recipientType === 'USER') {
      const uid = recipientUserId ?? dto.recipientId;
      if (uid) {
        const user = await this.prisma.user.findFirst({
          where: {
            id: uid,
            memberships: { some: { organizationId, status: 'ACTIVE' } },
          },
          select: {
            id: true,
            email: true,
            phone: true,
            firstName: true,
            lastName: true,
          },
        });
        if (user) {
          recipientUserId = user.id;
          recipientName =
            recipientName ?? `${user.firstName} ${user.lastName ?? ''}`.trim();
          if (!recipientContact) {
            recipientContact =
              dto.channel === 'EMAIL' ? user.email : (user.phone ?? user.email);
          }
        }
      }
    } else if (dto.recipientType === 'CUSTOMER' && dto.recipientId) {
      const customer = await this.prisma.customer.findFirst({
        where: { id: dto.recipientId, organizationId },
        select: { displayName: true, email: true, primaryPhone: true },
      });
      if (customer) {
        recipientName = recipientName ?? customer.displayName;
        if (!recipientContact) {
          recipientContact =
            dto.channel === 'EMAIL'
              ? customer.email
              : (customer.primaryPhone ?? customer.email);
        }
      }
    } else if (dto.recipientType === 'PATIENT' && dto.recipientId) {
      const patient = await this.prisma.patient.findFirst({
        where: { id: dto.recipientId, organizationId },
        select: {
          firstName: true,
          lastName: true,
          preferredName: true,
          primaryContact: true,
          customer: {
            select: { displayName: true, primaryPhone: true, email: true },
          },
        },
      });
      if (patient) {
        const patientName =
          patient.preferredName ??
          `${patient.firstName} ${patient.lastName ?? ''}`.trim();
        recipientName =
          recipientName ?? patientName ?? patient.customer?.displayName ?? null;
        if (!recipientContact) {
          recipientContact =
            dto.channel === 'EMAIL'
              ? (patient.customer?.email ?? null)
              : (patient.primaryContact ??
                patient.customer?.primaryPhone ??
                null);
        }
      }
    } else if (dto.recipientType === 'SUPPLIER' && dto.recipientId) {
      const supplier = await this.prisma.supplier.findFirst({
        where: { id: dto.recipientId, organizationId },
        select: { supplierName: true, email: true, phone: true },
      });
      if (supplier) {
        recipientName = recipientName ?? supplier.supplierName;
        if (!recipientContact) {
          recipientContact =
            dto.channel === 'EMAIL'
              ? supplier.email
              : (supplier.phone ?? supplier.email);
        }
      }
    }

    return { recipientUserId, recipientContact, recipientName };
  }

  async sendNotification(
    organizationId: string,
    actorUserId: string | null,
    dto: SendNotificationDto,
  ) {
    if (dto.idempotencyKey) {
      const existing = await this.prisma.notification.findUnique({
        where: {
          organizationId_idempotencyKey: {
            organizationId,
            idempotencyKey: dto.idempotencyKey,
          },
        },
      });
      if (existing) {
        return existing;
      }
    }

    const category: NotificationCategory = dto.category ?? 'TRANSACTIONAL';
    const resolved = await this.resolveRecipientDetails(organizationId, dto);

    const eligibility = await this.preferencesService.checkEligibility({
      organizationId,
      recipientType: dto.recipientType,
      recipientId: dto.recipientId ?? null,
      recipientUserId: resolved.recipientUserId,
      recipientContact: resolved.recipientContact,
      channel: dto.channel,
      category,
    });

    // Resolve template or direct subject/body
    let templateId: string | null = null;
    let templateVersion: number | null = null;
    let renderedSubject = dto.subject ?? null;
    let renderedBody = dto.body ?? '';
    let dltTemplateId: string | null = null;
    let whatsappTemplateName: string | null = null;

    if (!renderedBody) {
      const tpl = await this.templateService.resolveTemplateForEvent(
        organizationId,
        {
          templateId: dto.templateId,
          templateCode: dto.templateCode,
          eventKey: dto.eventKey,
          channel: dto.channel,
        },
      );
      if (!tpl) {
        throw new BadRequestException(
          `No approved template or body provided for event ${dto.eventKey} on channel ${dto.channel}.`,
        );
      }
      templateId = tpl.id;
      templateVersion = tpl.version;
      dltTemplateId = tpl.dltTemplateId;
      whatsappTemplateName = tpl.whatsappTemplateName;
      const vars = dto.variables ?? {};
      if (tpl.subjectTemplate) {
        renderedSubject = renderSafeTemplate(tpl.subjectTemplate, vars, {
          escapeValuesHtml: false,
          requireAllVariables: true,
        }).rendered;
      }
      renderedBody = renderSafeTemplate(tpl.bodyTemplate, vars, {
        escapeValuesHtml: dto.channel === 'EMAIL',
        requireAllVariables: true,
      }).rendered;
    }

    const initialStatus: NotificationStatus = eligibility.allowed
      ? 'QUEUED'
      : 'SUPPRESSED';

    const notification = await this.prisma.notification.create({
      data: {
        organizationId,
        branchId: dto.branchId ?? null,
        recipientType: dto.recipientType,
        recipientId: dto.recipientId ?? null,
        recipientUserId: resolved.recipientUserId,
        recipientContactSnapshot: resolved.recipientContact,
        recipientNameSnapshot: resolved.recipientName,
        channel: dto.channel,
        category,
        eventKey: dto.eventKey,
        templateId,
        templateVersion,
        renderedSubject,
        renderedBody,
        deepLink: dto.deepLink ?? null,
        sourceModule: dto.sourceModule ?? null,
        sourceEntityType: dto.sourceEntityType ?? null,
        sourceEntityId: dto.sourceEntityId ?? null,
        status: initialStatus,
        failureReason: eligibility.allowed
          ? null
          : (eligibility.reason ?? 'Suppressed'),
        idempotencyKey: dto.idempotencyKey ?? null,
        metadata: {
          ...(dltTemplateId ? { dltTemplateId } : {}),
          ...(whatsappTemplateName ? { whatsappTemplateName } : {}),
        },
        createdById: actorUserId,
      },
    });

    if (!eligibility.allowed || dto.dispatchImmediately === false) {
      return notification;
    }

    return this.processNotification(notification.id);
  }

  async processNotification(notificationId: string) {
    const notification = await this.prisma.notification.findUnique({
      where: { id: notificationId },
    });
    if (!notification) {
      throw new NotFoundException('Notification not found.');
    }
    if (
      notification.status !== 'QUEUED' &&
      notification.status !== 'RETRY_PENDING'
    ) {
      return notification;
    }

    await this.prisma.notification.update({
      where: { id: notification.id },
      data: { status: 'PROCESSING' },
    });

    const meta = (notification.metadata ?? {}) as Record<string, unknown>;
    const dispatchResult = await this.providerService.dispatch({
      organizationId: notification.organizationId,
      channel: notification.channel,
      recipientContact: notification.recipientContactSnapshot,
      subject: notification.renderedSubject,
      body: notification.renderedBody,
      dltTemplateId:
        typeof meta.dltTemplateId === 'string' ? meta.dltTemplateId : null,
      whatsappTemplateName:
        typeof meta.whatsappTemplateName === 'string'
          ? meta.whatsappTemplateName
          : null,
    });

    const attemptNumber = notification.retryCount + 1;
    await this.prisma.notificationAttempt.create({
      data: {
        organizationId: notification.organizationId,
        notificationId: notification.id,
        attemptNumber,
        providerAdapter: dispatchResult.adapterType,
        status: dispatchResult.success ? 'SUCCESS' : 'FAILED',
        providerMessageId: dispatchResult.providerMessageId ?? null,
        errorCode: dispatchResult.errorCode ?? null,
        errorMessage: dispatchResult.errorMessage ?? null,
        isPermanentError: dispatchResult.isPermanentError ?? false,
        responseSnapshot:
          (dispatchResult.responseSnapshot as Prisma.InputJsonValue) ??
          Prisma.JsonNull,
      },
    });

    if (dispatchResult.success) {
      const nextStatus: NotificationStatus =
        notification.channel === 'IN_APP' ? 'DELIVERED' : 'SENT';
      return this.prisma.notification.update({
        where: { id: notification.id },
        data: {
          status: nextStatus,
          sentAt: new Date(),
          ...(notification.channel === 'IN_APP'
            ? { deliveredAt: new Date() }
            : {}),
          providerMessageId: dispatchResult.providerMessageId ?? null,
          isMockDelivery: dispatchResult.isMockDelivery,
          failureReason: null,
          nextRetryAt: null,
        },
      });
    }

    const nextRetryCount = notification.retryCount + 1;
    const isPermanent =
      Boolean(dispatchResult.isPermanentError) ||
      nextRetryCount >= notification.maxRetries;

    return this.prisma.notification.update({
      where: { id: notification.id },
      data: {
        status: isPermanent ? 'FAILED' : 'RETRY_PENDING',
        retryCount: nextRetryCount,
        isPermanentFailure: Boolean(dispatchResult.isPermanentError),
        failureReason:
          dispatchResult.errorMessage ??
          dispatchResult.errorCode ??
          'Delivery failed',
        nextRetryAt: isPermanent
          ? null
          : new Date(Date.now() + computeNextRetryDelayMs(nextRetryCount)),
      },
    });
  }

  async retryNotification(
    organizationId: string,
    actorUserId: string,
    notificationId: string,
  ) {
    const notification = await this.prisma.notification.findFirst({
      where: { id: notificationId, organizationId },
    });
    if (!notification) {
      throw new NotFoundException('Notification not found.');
    }
    if (
      notification.status !== 'FAILED' &&
      notification.status !== 'RETRY_PENDING'
    ) {
      throw new BadRequestException(
        `Cannot retry notification in status ${notification.status}.`,
      );
    }

    await this.prisma.notification.update({
      where: { id: notification.id },
      data: {
        status: 'RETRY_PENDING',
        isPermanentFailure: false,
        maxRetries: Math.max(
          notification.maxRetries,
          notification.retryCount + 1,
        ),
      },
    });

    const processed = await this.processNotification(notification.id);

    await this.auditService.log({
      organizationId,
      actorUserId,
      action: 'notifications.delivery.manual_retry',
      entityType: 'Notification',
      entityId: notification.id,
      metadata: { resultStatus: processed.status },
    });

    return processed;
  }

  async getInbox(organizationId: string, userId: string, unreadOnly = false) {
    const items = await this.prisma.notification.findMany({
      where: {
        organizationId,
        recipientUserId: userId,
        channel: 'IN_APP',
        ...(unreadOnly ? { readAt: null } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });

    const unreadCount = await this.prisma.notification.count({
      where: {
        organizationId,
        recipientUserId: userId,
        channel: 'IN_APP',
        readAt: null,
        status: { in: ['QUEUED', 'SENT', 'DELIVERED'] },
      },
    });

    return { unreadCount, items };
  }

  async markAsRead(
    organizationId: string,
    userId: string,
    notificationId: string,
  ) {
    const notification = await this.prisma.notification.findFirst({
      where: { id: notificationId, organizationId },
    });
    if (!notification) {
      throw new NotFoundException('Notification not found.');
    }
    if (notification.recipientUserId !== userId) {
      throw new ForbiddenException(
        'Cannot mark another user’s notification as read.',
      );
    }
    return this.prisma.notification.update({
      where: { id: notification.id },
      data: {
        readAt: notification.readAt ?? new Date(),
        status: 'READ',
      },
    });
  }

  async markAllAsRead(organizationId: string, userId: string) {
    const result = await this.prisma.notification.updateMany({
      where: {
        organizationId,
        recipientUserId: userId,
        channel: 'IN_APP',
        readAt: null,
      },
      data: {
        readAt: new Date(),
        status: 'READ',
      },
    });
    return { updatedCount: result.count };
  }

  async listHistory(
    organizationId: string,
    filters?: {
      channel?: NotificationChannel;
      status?: NotificationStatus;
      branchId?: string;
      search?: string;
    },
  ) {
    return this.prisma.notification.findMany({
      where: {
        organizationId,
        ...(filters?.channel ? { channel: filters.channel } : {}),
        ...(filters?.status ? { status: filters.status } : {}),
        ...(filters?.branchId ? { branchId: filters.branchId } : {}),
        ...(filters?.search
          ? {
              OR: [
                {
                  recipientContactSnapshot: {
                    contains: filters.search,
                    mode: 'insensitive',
                  },
                },
                {
                  recipientNameSnapshot: {
                    contains: filters.search,
                    mode: 'insensitive',
                  },
                },
                { eventKey: { contains: filters.search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      include: {
        attempts: { orderBy: { attemptNumber: 'desc' }, take: 3 },
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
  }

  async getDeliveryLogs(organizationId: string) {
    return this.prisma.notificationAttempt.findMany({
      where: { organizationId },
      include: {
        notification: {
          select: {
            id: true,
            channel: true,
            eventKey: true,
            recipientContactSnapshot: true,
            status: true,
          },
        },
      },
      orderBy: { attemptedAt: 'desc' },
      take: 200,
    });
  }

  async getStats(organizationId: string, branchId?: string) {
    const baseWhere: Prisma.NotificationWhereInput = {
      organizationId,
      ...(branchId ? { branchId } : {}),
    };

    const [byStatus, byChannel, pendingSchedules, recent] = await Promise.all([
      this.prisma.notification.groupBy({
        by: ['status'],
        where: baseWhere,
        _count: { _all: true },
      }),
      this.prisma.notification.groupBy({
        by: ['channel'],
        where: baseWhere,
        _count: { _all: true },
      }),
      this.prisma.notificationSchedule.count({
        where: { organizationId, status: 'SCHEDULED' },
      }),
      this.prisma.notification.findMany({
        where: baseWhere,
        orderBy: { createdAt: 'desc' },
        take: 10,
      }),
    ]);

    const statusCounts: Record<string, number> = {};
    for (const s of byStatus) statusCounts[s.status] = s._count._all;

    const channelCounts: Record<string, number> = {};
    for (const c of byChannel) channelCounts[c.channel] = c._count._all;

    return {
      statusCounts,
      channelCounts,
      pendingSchedules,
      recent,
    };
  }

  async processWebhook(
    adapterType: ProviderAdapterType,
    signatureHeader: string | undefined,
    rawBody: string,
    payload: {
      eventId: string;
      eventType: string;
      providerMessageId: string;
      status: 'DELIVERED' | 'READ' | 'FAILED';
      failureReason?: string;
    },
  ) {
    const notification = await this.prisma.notification.findFirst({
      where: { providerMessageId: payload.providerMessageId },
    });
    if (!notification) {
      throw new NotFoundException(
        'Notification matching providerMessageId not found.',
      );
    }

    const providerCfg = await this.prisma.notificationProviderConfig.findFirst({
      where: {
        organizationId: notification.organizationId,
        adapterType,
      },
    });
    if (providerCfg?.webhookSecretHash) {
      // Verify HMAC signature if webhookSecret was stored, or reject invalid signature
      const valid = verifyHmacSignature(
        rawBody,
        signatureHeader,
        providerCfg.webhookSecretHash,
      );
      if (!valid) {
        throw new ForbiddenException('Invalid webhook signature.');
      }
    } else if (!signatureHeader) {
      throw new ForbiddenException('Missing webhook signature header.');
    }

    const existingEvent = await this.prisma.notificationWebhookEvent.findUnique(
      {
        where: {
          providerAdapter_providerEventId: {
            providerAdapter: adapterType,
            providerEventId: payload.eventId,
          },
        },
      },
    );
    if (existingEvent) {
      throw new ConflictException('Duplicate webhook event ignored.');
    }

    await this.prisma.notificationWebhookEvent.create({
      data: {
        organizationId: notification.organizationId,
        providerAdapter: adapterType,
        providerEventId: payload.eventId,
        eventType: payload.eventType,
        providerMessageId: payload.providerMessageId,
        payload: payload,
        signatureVerified: true,
        processedAt: new Date(),
      },
    });

    const updated = await this.prisma.notification.update({
      where: { id: notification.id },
      data: {
        status: payload.status,
        ...(payload.status === 'DELIVERED' ? { deliveredAt: new Date() } : {}),
        ...(payload.status === 'READ' ? { readAt: new Date() } : {}),
        ...(payload.status === 'FAILED'
          ? {
              failureReason:
                payload.failureReason ?? 'Provider webhook failure',
              isPermanentFailure: true,
            }
          : {}),
      },
    });

    return updated;
  }
}
