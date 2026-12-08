import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

export const CLINICAL_ASSISTANCE_DISCLAIMER =
  'Calculation assistance tool only. Verify independently before clinical prescribing or lens dispensing.';

export function d2(val: Prisma.Decimal): string {
  return val.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP).toFixed(2);
}

export function roundQuarterStep(val: Prisma.Decimal): string {
  const quarter = new Prisma.Decimal('0.25');
  return val
    .div(quarter)
    .toDecimalPlaces(0, Prisma.Decimal.ROUND_HALF_UP)
    .mul(quarter)
    .toFixed(2);
}

export function normalizeAxis(axis: number): number {
  const mod = ((axis % 180) + 180) % 180;
  return mod === 0 ? 180 : mod;
}

export function calculateSphericalEquivalent(
  sphereNum: number,
  cylinderNum: number,
) {
  const sphere = new Prisma.Decimal(sphereNum.toFixed(2));
  const cylinder = new Prisma.Decimal(cylinderNum.toFixed(2));
  const se = sphere.add(cylinder.div(new Prisma.Decimal('2')));

  return {
    formulaKey: 'SPHERICAL_EQUIVALENT',
    formulaVersion: '1.0',
    formulaUsed: 'SE = Sphere + (Cylinder / 2)',
    units: 'Diopters (D)',
    roundingRule:
      'Exact 2 decimal places (ROUND_HALF_UP); nearest 0.25 D step also shown',
    isAssistanceOnly: true,
    disclaimer: CLINICAL_ASSISTANCE_DISCLAIMER,
    input: { sphere: d2(sphere), cylinder: d2(cylinder) },
    output: {
      sphericalEquivalent: d2(se),
      nearestQuarterStep: roundQuarterStep(se),
    },
  };
}

export function transposePrescription(
  sphereNum: number,
  cylinderNum: number,
  axisNum?: number,
) {
  const sphere = new Prisma.Decimal(sphereNum.toFixed(2));
  const cylinder = new Prisma.Decimal(cylinderNum.toFixed(2));

  if (!cylinder.isZero() && axisNum === undefined) {
    throw new BadRequestException(
      'Axis (1–180) is required when cylinder power is non-zero',
    );
  }

  const newSphere = sphere.add(cylinder);
  const newCylinder = cylinder.neg();
  const newAxis =
    axisNum !== undefined ? normalizeAxis(axisNum + 90) : undefined;

  return {
    formulaKey: 'CYLINDER_TRANSPOSITION',
    formulaVersion: '1.0',
    formulaUsed:
      'NewSphere = Sphere + Cylinder; NewCylinder = -Cylinder; NewAxis = ((Axis + 90) mod 180) || 180',
    units: 'Diopters (D), Degrees (°)',
    isAssistanceOnly: true,
    disclaimer: CLINICAL_ASSISTANCE_DISCLAIMER,
    original: {
      sphere: d2(sphere),
      cylinder: d2(cylinder),
      axis: axisNum ?? null,
    },
    transposed: {
      sphere: d2(newSphere),
      cylinder: d2(newCylinder),
      axis: newAxis ?? null,
    },
  };
}

export function calculateNearAddition(
  sphereNum: number,
  cylinderNum: number,
  axisNum: number | undefined,
  addPowerNum: number,
) {
  if (addPowerNum < 0) {
    throw new BadRequestException('ADD power cannot be negative');
  }
  const sphere = new Prisma.Decimal(sphereNum.toFixed(2));
  const cylinder = new Prisma.Decimal(cylinderNum.toFixed(2));
  const addPower = new Prisma.Decimal(addPowerNum.toFixed(2));
  const nearSphere = sphere.add(addPower);

  return {
    formulaKey: 'NEAR_ADDITION',
    formulaVersion: '1.0',
    formulaUsed:
      'NearSphere = DistanceSphere + ADD (Cylinder & Axis unchanged)',
    units: 'Diopters (D)',
    isAssistanceOnly: true,
    disclaimer: CLINICAL_ASSISTANCE_DISCLAIMER,
    distance: {
      sphere: d2(sphere),
      cylinder: d2(cylinder),
      axis: axisNum ?? null,
    },
    addPower: d2(addPower),
    near: {
      sphere: d2(nearSphere),
      cylinder: d2(cylinder),
      axis: axisNum ?? null,
    },
  };
}

