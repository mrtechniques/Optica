import { Injectable, NotFoundException, OnModuleInit } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { SaveOpticalCalculationDto } from './dto/optical-tools.dto';
import { CLINICAL_ASSISTANCE_DISCLAIMER } from './optical-math.util';

const DEFAULT_FORMULAS = [
  {
    formulaKey: 'SPHERICAL_EQUIVALENT',
    version: '1.0',
    title: 'Spherical Equivalent Power',
    formulaExpression: 'SE = Sphere + (Cylinder / 2)',
    sourceReference:
      'Clinical Optics & Refraction (Brooks & Borish, System for Ophthalmic Dispensing)',
    signConvention: 'Diopters (D); retains sign of sphere and cylinder.',
    roundingRule: '2 decimal places (ROUND_HALF_UP) + nearest 0.25 D step.',
    assumptions:
      'Reference equivalence only; does not replace full astigmatic Rx.',
  },
  {
    formulaKey: 'CYLINDER_TRANSPOSITION',
    version: '1.0',
    title: 'Spherocylindrical Transposition',
    formulaExpression:
      'NewSphere = Sphere + Cylinder; NewCylinder = -Cylinder; NewAxis = ((Axis + 90) mod 180) || 180',
    sourceReference: 'Brooks & Borish, System for Ophthalmic Dispensing',
    signConvention: 'Axis normalized to 1°–180°.',
    roundingRule: 'Exact 2 decimal places; integer axis.',
    assumptions: 'Exact optical equivalence across principal meridians.',
  },
  {
    formulaKey: 'VERTEX_DISTANCE',
    version: '1.0',
    title: 'Vertex Distance Power Compensation',
    formulaExpression: 'F2 = F1 / (1 - d * F1), d = (d_orig - d_target) / 1000',
    sourceReference: 'ANSI Z80.1 / Jalie, Principles of Ophthalmic Lenses',
    signConvention: 'Positive d (m) moves lens closer to the eye.',
    roundingRule:
      'Principal meridians compensated independently; 2 decimal places.',
    assumptions:
      'Thin-lens vergence approximation; singular denominator <= 0 rejected.',
  },
  {
    formulaKey: 'NEAR_ADDITION',
    version: '1.0',
    title: 'Near Addition Sphere Calculation',
    formulaExpression: 'NearSphere = DistanceSphere + ADD',
    sourceReference: 'Standard Ophthalmic Dispensing',
    signConvention: 'ADD >= 0 D; cylinder and axis unchanged.',
    roundingRule: '2 decimal places (ROUND_HALF_UP).',
    assumptions: 'Simple near addition; does not estimate ADD from age.',
  },
  {
    formulaKey: 'PRENTICE_RULE',
    version: '1.0',
    title: "Prentice's Rule (Induced Prism)",
    formulaExpression: 'P = c * |F|, c = decentration_mm / 10',
    sourceReference: 'Jalie, Principles of Ophthalmic Lenses',
    signConvention:
      'Positive horizontal decentration = nasal; positive vertical = upward.',
    roundingRule: '2 decimal places in Prism Diopters (Δ).',
    assumptions: 'Paraxial thin-lens approximation along principal meridian.',
  },
  {
    formulaKey: 'FRAME_PD_DECENTRATION',
    version: '1.0',
    title: 'Frame PD & Monocular Decentration',
    formulaExpression:
      'FramePD = A + DBL; Decentration = (FramePD / 2) - MonoPD',
    sourceReference: 'Boxing System (ANSI Z80.5 / ISO 8624)',
    signConvention: 'Millimetres (mm); positive decentration is nasal/inward.',
    roundingRule: '2 decimal places in mm.',
    assumptions: 'Requires actual frame A, DBL, and monocular PD measurements.',
  },
];

const DEFAULT_REFERENCES = [
  {
    entryKey: 'REF_SPHERICAL_EQUIVALENT',
    category: 'PRESCRIPTION',
    title: 'Spherical Equivalent (SE)',
    summary:
      'Computes the average spherical power equivalent of a spherocylindrical lens.',
    formulaText: 'SE = Sphere + (Cylinder / 2)',
    units: 'Diopters (D)',
    exampleText: 'Sphere -2.00 D, Cylinder -1.00 D => SE = -2.50 D',
    sourceAttribution: 'Brooks & Borish, System for Ophthalmic Dispensing',
  },
  {
    entryKey: 'REF_TRANSPOSITION',
    category: 'PRESCRIPTION',
    title: 'Plus / Minus Cylinder Transposition',
    summary:
      'Converts between plus-cylinder and minus-cylinder notation while preserving optical equivalence.',
    formulaText:
      'NewSph = Sph + Cyl; NewCyl = -Cyl; NewAxis = ((Axis + 90) mod 180) || 180',
    units: 'Diopters (D), Degrees (°)',
    exampleText: '-1.00 / -0.50 x 180 <=> -1.50 / +0.50 x 090',
    sourceAttribution: 'Brooks & Borish, System for Ophthalmic Dispensing',
  },
  {
    entryKey: 'REF_VERTEX_DISTANCE',
    category: 'OPTICAL_GEOMETRY',
    title: 'Vertex Distance Compensation',
    summary:
      'Compensates effective lens power when changing distance from cornea, critical for >= ±4.00 D.',
    formulaText: 'F2 = F1 / (1 - d * F1), d = (d1 - d2) / 1000',
    units: 'Diopters (D), Millimetres (mm)',
    exampleText: '-10.00 D at 12 mm moved to 0 mm => -8.93 D',
    sourceAttribution: 'Jalie, Principles of Ophthalmic Lenses',
  },
  {
    entryKey: 'REF_PRENTICE_RULE',
    category: 'PRISM',
    title: "Prentice's Rule",
    summary:
      'Calculates prism induced when viewing off the optical centre of a lens.',
    formulaText: 'P = c * |F| (c in cm)',
    units: 'Prism Diopters (Δ), cm, D',
    exampleText: '5 mm (0.5 cm) nasal decentration on +4.00 D => 2.00 Δ BI',
    sourceAttribution: 'Jalie, Principles of Ophthalmic Lenses',
  },
];

