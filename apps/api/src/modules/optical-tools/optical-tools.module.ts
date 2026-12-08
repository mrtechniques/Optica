import { Module } from '@nestjs/common';
import { LensCompatibilityService } from './lens-compatibility.service';
import { OpticalCalculationHistoryService } from './optical-calculation-history.service';
import { OpticalToolsController } from './optical-tools.controller';
import { SpectacleOrderValidationService } from './spectacle-order-validation.service';

@Module({
  controllers: [OpticalToolsController],
  providers: [
    LensCompatibilityService,
    SpectacleOrderValidationService,
    OpticalCalculationHistoryService,
  ],
  exports: [
    LensCompatibilityService,
    SpectacleOrderValidationService,
    OpticalCalculationHistoryService,
  ],
})
export class OpticalToolsModule {}
