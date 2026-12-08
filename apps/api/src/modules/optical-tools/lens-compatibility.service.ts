import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { LensCompatibilityCheckDto } from './dto/optical-tools.dto';
import { CLINICAL_ASSISTANCE_DISCLAIMER } from './optical-math.util';

@Injectable()
export class LensCompatibilityService {
  constructor(private readonly prisma: PrismaService) {}

  async checkCompatibility(
    organizationId: string,
    dto: LensCompatibilityCheckDto,
  ) {
    const absSphere = Math.abs(dto.sphere);
    const absCombined = Math.abs(dto.sphere + dto.cylinder);
    const maxPower = Math.max(absSphere, absCombined);

    const lensProducts = await this.prisma.product.findMany({
      where: {
        organizationId,
        isActive: true,
        productType: { in: ['OPHTHALMIC_LENS', 'CONTACT_LENS'] },
      },
      take: 30,
      include: {
        variants: {
          where: { isActive: true },
          take: 5,
          select: { id: true, sku: true },
        },
      },
    });

    const missingMeasurements: string[] = [];
    if (dto.frameA === undefined) missingMeasurements.push('frameA');
    if (dto.frameDbl === undefined) missingMeasurements.push('frameDbl');
    if (dto.monoPdMm === undefined) missingMeasurements.push('monoPdMm');

    const warnings: string[] = [];
    if (maxPower >= 4.0) {
      warnings.push(
        'Strong prescription (>= 4.00 D): consider high-index (1.60/1.67/1.74) and vertex distance review.',
      );
    }
    if (
      dto.addPower &&
      dto.addPower > 0 &&
      dto.lensCategory === 'SINGLE_VISION'
    ) {
      warnings.push(
        'ADD power provided while Single Vision selected; confirm distance-only vs progressive/bifocal intent.',
      );
    }

    const indexOptions = [
      { index: '1.50 (CR-39)', maxRecommendedPower: 2.0 },
      { index: '1.56 (Mid-Index)', maxRecommendedPower: 3.5 },
      { index: '1.60 (Thin)', maxRecommendedPower: 5.5 },
      { index: '1.67 (High-Index)', maxRecommendedPower: 8.5 },
      { index: '1.74 (Ultra-Thin)', maxRecommendedPower: 15.0 },
    ];

    const compatibleOptions: Array<{ option: string; note: string }> = [];
    const incompatibleOptions: Array<{ option: string; reason: string }> = [];

    for (const opt of indexOptions) {
      if (maxPower <= opt.maxRecommendedPower) {
        compatibleOptions.push({
          option: opt.index,
          note: `Suitable for max meridian power ${maxPower.toFixed(2)} D`,
        });
      } else {
        incompatibleOptions.push({
          option: opt.index,
          reason: `Max meridian power ${maxPower.toFixed(2)} D exceeds typical ${opt.maxRecommendedPower.toFixed(2)} D edge-thickness guidance`,
        });
      }
    }

    return {
      isAssistanceOnly: true,
      disclaimer: CLINICAL_ASSISTANCE_DISCLAIMER,
      maxMeridianPowerD: maxPower.toFixed(2),
      compatibleOptions,
      incompatibleOptions,
      catalogueMatches: lensProducts.map((p) => ({
        productId: p.id,
        name: p.name,
        productType: p.productType,
        variants: p.variants,
      })),
      missingMeasurements,
      warnings,
    };
  }
}
