import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { NotificationChannel } from '@prisma/client';
import { AuditService } from '../../core/audit/audit.service';
import { PrismaService } from '../../database/prisma.service';
import {
  CreateTemplateDto,
  PreviewTemplateDto,
  UpdateTemplateDto,
} from './dto/notifications.dto';
import {
  DEFAULT_NOTIFICATION_TEMPLATES,
  extractTemplateVariables,
  renderSafeTemplate,
} from './notification-template.renderer';

@Injectable()
export class NotificationTemplateService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async setupDefaults(organizationId: string, actorUserId: string) {
    let createdTemplates = 0;
    for (const seed of DEFAULT_NOTIFICATION_TEMPLATES) {
      const existing = await this.prisma.notificationTemplate.findFirst({
        where: {
          organizationId,
          code: seed.code,
          channel: seed.channel,
          language: 'en',
        },
      });
      if (!existing) {
        const vars = Array.from(
          new Set([
            ...(seed.subjectTemplate
              ? extractTemplateVariables(seed.subjectTemplate)
              : []),
            ...extractTemplateVariables(seed.bodyTemplate),
          ]),
        );
        const created = await this.prisma.notificationTemplate.create({
          data: {
            organizationId,
            code: seed.code,
            name: seed.name,
            channel: seed.channel,
            category: seed.category,
            eventKey: seed.eventKey,
            language: 'en',
            subjectTemplate: seed.subjectTemplate,
            bodyTemplate: seed.bodyTemplate,
            variablesSchema: vars,
            approvalStatus: 'APPROVED',
            isActive: true,
            isSystem: true,
            version: 1,
            createdById: actorUserId,
            approvedById: actorUserId,
            approvedAt: new Date(),
          },
        });
        await this.prisma.notificationTemplateVersion.create({
          data: {
            templateId: created.id,
            version: 1,
            subjectTemplate: created.subjectTemplate,
            bodyTemplate: created.bodyTemplate,
            variablesSchema: vars,
          },
        });
        createdTemplates += 1;
      }
    }