function compensateMeridian(
  f1: Prisma.Decimal,
  dMetres: Prisma.Decimal,
): Prisma.Decimal {
  const denominator = new Prisma.Decimal('1').sub(dMetres.mul(f1));
  if (denominator.lessThanOrEqualTo(0)) {
    throw new BadRequestException(
      'Vertex distance compensation denominator is singular or non-positive (1 - d * F1 <= 0)',
    );
  }
  return f1.div(denominator);
}

export function calculateVertexCompensation(params: {
  sphere: number;
  cylinder?: number;
  axis?: number;
  originalVertexMm: number;
  targetVertexMm: number;
}) {
  const sph1 = new Prisma.Decimal(params.sphere.toFixed(2));
  const cyl1 = new Prisma.Decimal((params.cylinder ?? 0).toFixed(2));
  if (!cyl1.isZero() && params.axis === undefined) {
    throw new BadRequestException(
      'Axis (1–180) is required when cylinder power is non-zero',
    );
  }

  // d in metres: positive when moving lens closer to the eye (target < original)
  const dMetres = new Prisma.Decimal(params.originalVertexMm.toFixed(2))
    .sub(new Prisma.Decimal(params.targetVertexMm.toFixed(2)))
    .div(new Prisma.Decimal('1000'));

  const meridian1 = sph1;
  const meridian2 = sph1.add(cyl1);

  const compM1 = compensateMeridian(meridian1, dMetres);
  const compM2 = compensateMeridian(meridian2, dMetres);

  const sph2 = compM1;
  const cyl2 = compM2.sub(compM1);

  const maxAbs = Prisma.Decimal.max(sph1.abs(), meridian2.abs());
  const isStrongPrescription = maxAbs.greaterThanOrEqualTo(
    new Prisma.Decimal('4.00'),
  );

  return {
    formulaKey: 'VERTEX_DISTANCE',
    formulaVersion: '1.0',
    formulaUsed:
      'F2 = F1 / (1 - d * F1), applied independently to principal meridians M1 = Sphere and M2 = Sphere + Cylinder',
    signConvention:
      'd = (originalVertexMm - targetVertexMm) / 1000 m; positive d moves the lens closer to the cornea.',
    units: 'Diopters (D), Millimetres (mm)',
    isAssistanceOnly: true,
    disclaimer: CLINICAL_ASSISTANCE_DISCLAIMER,
    isStrongPrescription,
    input: {
      sphere: d2(sph1),
      cylinder: d2(cyl1),
      axis: params.axis ?? null,
      originalVertexMm: params.originalVertexMm,
      targetVertexMm: params.targetVertexMm,
    },
    output: {
      sphereExact: d2(sph2),
      cylinderExact: d2(cyl2),
      sphereQuarterStep: roundQuarterStep(sph2),
      cylinderQuarterStep: roundQuarterStep(cyl2),
      axis: params.axis ?? null,
    },
  };
}

export function calculatePrismPrentice(params: {
  eye: 'OD' | 'OS';
  lensPower: number;
  horizontalDecentrationMm?: number;
  verticalDecentrationMm?: number;
}) {
  const power = new Prisma.Decimal(params.lensPower.toFixed(2));
  const hMm = new Prisma.Decimal(
    (params.horizontalDecentrationMm ?? 0).toFixed(2),
  );
  const vMm = new Prisma.Decimal(
    (params.verticalDecentrationMm ?? 0).toFixed(2),
  );

  const hCm = hMm.abs().div(new Prisma.Decimal('10'));
  const vCm = vMm.abs().div(new Prisma.Decimal('10'));

  const hPrism = hCm.mul(power.abs());
  const vPrism = vCm.mul(power.abs());

  // Convention: positive horizontalDecentrationMm = nasal (inward); negative = temporal (outward)
  let horizontalBase: 'BI' | 'BO' | 'NONE' = 'NONE';
  if (!hPrism.isZero()) {
    const isPlus = power.greaterThan(0);
    const isNasal = hMm.greaterThan(0);
    horizontalBase = (isPlus && isNasal) || (!isPlus && !isNasal) ? 'BI' : 'BO';
  }

  // Convention: positive verticalDecentrationMm = upward; negative = downward
  let verticalBase: 'BU' | 'BD' | 'NONE' = 'NONE';
  if (!vPrism.isZero()) {
    const isPlus = power.greaterThan(0);
    const isUp = vMm.greaterThan(0);
    verticalBase = (isPlus && isUp) || (!isPlus && !isUp) ? 'BU' : 'BD';
  }

  return {
    formulaKey: 'PRENTICE_RULE',
    formulaVersion: '1.0',
    formulaUsed: 'P = c * |F| where c = decentrationMm / 10 (cm)',
    signConvention:
      'Positive horizontal decentration = nasal (inward); positive vertical decentration = upward.',
    units: 'Prism Diopters (Δ), Millimetres (mm), Diopters (D)',
    isAssistanceOnly: true,
    disclaimer: CLINICAL_ASSISTANCE_DISCLAIMER,
    eye: params.eye,
    horizontal: {
      prismDiopters: d2(hPrism),
      baseDirection: horizontalBase,
    },
    vertical: {
      prismDiopters: d2(vPrism),
      baseDirection: verticalBase,
    },
  };
}

