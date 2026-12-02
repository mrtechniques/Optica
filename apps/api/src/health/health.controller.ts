import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../common/decorators/security.decorators';
import { HealthService } from './health.service';

@ApiTags('Health')
@Public()
@Controller('health')
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get()
  @ApiOperation({ summary: 'Service liveness health check' })
  @ApiOkResponse({ description: 'OPTICA API is running' })
  checkHealth() {
    return this.healthService.getHealth();
  }

  @Get('ready')
  @ApiOperation({ summary: 'Service readiness probe' })
  @ApiOkResponse({ description: 'OPTICA API is ready to accept traffic' })
  checkReadiness() {
    return this.healthService.getReadiness();
  }
}
