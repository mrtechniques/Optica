import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { CONTEXT_HEADERS, OPTICA_PERMISSIONS } from '@optica/shared';
import {
  type AuthenticatedUser,
  CurrentUser,
  type FullTenantContext,
  RequirePermissions,
  TenantContext,
} from '../../common/decorators/security.decorators';
import {
  LensCompatibilityCheckDto,
  PdAndFrameDto,
  PrescriptionCalculateDto,
  PrismCalculationDto,
  SaveOpticalCalculationDto,
  VertexDistanceDto,
} from './dto/optical-tools.dto';
import { LensCompatibilityService } from './lens-compatibility.service';
import { OpticalCalculationHistoryService } from './optical-calculation-history.service';
import {
  calculateNearAddition,
  calculatePdAndFrameGeometry,
  calculatePrismPrentice,
  calculateSphericalEquivalent,
  calculateVertexCompensation,
  transposePrescription,
} from './optical-math.util';
import { SpectacleOrderValidationService } from './spectacle-order-validation.service';

@ApiTags('Advanced Optical Tools')
@ApiBearerAuth()
@ApiHeader({
  name: CONTEXT_HEADERS.ORGANIZATION_ID,
  required: false,
})
@Controller('optical-tools')
export class OpticalToolsController {
  constructor(
    private readonly compatibilityService: LensCompatibilityService,
    private readonly orderValidationService: SpectacleOrderValidationService,
    private readonly historyService: OpticalCalculationHistoryService,
  ) {}

  @Post('prescription/spherical-equivalent')
  @RequirePermissions(OPTICA_PERMISSIONS.OPTICAL_TOOLS_PRESCRIPTIONS_CALCULATE)
  sphericalEquivalent(@Body() dto: PrescriptionCalculateDto) {
    if (!dto.od && !dto.os) {
      throw new BadRequestException('Provide at least OD or OS prescription');
    }
    return {
      od: dto.od
        ? calculateSphericalEquivalent(dto.od.sphere, dto.od.cylinder)
        : null,
      os: dto.os
        ? calculateSphericalEquivalent(dto.os.sphere, dto.os.cylinder)
        : null,
    };
  }

  @Post('prescription/transposition')
  @RequirePermissions(OPTICA_PERMISSIONS.OPTICAL_TOOLS_PRESCRIPTIONS_CALCULATE)
  transposition(@Body() dto: PrescriptionCalculateDto) {
    if (!dto.od && !dto.os) {
      throw new BadRequestException('Provide at least OD or OS prescription');
    }
    return {
      od: dto.od
        ? transposePrescription(dto.od.sphere, dto.od.cylinder, dto.od.axis)
        : null,
      os: dto.os
        ? transposePrescription(dto.os.sphere, dto.os.cylinder, dto.os.axis)
        : null,
    };
  }

  @Post('prescription/near-addition')
  @RequirePermissions(OPTICA_PERMISSIONS.OPTICAL_TOOLS_PRESCRIPTIONS_CALCULATE)
  nearAddition(@Body() dto: PrescriptionCalculateDto) {
    if (!dto.od && !dto.os) {
      throw new BadRequestException('Provide at least OD or OS prescription');
    }
    return {
      od:
        dto.od && dto.od.addPower !== undefined
          ? calculateNearAddition(
              dto.od.sphere,
              dto.od.cylinder,
              dto.od.axis,
              dto.od.addPower,
            )
          : null,
      os:
        dto.os && dto.os.addPower !== undefined
          ? calculateNearAddition(
              dto.os.sphere,
              dto.os.cylinder,
              dto.os.axis,
              dto.os.addPower,
            )
          : null,
    };
  }

