import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PlatformAuthGuard } from './guards/platform-auth.guard';
import { PlatformPermissionsGuard } from './guards/platform-permissions.guard';
import { PlatformRolesGuard } from './guards/platform-roles.guard';
import { PlatformAdminsService } from './platform-admins.service';
import { PlatformAnalyticsService } from './platform-analytics.service';
import { PlatformAuditService } from './platform-audit.service';
import { PlatformAuthService } from './platform-auth.service';
import { PlatformController } from './platform.controller';
import { PlatformHealthService } from './platform-health.service';
import { PlatformModulesService } from './platform-modules.service';
import { PlatformOrganizationsService } from './platform-organizations.service';
import { PlatformSettingsService } from './platform-settings.service';
import { PlatformSupportService } from './platform-support.service';

@Module({
  imports: [JwtModule.register({})],
  controllers: [PlatformController],
  providers: [
    PlatformAuthGuard,
    PlatformRolesGuard,
    PlatformPermissionsGuard,
    PlatformAuthService,
    PlatformAuditService,
    PlatformOrganizationsService,
    PlatformAdminsService,
    PlatformModulesService,
    PlatformSettingsService,
    PlatformHealthService,
    PlatformSupportService,
    PlatformAnalyticsService,
  ],
  exports: [
    JwtModule,
    PlatformAuthGuard,
    PlatformRolesGuard,
    PlatformPermissionsGuard,
    PlatformAuditService,
    PlatformModulesService,
  ],
})
export class PlatformModule {}
