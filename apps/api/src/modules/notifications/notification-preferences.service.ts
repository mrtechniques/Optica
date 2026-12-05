import { Injectable } from '@nestjs/common';
import {
  NotificationCategory,
  NotificationChannel,
  NotificationRecipientType,
} from '@prisma/client';
import { AuditService } from '../../core/audit/audit.service';
import { PrismaService } from '../../database/prisma.service';
import {
  CreateSuppressionDto,
  UpdatePreferenceDto,
  UpsertAutomationRuleDto,
} from './dto/notifications.dto';

@Injectable()
export class NotificationPreferencesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async listUserPreferences(organizationId: string, userId: string) {
    return this.prisma.notificationPreference.findMany({
      where: { organizationId, userId },
      orderBy: [{ channel: 'asc' }, { category: 'asc' }],
    });
  }

  async upsertUserPreference(
    organizationId: string,
    userId: string,
    dto: UpdatePreferenceDto,
  ) {
    const pref = await this.prisma.notificationPreference.upsert({
      where: {
        organizationId_userId_channel_category: {
          organizationId,
          userId,
          channel: dto.channel,
          category: dto.category,
        },
      },
      create: {
        organizationId,
        userId,
        channel: dto.channel,
        category: dto.category,
        isEnabled: dto.isEnabled,
        quietHoursStart: dto.quietHoursStart ?? null,
        quietHoursEnd: dto.quietHoursEnd ?? null,
      },
      update: {
        isEnabled: dto.isEnabled,
        ...(dto.quietHoursStart !== undefined
          ? { quietHoursStart: dto.quietHoursStart }
          : {}),
        ...(dto.quietHoursEnd !== undefined
          ? { quietHoursEnd: dto.quietHoursEnd }
          : {}),
      },
    });

    await this.auditService.log({
      organizationId,
      actorUserId: userId,
      action: 'notifications.preference.updated',
      entityType: 'NotificationPreference',
      entityId: pref.id,
      metadata: {
        channel: pref.channel,
        category: pref.category,
        isEnabled: pref.isEnabled,
      },
    });

    return pref;
  }

  async listSuppressions(organizationId: string) {
    return this.prisma.notificationSuppression.findMany({
      where: { organizationId, isActive: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  async addSuppression(
    organizationId: string,
    actorUserId: string,
    dto: CreateSuppressionDto,
  ) {
    const normalized = dto.contactValue.trim().toLowerCase();
    const record = await this.prisma.notificationSuppression.upsert({
      where: {
        organizationId_channel_contactValue: {
          organizationId,
          channel: dto.channel,
          contactValue: normalized,
        },
      },
      create: {
        organizationId,
        channel: dto.channel,
        contactValue: normalized,
        reason: dto.reason.trim(),
        source: 'MANUAL',
        isActive: true,
      },
      update: {
        reason: dto.reason.trim(),
        isActive: true,
      },
    });

    await this.auditService.log({
      organizationId,
      actorUserId,
      action: 'notifications.suppression.added',
      entityType: 'NotificationSuppression',
      entityId: record.id,
      metadata: { channel: record.channel, contactValue: normalized },
    });

    return record;
  }

  async checkEligibility(params: {
    organizationId: string;
    recipientType: NotificationRecipientType;
    recipientId?: string | null;
    recipientUserId?: string | null;
    recipientContact?: string | null;
    channel: NotificationChannel;
    category: NotificationCategory;
  }): Promise<{ allowed: boolean; reason?: string }> {
    // 1. Check suppression list for contact-based channels
    if (params.recipientContact && params.channel !== 'IN_APP') {
      const normalized = params.recipientContact.trim().toLowerCase();
      const suppressed = await this.prisma.notificationSuppression.findFirst({
        where: {
          organizationId: params.organizationId,
          channel: params.channel,
          contactValue: normalized,
          isActive: true,
        },
      });
      if (suppressed) {
        return {
          allowed: false,
          reason: `Recipient ${normalized} is suppressed (${suppressed.reason}).`,
        };
      }
    }

    // 2. Check Customer communication consent (Marketing vs Transactional)
    if (
      (params.recipientType === 'CUSTOMER' ||
        params.recipientType === 'PATIENT') &&
      params.recipientId
    ) {
      let customerId = params.recipientId;
      if (params.recipientType === 'PATIENT') {
        const patient = await this.prisma.patient.findFirst({
          where: {
            id: params.recipientId,
            organizationId: params.organizationId,
          },
          select: { customerId: true },
        });
        if (patient?.customerId) customerId = patient.customerId;
      }

      const consent = await this.prisma.customerConsent.findFirst({
        where: { customerId, organizationId: params.organizationId },
        orderBy: { updatedAt: 'desc' },
      });

      if (consent) {
        if (
          consent.marketingConsentStatus === 'OPTED_OUT' &&
          params.category === 'MARKETING'
        ) {
          return {
            allowed: false,
            reason: 'Customer has opted out of marketing communications.',
          };
        }
        if (
          params.category === 'MARKETING' &&
          consent.marketingConsentStatus !== 'OPTED_IN'
        ) {
          return {
            allowed: false,
            reason:
              'Marketing communication requires explicit customer OPTED_IN consent.',
          };
        }
      } else if (params.category === 'MARKETING') {
        return {
          allowed: false,
          reason:
            'Marketing communication requires explicit customer OPTED_IN consent.',
        };
      }
    }

    // 3. Check user-level preferences for IN_APP / staff notifications
    if (params.recipientUserId && params.category !== 'SYSTEM') {
      const pref = await this.prisma.notificationPreference.findUnique({
        where: {
          organizationId_userId_channel_category: {
            organizationId: params.organizationId,
            userId: params.recipientUserId,
            channel: params.channel,
            category: params.category,
          },
        },
      });
      if (pref && !pref.isEnabled) {
        return {
          allowed: false,
          reason: `User disabled ${params.channel} notifications for ${params.category}.`,
        };
      }
    }

    return { allowed: true };
  }

  async listAutomationRules(organizationId: string) {
    return this.prisma.notificationAutomationRule.findMany({
      where: { organizationId },
      orderBy: { eventKey: 'asc' },
    });
  }

  async upsertAutomationRule(
    organizationId: string,
    actorUserId: string,
    dto: UpsertAutomationRuleDto,
  ) {
    const rule = await this.prisma.notificationAutomationRule.upsert({
      where: {
        organizationId_eventKey: {
          organizationId,
          eventKey: dto.eventKey.trim(),
        },
      },
      create: {
        organizationId,
        eventKey: dto.eventKey.trim(),
        name: dto.name.trim(),
        category: dto.category,
        channels: dto.channels,
        isEnabled: dto.isEnabled ?? true,
        leadTimeMinutes: dto.leadTimeMinutes ?? 0,
        templateCode: dto.templateCode?.trim() ?? null,
      },
      update: {
        name: dto.name.trim(),
        category: dto.category,
        channels: dto.channels,
        ...(dto.isEnabled !== undefined ? { isEnabled: dto.isEnabled } : {}),
        ...(dto.leadTimeMinutes !== undefined
          ? { leadTimeMinutes: dto.leadTimeMinutes }
          : {}),
        ...(dto.templateCode !== undefined
          ? { templateCode: dto.templateCode }
          : {}),
      },
    });

    await this.auditService.log({
      organizationId,
      actorUserId,
      action: 'notifications.automation_rule.updated',
      entityType: 'NotificationAutomationRule',
      entityId: rule.id,
      metadata: { eventKey: rule.eventKey, isEnabled: rule.isEnabled },
    });

    return rule;
  }
}
