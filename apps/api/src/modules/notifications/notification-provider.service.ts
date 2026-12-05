import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NotificationChannel, ProviderAdapterType } from '@prisma/client';
import * as crypto from 'node:crypto';
import { AuditService } from '../../core/audit/audit.service';
import { PrismaService } from '../../database/prisma.service';
import { UpsertProviderConfigDto } from './dto/notifications.dto';
import {
  decryptProviderCredentials,
  encryptProviderCredentials,
  hashWebhookSecret,
} from './notification-crypto.util';

export interface ProviderDispatchInput {
  organizationId: string;
  channel: NotificationChannel;
  recipientContact: string | null;
  subject: string | null;
  body: string;
  dltTemplateId?: string | null;
  whatsappTemplateName?: string | null;
}

export interface ProviderDispatchResult {
  success: boolean;
  adapterType: ProviderAdapterType;
  isMockDelivery: boolean;
  providerMessageId?: string;
  isPermanentError?: boolean;
  errorCode?: string;
  errorMessage?: string;
  responseSnapshot?: Record<string, unknown>;
}

@Injectable()
export class NotificationProviderService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly configService: ConfigService,
  ) {}

  private getEncryptionSecret(): string {
    return (
      this.configService.get<string>('JWT_ACCESS_SECRET') ??
      'optica-dev-notification-key'
    );
  }

  private sanitizeConfig<
    T extends {
      encryptedCredentials?: string | null;
      webhookSecretHash?: string | null;
    },
  >(cfg: T) {
    const { encryptedCredentials, webhookSecretHash, ...safe } = cfg;
    return {
      ...safe,
      hasCredentials: Boolean(encryptedCredentials),
      hasWebhookSecret: Boolean(webhookSecretHash),
    };
  }

  async listProviders(organizationId: string) {
    const configs = await this.prisma.notificationProviderConfig.findMany({
      where: { organizationId },
      orderBy: [{ channel: 'asc' }, { isDefault: 'desc' }],
    });
    return configs.map((c) => this.sanitizeConfig(c));
  }

  async upsertProvider(
    organizationId: string,
    actorUserId: string,
    dto: UpsertProviderConfigDto,
  ) {
    if (dto.isDefault) {
      await this.prisma.notificationProviderConfig.updateMany({
        where: { organizationId, channel: dto.channel, isDefault: true },
        data: { isDefault: false },
      });
    }

    const encryptedCredentials = dto.credentials
      ? encryptProviderCredentials(dto.credentials, this.getEncryptionSecret())
      : undefined;
    const webhookSecretHash = dto.webhookSecret
      ? hashWebhookSecret(dto.webhookSecret)
      : undefined;

    const saved = await this.prisma.notificationProviderConfig.upsert({
      where: {
        organizationId_channel_adapterType: {
          organizationId,
          channel: dto.channel,
          adapterType: dto.adapterType,
        },
      },
      create: {
        organizationId,
        channel: dto.channel,
        adapterType: dto.adapterType,
        displayName: dto.displayName.trim(),
        isEnabled: dto.isEnabled ?? true,
        isDefault: dto.isDefault ?? false,
        senderName: dto.senderName?.trim() ?? null,
        senderAddress: dto.senderAddress?.trim() ?? null,
        senderId: dto.senderId?.trim() ?? null,
        replyToAddress: dto.replyToAddress?.trim() ?? null,
        encryptedCredentials: encryptedCredentials ?? null,
        webhookSecretHash: webhookSecretHash ?? null,
      },
      update: {
        displayName: dto.displayName.trim(),
        ...(dto.isEnabled !== undefined ? { isEnabled: dto.isEnabled } : {}),
        ...(dto.isDefault !== undefined ? { isDefault: dto.isDefault } : {}),
        ...(dto.senderName !== undefined ? { senderName: dto.senderName } : {}),
        ...(dto.senderAddress !== undefined
          ? { senderAddress: dto.senderAddress }
          : {}),
        ...(dto.senderId !== undefined ? { senderId: dto.senderId } : {}),
        ...(dto.replyToAddress !== undefined
          ? { replyToAddress: dto.replyToAddress }
          : {}),
        ...(encryptedCredentials !== undefined ? { encryptedCredentials } : {}),
        ...(webhookSecretHash !== undefined ? { webhookSecretHash } : {}),
      },
    });

    await this.auditService.log({
      organizationId,
      actorUserId,
      action: 'notifications.provider.configured',
      entityType: 'NotificationProviderConfig',
      entityId: saved.id,
      metadata: {
        channel: saved.channel,
        adapterType: saved.adapterType,
        isEnabled: saved.isEnabled,
      },
    });

    return this.sanitizeConfig(saved);
  }

  async testProvider(
    organizationId: string,
    actorUserId: string,
    providerId: string,
  ) {
    const cfg = await this.prisma.notificationProviderConfig.findFirst({
      where: { id: providerId, organizationId },
    });
    if (!cfg) {
      throw new NotFoundException('Provider configuration not found.');
    }

    const isMock =
      cfg.adapterType.startsWith('MOCK_') || cfg.adapterType === 'IN_APP';
    let status = 'OK_MOCK';
    if (!isMock) {
      if (!cfg.encryptedCredentials) {
        status = 'MISSING_CREDENTIALS';
      } else {
        const creds = decryptProviderCredentials(
          cfg.encryptedCredentials,
          this.getEncryptionSecret(),
        );
        status =
          Object.keys(creds).length > 0 ? 'CONFIGURED' : 'MISSING_CREDENTIALS';
      }
    }

    const updated = await this.prisma.notificationProviderConfig.update({
      where: { id: cfg.id },
      data: {
        lastTestedAt: new Date(),
        lastTestStatus: status,
      },
    });

    await this.auditService.log({
      organizationId,
      actorUserId,
      action: 'notifications.provider.tested',
      entityType: 'NotificationProviderConfig',
      entityId: cfg.id,
      metadata: { adapterType: cfg.adapterType, status },
    });

    return {
      ...this.sanitizeConfig(updated),
      connectivityStatus: status,
    };
  }

  private defaultMockAdapter(
    channel: NotificationChannel,
  ): ProviderAdapterType {
    if (channel === 'EMAIL') return 'MOCK_EMAIL';
    if (channel === 'SMS') return 'MOCK_SMS';
    if (channel === 'WHATSAPP') return 'MOCK_WHATSAPP';
    return 'IN_APP';
  }

  async dispatch(
    input: ProviderDispatchInput,
  ): Promise<ProviderDispatchResult> {
    if (input.channel === 'IN_APP') {
      return {
        success: true,
        adapterType: 'IN_APP',
        isMockDelivery: false,
        providerMessageId: `inapp_${crypto.randomUUID()}`,
        responseSnapshot: { channel: 'IN_APP', delivered: true },
      };
    }

    if (!input.recipientContact || input.recipientContact.trim().length < 3) {
      return {
        success: false,
        adapterType: this.defaultMockAdapter(input.channel),
        isMockDelivery: true,
        isPermanentError: true,
        errorCode: 'INVALID_RECIPIENT',
        errorMessage: `Missing or invalid recipient contact for channel ${input.channel}.`,
      };
    }

    if (input.channel === 'EMAIL' && !input.recipientContact.includes('@')) {
      return {
        success: false,
        adapterType: 'MOCK_EMAIL',
        isMockDelivery: true,
        isPermanentError: true,
        errorCode: 'INVALID_EMAIL',
        errorMessage: `Invalid email address: ${input.recipientContact}`,
      };
    }

    const activeCfg = await this.prisma.notificationProviderConfig.findFirst({
      where: {
        organizationId: input.organizationId,
        channel: input.channel,
        isEnabled: true,
      },
      orderBy: [{ isDefault: 'desc' }, { updatedAt: 'desc' }],
    });

    const adapterType =
      activeCfg?.adapterType ?? this.defaultMockAdapter(input.channel);

    // Simulated temporary or permanent failures for explicit test contacts
    if (input.recipientContact.includes('simulate-temp-fail')) {
      return {
        success: false,
        adapterType,
        isMockDelivery: true,
        isPermanentError: false,
        errorCode: 'PROVIDER_TIMEOUT',
        errorMessage: 'Simulated temporary provider timeout.',
      };
    }
    if (input.recipientContact.includes('simulate-perm-fail')) {
      return {
        success: false,
        adapterType,
        isMockDelivery: true,
        isPermanentError: true,
        errorCode: 'REJECTED_RECIPIENT',
        errorMessage: 'Simulated permanent recipient rejection.',
      };
    }

    const isMock =
      adapterType === 'MOCK_EMAIL' ||
      adapterType === 'MOCK_SMS' ||
      adapterType === 'MOCK_WHATSAPP';

    if (isMock || !activeCfg?.encryptedCredentials) {
      return {
        success: true,
        adapterType: isMock
          ? adapterType
          : this.defaultMockAdapter(input.channel),
        isMockDelivery: true,
        providerMessageId: `mock_${input.channel.toLowerCase()}_${crypto.randomUUID()}`,
        responseSnapshot: {
          mode: 'DEVELOPMENT_MOCK',
          recipient: input.recipientContact,
          note: 'Real-world delivery requires configured live provider credentials.',
        },
      };
    }

    // Live HTTP adapter dispatch when credentials are configured
    try {
      const creds = decryptProviderCredentials(
        activeCfg.encryptedCredentials,
        this.getEncryptionSecret(),
      );

      if (adapterType === 'RESEND' && creds.apiKey) {
        const res = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${creds.apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: activeCfg.senderAddress ?? 'noreply@optica.local',
            to: [input.recipientContact],
            subject: input.subject ?? 'Notification from OPTICA',
            html: input.body,
          }),
        });
        if (!res.ok) {
          const text = await res.text();
          return {
            success: false,
            adapterType,
            isMockDelivery: false,
            isPermanentError:
              res.status >= 400 && res.status < 500 && res.status !== 429,
            errorCode: `HTTP_${res.status}`,
            errorMessage: text.slice(0, 400),
          };
        }
        const json = (await res.json()) as { id?: string };
        return {
          success: true,
          adapterType,
          isMockDelivery: false,
          providerMessageId: json.id ?? `resend_${crypto.randomUUID()}`,
          responseSnapshot: json,
        };
      }

      throw new BadRequestException(
        `Adapter ${adapterType} requires valid API credentials.`,
      );
    } catch (err) {
      return {
        success: false,
        adapterType,
        isMockDelivery: false,
        isPermanentError: false,
        errorCode: 'PROVIDER_DISPATCH_ERROR',
        errorMessage:
          err instanceof Error ? err.message.slice(0, 400) : 'Dispatch error',
      };
    }
  }
}