    return { createdTemplates };
  }

  async listTemplates(
    organizationId: string,
    filters?: { channel?: NotificationChannel; eventKey?: string },
  ) {
    return this.prisma.notificationTemplate.findMany({
      where: {
        organizationId,
        ...(filters?.channel ? { channel: filters.channel } : {}),
        ...(filters?.eventKey ? { eventKey: filters.eventKey } : {}),
      },
      orderBy: [{ eventKey: 'asc' }, { channel: 'asc' }],
    });
  }

  async getTemplate(organizationId: string, templateId: string) {
    const tpl = await this.prisma.notificationTemplate.findFirst({
      where: { id: templateId, organizationId },
      include: {
        versions: { orderBy: { version: 'desc' } },
      },
    });
    if (!tpl) {
      throw new NotFoundException('Notification template not found.');
    }
    return tpl;
  }

  async createTemplate(
    organizationId: string,
    actorUserId: string,
    dto: CreateTemplateDto,
  ) {
    const language = dto.language?.trim() || 'en';
    const existing = await this.prisma.notificationTemplate.findFirst({
      where: {
        organizationId,
        code: dto.code.trim(),
        channel: dto.channel,
        language,
      },
    });
    if (existing) {
      throw new ConflictException(
        `Template ${dto.code} (${dto.channel}/${language}) already exists.`,
      );
    }

    const vars = Array.from(
      new Set([
        ...(dto.subjectTemplate
          ? extractTemplateVariables(dto.subjectTemplate)
          : []),
        ...extractTemplateVariables(dto.bodyTemplate),
      ]),
    );

    const created = await this.prisma.$transaction(async (tx) => {
      const tpl = await tx.notificationTemplate.create({
        data: {
          organizationId,
          branchId: dto.branchId ?? null,
          code: dto.code.trim(),
          name: dto.name.trim(),
          channel: dto.channel,
          category: dto.category ?? 'TRANSACTIONAL',
          eventKey: dto.eventKey.trim(),
          language,
          subjectTemplate: dto.subjectTemplate ?? null,
          bodyTemplate: dto.bodyTemplate,
          variablesSchema: vars,
          dltTemplateId: dto.dltTemplateId?.trim() ?? null,
          whatsappTemplateName: dto.whatsappTemplateName?.trim() ?? null,
          approvalStatus: 'DRAFT',
          isActive: true,
          isSystem: false,
          version: 1,
          createdById: actorUserId,
        },
      });
      await tx.notificationTemplateVersion.create({
        data: {
          templateId: tpl.id,
          version: 1,
          subjectTemplate: tpl.subjectTemplate,
          bodyTemplate: tpl.bodyTemplate,
          variablesSchema: vars,
        },
      });
      return tpl;
    });

    await this.auditService.log({
      organizationId,
      actorUserId,
      action: 'notifications.template.created',
      entityType: 'NotificationTemplate',
      entityId: created.id,
      metadata: { code: created.code, channel: created.channel },
    });

    return created;
  }

  async updateTemplate(
    organizationId: string,
    actorUserId: string,
    templateId: string,
    dto: UpdateTemplateDto,
  ) {
    const existing = await this.prisma.notificationTemplate.findFirst({
      where: { id: templateId, organizationId },
    });
    if (!existing) {
      throw new NotFoundException('Notification template not found.');
    }

    const nextSubject =
      dto.subjectTemplate !== undefined
        ? dto.subjectTemplate
        : existing.subjectTemplate;
    const nextBody =
      dto.bodyTemplate !== undefined ? dto.bodyTemplate : existing.bodyTemplate;

    const vars = Array.from(
      new Set([
        ...(nextSubject ? extractTemplateVariables(nextSubject) : []),
        ...extractTemplateVariables(nextBody),
      ]),
    );

    const nextVersion = existing.version + 1;
    const updated = await this.prisma.$transaction(async (tx) => {
      const tpl = await tx.notificationTemplate.update({
        where: { id: existing.id },
        data: {
          ...(dto.name ? { name: dto.name.trim() } : {}),
          subjectTemplate: nextSubject,
          bodyTemplate: nextBody,
          variablesSchema: vars,
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
          ...(dto.dltTemplateId !== undefined
            ? { dltTemplateId: dto.dltTemplateId }
            : {}),
          ...(dto.whatsappTemplateName !== undefined
            ? { whatsappTemplateName: dto.whatsappTemplateName }
            : {}),
          version: nextVersion,
        },
      });

      await tx.notificationTemplateVersion.create({
        data: {
          templateId: tpl.id,
          version: nextVersion,
          subjectTemplate: nextSubject,
          bodyTemplate: nextBody,
          variablesSchema: vars,
        },
      });

      return tpl;
    });

    await this.auditService.log({
      organizationId,
      actorUserId,
      action: 'notifications.template.updated',
      entityType: 'NotificationTemplate',
      entityId: updated.id,
      metadata: { code: updated.code, version: nextVersion },
    });

    return updated;
  }

  async approveTemplate(
    organizationId: string,
    actorUserId: string,
    templateId: string,
  ) {
    const existing = await this.prisma.notificationTemplate.findFirst({
      where: { id: templateId, organizationId },
    });
    if (!existing) {
      throw new NotFoundException('Notification template not found.');
    }
    if (!existing.isActive) {
      throw new BadRequestException('Cannot approve an inactive template.');
    }

    const updated = await this.prisma.notificationTemplate.update({
      where: { id: existing.id },
      data: {
        approvalStatus: 'APPROVED',
        approvedById: actorUserId,
        approvedAt: new Date(),
      },
    });

    await this.auditService.log({
      organizationId,
      actorUserId,
      action: 'notifications.template.approved',
      entityType: 'NotificationTemplate',
      entityId: updated.id,
      metadata: { code: updated.code, version: updated.version },
    });

    return updated;
  }

  previewTemplate(dto: PreviewTemplateDto) {
    const vars = dto.variables ?? {};
    const subject = dto.subjectTemplate
      ? renderSafeTemplate(dto.subjectTemplate, vars, {
          escapeValuesHtml: false,
          requireAllVariables: true,
        }).rendered
      : null;
    const body = renderSafeTemplate(dto.bodyTemplate, vars, {
      escapeValuesHtml: dto.escapeHtml ?? false,
      requireAllVariables: true,
    });
    return {
      subject,
      body: body.rendered,
      variablesUsed: body.variablesUsed,
    };
  }

  async resolveTemplateForEvent(
    organizationId: string,
    params: {
      templateId?: string;
      templateCode?: string;
      eventKey: string;
      channel: NotificationChannel;
    },
  ) {
    if (params.templateId) {
      return this.prisma.notificationTemplate.findFirst({
        where: {
          id: params.templateId,
          organizationId,
          isActive: true,
          approvalStatus: 'APPROVED',
        },
      });
    }
    if (params.templateCode) {
      return this.prisma.notificationTemplate.findFirst({
        where: {
          organizationId,
          code: params.templateCode,
          channel: params.channel,
          isActive: true,
          approvalStatus: 'APPROVED',
        },
      });
    }
    return this.prisma.notificationTemplate.findFirst({
      where: {
        organizationId,
        eventKey: params.eventKey,
        channel: params.channel,
        isActive: true,
        approvalStatus: 'APPROVED',
      },
      orderBy: { version: 'desc' },
    });
  }
}
