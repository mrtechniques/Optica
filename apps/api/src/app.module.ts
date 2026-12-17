import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { BranchContextGuard } from './common/guards/branch-context.guard';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { ModuleActivationGuard } from './common/guards/module-activation.guard';
import { OrganizationContextGuard } from './common/guards/organization-context.guard';
import { PermissionsGuard } from './common/guards/permissions.guard';
import { StructuredLoggerService } from './common/logger/structured-logger.service';
import { RequestIdMiddleware } from './common/middleware/request-id.middleware';
import { appConfig } from './config/app.config';
import { authConfig } from './config/auth.config';
import { validateEnv } from './config/env.validation';
import { AuditModule } from './core/audit/audit.module';
import { AuthModule } from './core/auth/auth.module';
import { BranchesModule } from './core/branches/branches.module';
import { TenantContextModule } from './core/context/tenant-context.module';
import { EmployeesModule } from './core/employees/employees.module';
import { OrganizationsModule } from './core/organizations/organizations.module';
import { PermissionsModule } from './core/permissions/permissions.module';
import { RolesModule } from './core/roles/roles.module';
import { UsersModule } from './core/users/users.module';
import { DatabaseModule } from './database/database.module';
import { HealthModule } from './health/health.module';
import { QueueModule } from './infrastructure/queue/queue.module';
import { AccountingModule } from './modules/accounting/accounting.module';
import { AnalyticsModule } from './modules/analytics/analytics.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { PlatformModule } from './modules/platform/platform.module';
import { SubscriptionsModule } from './modules/subscriptions/subscriptions.module';
import { CustomerPortalModule } from './modules/customer-portal/customer-portal.module';
import { MarketingModule } from './modules/marketing/marketing.module';
import { OpticalToolsModule } from './modules/optical-tools/optical-tools.module';
import { DocumentStorageModule } from './modules/documents/storage/storage.module';
import { DocumentsModule } from './modules/documents/documents.module';
import { DataManagementModule } from './modules/data-management/data-management.module';
import { CatalogModule } from './modules/catalog/catalog.module';
import { CustomersModule } from './modules/customers/customers.module';
import { InventoryModule } from './modules/inventory/inventory.module';
import { ClinicModule } from './modules/clinic/clinic.module';
import { ProcurementModule } from './modules/procurement/procurement.module';
import { SpectacleOrdersModule } from './modules/spectacle-orders/spectacle-orders.module';
import { SalesModule } from './modules/sales/sales.module';
import { SuppliersModule } from './modules/suppliers/suppliers.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      envFilePath: ['.env.local', '.env', '../../.env'],
      load: [appConfig, authConfig],
      validate: validateEnv,
    }),
    DatabaseModule,
    QueueModule,
    AuditModule,
    TenantContextModule,
    AuthModule,
    OrganizationsModule,
    BranchesModule,
    EmployeesModule,
    PermissionsModule,
    RolesModule,
    UsersModule,
    CustomersModule,
    CatalogModule,
    InventoryModule,
    SuppliersModule,
    ProcurementModule,
    SalesModule,
    ClinicModule,
    SpectacleOrdersModule,
    AccountingModule,
    NotificationsModule,
    AnalyticsModule,
    PlatformModule,
    SubscriptionsModule,
    CustomerPortalModule,
    MarketingModule,
    OpticalToolsModule,
    DocumentStorageModule,
    DocumentsModule,
    DataManagementModule,
    HealthModule,
  ],
  providers: [
    StructuredLoggerService,
    // Ordered security guard pipeline:
    // 1. Auth -> 2. Organization -> 3. Branch -> 4. Module -> 5. Permissions
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: OrganizationContextGuard },
    { provide: APP_GUARD, useClass: BranchContextGuard },
    { provide: APP_GUARD, useClass: ModuleActivationGuard },
    { provide: APP_GUARD, useClass: PermissionsGuard },
  ],
  exports: [StructuredLoggerService],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestIdMiddleware).forRoutes('*path');
  }
}
