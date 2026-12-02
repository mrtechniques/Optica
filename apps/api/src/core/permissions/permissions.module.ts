import { Global, Module } from '@nestjs/common';
import { PermissionResolverService } from './permission-resolver.service';
import { PermissionsController } from './permissions.controller';
import { PermissionsService } from './permissions.service';

@Global()
@Module({
  controllers: [PermissionsController],
  providers: [PermissionsService, PermissionResolverService],
  exports: [PermissionsService, PermissionResolverService],
})
export class PermissionsModule {}
