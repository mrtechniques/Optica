import { Controller, Get } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  CONTEXT_HEADERS,
  OPTICA_MODULE_KEYS,
  OPTICA_PERMISSIONS,
} from '@optica/shared';
import {
  RequireModule,
  RequirePermissions,
} from '../../common/decorators/security.decorators';
import { PermissionsService } from './permissions.service';

@ApiTags('Permissions')
@ApiBearerAuth()
@ApiHeader({
  name: CONTEXT_HEADERS.ORGANIZATION_ID,
  required: false,
  description: 'Optional target organization UUID',
})
@RequireModule(OPTICA_MODULE_KEYS.PERMISSIONS)
@Controller('permissions')
export class PermissionsController {
  constructor(private readonly permissionsService: PermissionsService) {}

  @Get()
  @RequirePermissions(OPTICA_PERMISSIONS.ROLES_READ)
  @ApiOperation({
    summary:
      'Get centralized OPTICA permission catalogue grouped by module with recommended role templates',
  })
  getCatalogue() {
    return this.permissionsService.getCatalogue();
  }
}
