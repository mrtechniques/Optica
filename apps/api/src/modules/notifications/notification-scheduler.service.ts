import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditService } from '../../core/audit/audit.service';
import { PrismaService } from '../../database/prisma.service';
import { CreateScheduleDto } from './dto/notifications.dto';
import { NotificationDispatcherService } from './notification-dispatcher.service';

@Injectable()
export class NotificationSchedulerService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly dispatcher: NotificationDispatcherService,
  ) {}

  async listSchedules(organizationId: string, status?: string) {
    return this.prisma.notificationSchedule.findMany({
      where: {
        organizationId,
        ...(status ? { status: status as never } : {}),
      },
      orderBy: { scheduledFor: 'asc' },
      take: 200,
    });
  }

  async getSchedule(organizationId: string, scheduleId: string) {
    const schedule = await this.prisma.notificationSchedule.findFirst({
      where: { id: scheduleId, organizationId },
    });
    if (!schedule) {
      throw new NotFoundException('Notification schedule not found.');
    }
    return schedule;
  }

  async scheduleNotification(
    organizationId: string,
    actorUserId: string | null,
    dto: CreateScheduleDto,
  ) {
    const org = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      select: { timezone: true },
    });
    const timezone = org?.timezone ?? 'Asia/Kolkata';

    const idempotencyKey =
      dto.idempotencyKey ??
      `${dto.sourceEntityType}:${dto.sourceEntityId}:${dto.eventKey}:${dto.channel}:${dto.scheduledFor}`;

    const existing = await this.prisma.notificationSchedule.findUnique({
      where: {
        organizationId_idempotencyKey: {
          organizationId,
          idempotencyKey,
        },
      },
    });
    if (existing) {
      return existing;
    }

    const schedule = await this.prisma.notificationSchedule.create({
      data: {
        organizationId,
        branchId: dto.branchId ?? null,
        eventKey: dto.eventKey,
        sourceModule: dto.sourceModule,
        sourceEntityType: dto.sourceEntityType,
        sourceEntityId: dto.sourceEntityId,
        recipientType: dto.recipientType,
        recipientId: dto.recipientId,
        channel: dto.channel,
        category: dto.category ?? 'REMINDER',
        scheduledFor: new Date(dto.scheduledFor),
        timezone,
        status: 'SCHEDULED',
        idempotencyKey,
        payload: dto.payload as Prisma.InputJsonValue,
      },
    });

    if (actorUserId) {
      await this.auditService.log({
        organizationId,
        actorUserId,
        action: 'notifications.schedule.created',
        entityType: 'NotificationSchedule',
        entityId: schedule.id,
        metadata: {
          eventKey: schedule.eventKey,
          scheduledFor: schedule.scheduledFor,
        },
      });
    }

    return schedule;
  }

  async cancelSchedule(
    organizationId: string,
    actorUserId: string,
    scheduleId: string,
    reason?: string,
  ) {
    const schedule = await this.prisma.notificationSchedule.findFirst({
      where: { id: scheduleId, organizationId },
    });
    if (!schedule) {
      throw new NotFoundException('Notification schedule not found.');
    }
    if (schedule.status !== 'SCHEDULED') {
      return schedule;
    }

    const updated = await this.prisma.notificationSchedule.update({
      where: { id: schedule.id },
      data: {
        status: 'CANCELLED',
        cancelledAt: new Date(),
        cancelReason: reason ?? 'Cancelled by user',
      },
    });

    await this.auditService.log({
      organizationId,
      actorUserId,
      action: 'notifications.schedule.cancelled',
      entityType: 'NotificationSchedule',
      entityId: updated.id,
      metadata: { reason: updated.cancelReason },
    });

    return updated;
  }

  async cancelSchedulesForEntity(
    organizationId: string,
    sourceEntityType: string,
    sourceEntityId: string,
    reason: string,
  ) {
    const res = await this.prisma.notificationSchedule.updateMany({
      where: {
        organizationId,
        sourceEntityType,
        sourceEntityId,
        status: 'SCHEDULED',
      },
      data: {
        status: 'CANCELLED',
        cancelledAt: new Date(),
        cancelReason: reason,
      },
    });
    return { cancelledCount: res.count };
  }

  async processDueSchedules(organizationId?: string) {
    const now = new Date();
    const due = await this.prisma.notificationSchedule.findMany({
      where: {
        ...(organizationId ? { organizationId } : {}),
        status: 'SCHEDULED',
        scheduledFor: { lte: now },
      },
      orderBy: { scheduledFor: 'asc' },
      take: 50,
    });

    let processed = 0;
    for (const item of due) {
      await this.prisma.notificationSchedule.update({
        where: { id: item.id },
        data: { status: 'PROCESSING' },
      });

      try {
        const variables = (item.payload ?? {}) as Record<string, unknown>;
        const notification = await this.dispatcher.sendNotification(
          item.organizationId,
          null,
          {
            branchId: item.branchId ?? undefined,
            recipientType: item.recipientType,
            recipientId: item.recipientId,
            channel: item.channel,
            category: item.category,
            eventKey: item.eventKey,
            variables,
            sourceModule: item.sourceModule,
            sourceEntityType: item.sourceEntityType,
            sourceEntityId: item.sourceEntityId,
            idempotencyKey: `SCHED:${item.id}`,
            dispatchImmediately: true,
          },
        );

        await this.prisma.notificationSchedule.update({
          where: { id: item.id },
          data: {
            status: 'COMPLETED',
            notificationId: notification.id,
            executedAt: new Date(),
          },
        });
        processed += 1;
      } catch {
        await this.prisma.notificationSchedule.update({
          where: { id: item.id },
          data: { status: 'FAILED' },
        });
      }
    }

    return { dueCount: due.length, processed };
  }

  async processDueRetries(organizationId?: string) {
    const now = new Date();
    const due = await this.prisma.notification.findMany({
      where: {
        ...(organizationId ? { organizationId } : {}),
        status: 'RETRY_PENDING',
        nextRetryAt: { lte: now },
      },
      take: 50,
    });

    let retried = 0;
    for (const item of due) {
      await this.dispatcher.processNotification(item.id);
      retried += 1;
    }

    return { dueRetries: due.length, retried };
  }

  async getQueueStatus(organizationId: string) {
    const [queued, retryPending, failed, scheduled] = await Promise.all([
      this.prisma.notification.count({
        where: { organizationId, status: 'QUEUED' },
      }),
      this.prisma.notification.count({
        where: { organizationId, status: 'RETRY_PENDING' },
      }),
      this.prisma.notification.count({
        where: { organizationId, status: 'FAILED' },
      }),
      this.prisma.notificationSchedule.count({
        where: { organizationId, status: 'SCHEDULED' },
      }),
    ]);

    return { queued, retryPending, failed, scheduled };
  }
}