@Injectable()
export class OpticalCalculationHistoryService implements OnModuleInit {
  constructor(private readonly prisma: PrismaService) {}

  async onModuleInit() {
    for (const f of DEFAULT_FORMULAS) {
      await this.prisma.opticalFormulaVersion.upsert({
        where: {
          formulaKey_version: { formulaKey: f.formulaKey, version: f.version },
        },
        update: {},
        create: f,
      });
    }
    for (const r of DEFAULT_REFERENCES) {
      await this.prisma.opticalReferenceEntry.upsert({
        where: { entryKey: r.entryKey },
        update: {},
        create: r,
      });
    }
  }

  async saveCalculation(
    organizationId: string,
    branchId: string | null,
    actorId: string,
    dto: SaveOpticalCalculationDto,
  ) {
    let formulaVersionId: string | null = null;
    if (dto.formulaKey) {
      const formula = await this.prisma.opticalFormulaVersion.findFirst({
        where: { formulaKey: dto.formulaKey, isActive: true },
        orderBy: { createdAt: 'desc' },
      });
      formulaVersionId = formula?.id ?? null;
    }

    return this.prisma.opticalCalculationRecord.create({
      data: {
        organizationId,
        branchId,
        patientId: dto.patientId ?? null,
        customerId: dto.customerId ?? null,
        prescriptionId: dto.prescriptionId ?? null,
        spectacleOrderId: dto.spectacleOrderId ?? null,
        calculationType: dto.calculationType,
        formulaVersionId,
        inputSnapshot: dto.inputSnapshot as Prisma.InputJsonValue,
        outputSnapshot: dto.outputSnapshot as Prisma.InputJsonValue,
        notes: dto.notes?.trim() ?? null,
        createdById: actorId,
      },
      include: { formulaVersion: true },
    });
  }

  async listHistory(organizationId: string) {
    return this.prisma.opticalCalculationRecord.findMany({
      where: { organizationId },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: {
        formulaVersion: {
          select: { formulaKey: true, version: true, title: true },
        },
      },
    });
  }

  async getHistoryItem(organizationId: string, id: string) {
    const record = await this.prisma.opticalCalculationRecord.findFirst({
      where: { id, organizationId },
      include: { formulaVersion: true },
    });
    if (!record) {
      throw new NotFoundException('Optical calculation record not found');
    }
    return record;
  }

  async renderReportHtml(organizationId: string, id: string): Promise<string> {
    const record = await this.getHistoryItem(organizationId, id);
    return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><title>Optical Calculation Report</title>
<style>body{font-family:Arial,sans-serif;margin:32px;color:#0f172a}pre{background:#f8fafc;padding:12px;border:1px solid #cbd5e1;font-size:12px}</style>
</head>
<body>
  <h2>OPTICA Optical Calculation Report</h2>
  <p><strong>Type:</strong> ${record.calculationType} | <strong>Date:</strong> ${record.createdAt.toISOString()}</p>
  <p><strong>Formula:</strong> ${record.formulaVersion?.title ?? record.calculationType} (v${record.formulaVersion?.version ?? '1.0'})</p>
  <p><em>${CLINICAL_ASSISTANCE_DISCLAIMER}</em></p>
  <h3>Inputs</h3>
  <pre>${JSON.stringify(record.inputSnapshot, null, 2)}</pre>
  <h3>Outputs</h3>
  <pre>${JSON.stringify(record.outputSnapshot, null, 2)}</pre>
</body></html>`;
  }

  async listReferences() {
    const [entries, formulas] = await Promise.all([
      this.prisma.opticalReferenceEntry.findMany({
        orderBy: [{ category: 'asc' }, { title: 'asc' }],
      }),
      this.prisma.opticalFormulaVersion.findMany({
        where: { isActive: true },
        orderBy: { title: 'asc' },
      }),
    ]);
    return { entries, formulas };
  }
}
