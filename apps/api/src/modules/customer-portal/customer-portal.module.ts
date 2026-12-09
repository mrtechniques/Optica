import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { DocumentsModule } from '../documents/documents.module';
import { CustomerPortalAccessService } from './customer-portal-access.service';
import { CustomerPortalAppointmentsService } from './customer-portal-appointments.service';
import { CustomerPortalAuthController } from './customer-portal-auth.controller';
import { CustomerPortalAuthService } from './customer-portal-auth.service';
import { CustomerPortalDashboardService } from './customer-portal-dashboard.service';
import { CustomerPortalDocumentsService } from './customer-portal-documents.service';
import { CustomerPortalFamilyService } from './customer-portal-family.service';
import { CustomerPortalInvoicesService } from './customer-portal-invoices.service';
import { CustomerPortalLoyaltyService } from './customer-portal-loyalty.service';
import { CustomerPortalNotificationsService } from './customer-portal-notifications.service';
import { CustomerPortalOrdersService } from './customer-portal-orders.service';
import { CustomerPortalPrescriptionsService } from './customer-portal-prescriptions.service';
import { CustomerPortalProfileService } from './customer-portal-profile.service';
import { CustomerPortalSupportService } from './customer-portal-support.service';
import { CustomerPortalController } from './customer-portal.controller';
import { CustomerPortalAuthGuard } from './guards/customer-portal-auth.guard';
import { CustomerPortalPermissionsGuard } from './guards/customer-portal-permissions.guard';

@Module({
  imports: [JwtModule.register({}), DocumentsModule],
  controllers: [CustomerPortalAuthController, CustomerPortalController],
  providers: [
    CustomerPortalAuthGuard,
    CustomerPortalPermissionsGuard,
    CustomerPortalAuthService,
    CustomerPortalAccessService,
    CustomerPortalDashboardService,
    CustomerPortalProfileService,
    CustomerPortalFamilyService,
    CustomerPortalPrescriptionsService,
    CustomerPortalAppointmentsService,
    CustomerPortalOrdersService,
    CustomerPortalInvoicesService,
    CustomerPortalLoyaltyService,
    CustomerPortalDocumentsService,
    CustomerPortalNotificationsService,
    CustomerPortalSupportService,
  ],
  exports: [CustomerPortalAuthService, CustomerPortalAccessService],
})
export class CustomerPortalModule {}