export function calculatePdAndFrameGeometry(params: {
  aMm: number;
  dblMm: number;
  monoPdRightMm?: number;
  monoPdLeftMm?: number;
  binocularPdMm?: number;
  fittingHeightRightMm?: number;
  fittingHeightLeftMm?: number;
  edMm?: number;
}) {
  const a = new Prisma.Decimal(params.aMm.toFixed(2));
  const dbl = new Prisma.Decimal(params.dblMm.toFixed(2));
  const framePd = a.add(dbl);
  const halfFramePd = framePd.div(new Prisma.Decimal('2'));

  if (
    params.monoPdRightMm === undefined &&
    params.monoPdLeftMm === undefined &&
    params.binocularPdMm === undefined
  ) {
    throw new BadRequestException(
      'At least monocular PD (OD/OS) or binocular PD is required',
    );
  }

  const rightPd =
    params.monoPdRightMm !== undefined
      ? new Prisma.Decimal(params.monoPdRightMm.toFixed(2))
      : null;
  const leftPd =
    params.monoPdLeftMm !== undefined
      ? new Prisma.Decimal(params.monoPdLeftMm.toFixed(2))
      : null;

  const rightDecentration = rightPd ? halfFramePd.sub(rightPd) : null;
  const leftDecentration = leftPd ? halfFramePd.sub(leftPd) : null;

  const minBlankSize =
    params.edMm !== undefined &&
    (rightDecentration !== null || leftDecentration !== null)
      ? new Prisma.Decimal(params.edMm.toFixed(2)).add(
          Prisma.Decimal.max(
            rightDecentration?.abs() ?? new Prisma.Decimal(0),
            leftDecentration?.abs() ?? new Prisma.Decimal(0),
          ).mul(new Prisma.Decimal('2')),
        )
      : null;

  return {
    formulaKey: 'FRAME_PD_DECENTRATION',
    formulaVersion: '1.0',
    formulaUsed:
      'FramePD = A + DBL; EyeDecentration = (FramePD / 2) - MonoPD; MinBlank = ED + 2 * max(|dec|)',
    units: 'Millimetres (mm)',
    isAssistanceOnly: true,
    disclaimer: CLINICAL_ASSISTANCE_DISCLAIMER,
    framePd: d2(framePd),
    halfFramePd: d2(halfFramePd),
    od: {
      monoPd: rightPd ? d2(rightPd) : null,
      horizontalDecentration: rightDecentration ? d2(rightDecentration) : null,
      fittingHeight:
        params.fittingHeightRightMm !== undefined
          ? params.fittingHeightRightMm.toFixed(2)
          : null,
    },
    os: {
      monoPd: leftPd ? d2(leftPd) : null,
      horizontalDecentration: leftDecentration ? d2(leftDecentration) : null,
      fittingHeight:
        params.fittingHeightLeftMm !== undefined
          ? params.fittingHeightLeftMm.toFixed(2)
          : null,
    },
    minimumLensBlankSizeMm: minBlankSize ? d2(minBlankSize) : null,
    missingMeasurements: [
      ...(rightPd === null ? ['monoPdRightMm'] : []),
      ...(leftPd === null ? ['monoPdLeftMm'] : []),
      ...(params.edMm === undefined ? ['edMm'] : []),
    ],
  };
}