  @Post('prescription/calculate')
  @RequirePermissions(OPTICA_PERMISSIONS.OPTICAL_TOOLS_PRESCRIPTIONS_CALCULATE)
  fullPrescriptionUtilities(@Body() dto: PrescriptionCalculateDto) {
    if (!dto.od && !dto.os) {
      throw new BadRequestException('Provide at least OD or OS prescription');
    }
    const buildEye = (eye: NonNullable<PrescriptionCalculateDto['od']>) => ({
      sphericalEquivalent: calculateSphericalEquivalent(
        eye.sphere,
        eye.cylinder,
      ),
      transposed: transposePrescription(eye.sphere, eye.cylinder, eye.axis),
      nearAddition:
        eye.addPower !== undefined
          ? calculateNearAddition(
              eye.sphere,
              eye.cylinder,
              eye.axis,
              eye.addPower,
            )
          : null,
    });
    return {
      od: dto.od ? buildEye(dto.od) : null,
      os: dto.os ? buildEye(dto.os) : null,
    };
  }

  @Post('vertex-distance')
  @RequirePermissions(OPTICA_PERMISSIONS.OPTICAL_TOOLS_CALCULATIONS_USE)
  vertexDistance(@Body() dto: VertexDistanceDto) {
    return calculateVertexCompensation(dto);
  }

  @Post('prism')
  @RequirePermissions(OPTICA_PERMISSIONS.OPTICAL_TOOLS_CALCULATIONS_USE)
  prism(@Body() dto: PrismCalculationDto) {
    return calculatePrismPrentice(dto);
  }

  @Post('pd')
  @RequirePermissions(OPTICA_PERMISSIONS.OPTICAL_TOOLS_MEASUREMENTS_VIEW)
  pdAndFrame(@Body() dto: PdAndFrameDto) {
    return calculatePdAndFrameGeometry(dto);
  }

  @Post('frame-measurements')
  @RequirePermissions(OPTICA_PERMISSIONS.OPTICAL_TOOLS_MEASUREMENTS_VIEW)
  frameMeasurements(@Body() dto: PdAndFrameDto) {
    return calculatePdAndFrameGeometry(dto);
  }

  @Post('lens-compatibility/check')
  @RequirePermissions(OPTICA_PERMISSIONS.OPTICAL_TOOLS_LENS_COMPATIBILITY_USE)
  checkLensCompatibility(
    @TenantContext() context: FullTenantContext,
    @Body() dto: LensCompatibilityCheckDto,
  ) {
    return this.compatibilityService.checkCompatibility(
      context.organizationId,
      dto,
    );
  }

  @Post('orders/:id/validate')
  @RequirePermissions(OPTICA_PERMISSIONS.OPTICAL_TOOLS_ORDERS_VALIDATE)
  validateOrder(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.orderValidationService.validateOrder(
      context.organizationId,
      id,
    );
  }

  @Get('history')
  @RequirePermissions(OPTICA_PERMISSIONS.OPTICAL_TOOLS_HISTORY_VIEW)
  listHistory(@TenantContext() context: FullTenantContext) {
    return this.historyService.listHistory(context.organizationId);
  }

  @Get('history/:id')
  @RequirePermissions(OPTICA_PERMISSIONS.OPTICAL_TOOLS_HISTORY_VIEW)
  getHistoryItem(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.historyService.getHistoryItem(context.organizationId, id);
  }

  @Post('history')
  @RequirePermissions(OPTICA_PERMISSIONS.OPTICAL_TOOLS_HISTORY_MANAGE)
  saveHistory(
    @TenantContext() context: FullTenantContext,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: SaveOpticalCalculationDto,
  ) {
    return this.historyService.saveCalculation(
      context.organizationId,
      context.activeBranchId ?? null,
      user.userId,
      dto,
    );
  }

  @Get('history/:id/report')
  @RequirePermissions(OPTICA_PERMISSIONS.OPTICAL_TOOLS_HISTORY_VIEW)
  async getReport(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Res() res: Response,
  ) {
    const html = await this.historyService.renderReportHtml(
      context.organizationId,
      id,
    );
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(html);
  }

  @Get('reference')
  @RequirePermissions(OPTICA_PERMISSIONS.OPTICAL_TOOLS_REFERENCE_VIEW)
  listReferences() {
    return this.historyService.listReferences();
  }
}
