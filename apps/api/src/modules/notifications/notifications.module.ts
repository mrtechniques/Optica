import { Global, Module } from '@nestjs/common';
import { AuditModule } from '../../core/audit/audit.module';
import { DatabaseModule } from '../../database/database.module';
import { NotificationDispatcherService } from './notification-dispatcher.service';
import { NotificationPreferencesService } from './notification-preferences.service';
import { NotificationProviderService } from './notification-provider.service';
import { NotificationSchedulerService } from './notification-scheduler.service';
import { NotificationTemplateService } from './notification-template.service';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';

@Global()
@Module({
  imports: [DatabaseModule, AuditModule],
  controllers: [NotificationsController],
  providers: [
    NotificationsService,
    NotificationTemplateService,
    NotificationPreferencesService,
    NotificationProviderService,
    NotificationDispatcherService,
    NotificationSchedulerService,
  ],
  exports: [
    NotificationsService,
    NotificationTemplateService,
    NotificationPreferencesService,
    NotificationProviderService,
    NotificationDispatcherService,
    NotificationSchedulerService,
  ],
})
export class NotificationsModule {}
