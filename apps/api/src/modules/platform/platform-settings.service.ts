import { Injectable, OnModuleInit } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { UpdatePlatformSettingsDto } from './dto/platform.dto';
import { PlatformAuditService } from './platform-audit.service';
import { PlatformRequestUser } from './decorators/platform-security.decorators';

const GLOBAL_SETTINGS_KEY = 'GLOBAL';

@Injectable()
export class PlatformSettingsService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: PlatformAuditService,
  ) {}

  async onModuleInit() {
    await this.getSettings();
  }

  async getSettings() {
    return this.prisma.platformSettings.upsert({
      where: { settingKey: GLOBAL_SETTINGS_KEY },
      update: {},
      create: {
        settingKey: GLOBAL_SETTINGS_KEY,
        platformName: 'OPTICA SaaS',
        supportEmail: 'support@optica.in',
        defaultTimezone: 'Asia/Kolkata',
        defaultCurrency: 'INR',
        defaultTrialDays: 14,
        maintenanceMode: false,
        allowSelfOnboarding: true,
        supportSessionMaxMin: 60,
        featureFlags: {
          enableSupportAccessWorkflow: true,
          enableTenantProvisioning: true,
          enableBulkModuleGovernance: true,
        },
      },
    });
  }

  async updateSettings(
    dto: UpdatePlatformSettingsDto,
    actor: PlatformRequestUser,
    meta?: { ipAddress?: string; userAgent?: string },
  ) {
    await this.getSettings();

    const updated = await this.prisma.platformSettings.update({
      where: { settingKey: GLOBAL_SETTINGS_KEY },
      data: {
        ...(dto.platformName !== undefined
          ? { platformName: dto.platformName.trim() }
          : {}),
        ...(dto.supportEmail !== undefined
          ? { supportEmail: dto.supportEmail.trim().toLowerCase() }
          : {}),
        ...(dto.supportPhone !== undefined
          ? { supportPhone: dto.supportPhone.trim() || null }
          : {}),
        ...(dto.defaultTimezone !== undefined
          ? { defaultTimezone: dto.defaultTimezone.trim() }
          : {}),
        ...(dto.defaultCurrency !== undefined
          ? { defaultCurrency: dto.defaultCurrency.trim().toUpperCase() }
          : {}),
        ...(dto.defaultTrialDays !== undefined
          ? { defaultTrialDays: dto.defaultTrialDays }
          : {}),
        ...(dto.maintenanceMode !== undefined
          ? { maintenanceMode: dto.maintenanceMode }
          : {}),
        ...(dto.maintenanceMessage !== undefined
          ? { maintenanceMessage: dto.maintenanceMessage.trim() || null }
          : {}),
        ...(dto.allowSelfOnboarding !== undefined
          ? { allowSelfOnboarding: dto.allowSelfOnboarding }
          : {}),
        ...(dto.supportSessionMaxMin !== undefined
          ? { supportSessionMaxMin: dto.supportSessionMaxMin }
          : {}),
        ...(dto.featureFlags !== undefined
          ? { featureFlags: dto.featureFlags as Prisma.InputJsonValue }
          : {}),
        updatedById: actor.id,
      },
    });

    await this.auditService.record({
      actorAdminId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'PLATFORM_SETTINGS_UPDATED',
      resourceType: 'PlatformSettings',
      resourceId: updated.id,
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
      metadata: dto as unknown as Record<string, unknown>,
    });

    return updated;
  }
}
