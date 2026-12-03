import { z } from 'zod';

export const PRODUCT_TYPES = [
  'SPECTACLE_FRAME',
  'OPHTHALMIC_LENS',
  'CONTACT_LENS',
  'SUNGLASSES',
  'READING_GLASSES',
  'ACCESSORY',
  'OPTICAL_CARE',
  'OTHER',
] as const;

export const INVENTORY_UNITS = [
  'PIECE',
  'PAIR',
  'BOX',
  'BOTTLE',
  'PACK',
  'UNIT',
] as const;

export const TAX_CATEGORIES = [
  'TAXABLE_GST',
  'EXEMPT',
  'ZERO_RATED',
  'NON_GST',
] as const;

export const MOVEMENT_TYPES = [
  'OPENING_STOCK',
  'PURCHASE_RECEIPT',
  'PURCHASE_RETURN',
  'SALE',
  'SALE_RETURN',
  'STOCK_ADJUSTMENT',
  'TRANSFER_OUT',
  'TRANSFER_IN',
  'DAMAGE',
  'EXPIRY',
  'WRITE_OFF',
] as const;

export const ADJUSTMENT_TYPES = [
  'INCREASE',
  'DECREASE',
  'DAMAGE',
  'EXPIRY',
  'CORRECTION',
  'OPENING_STOCK',
] as const;

export const TRANSFER_STATUSES = [
  'DRAFT',
  'PENDING_APPROVAL',
  'APPROVED',
  'DISPATCHED',
  'PARTIALLY_RECEIVED',
  'RECEIVED',
  'CANCELLED',
] as const;

export const BATCH_STATUSES = [
  'ACTIVE',
  'EXPIRING_SOON',
  'EXPIRED',
  'DEPLETED',
] as const;

export const DEFAULT_OPTICAL_CATEGORIES = [
  {
    code: 'SPECTACLES',
    name: 'Spectacles',
    productType: 'SPECTACLE_FRAME' as const,
    children: [
      { code: 'SPEC-FULL-RIM', name: 'Full-Rim Frames', productType: 'SPECTACLE_FRAME' as const },
      { code: 'SPEC-HALF-RIM', name: 'Half-Rim Frames', productType: 'SPECTACLE_FRAME' as const },
      { code: 'SPEC-RIMLESS', name: 'Rimless Frames', productType: 'SPECTACLE_FRAME' as const },
      { code: 'SPEC-KIDS', name: "Kids' Frames", productType: 'SPECTACLE_FRAME' as const },
      { code: 'SPEC-SPORTS', name: 'Sports Frames', productType: 'SPECTACLE_FRAME' as const },
      { code: 'SPEC-READING', name: 'Reading Glasses', productType: 'READING_GLASSES' as const },
    ],
  },
  {
    code: 'OPHTHALMIC_LENSES',
    name: 'Ophthalmic Lenses',
    productType: 'OPHTHALMIC_LENS' as const,
    children: [
      { code: 'LENS-SV', name: 'Single Vision', productType: 'OPHTHALMIC_LENS' as const },
      { code: 'LENS-BIFOCAL', name: 'Bifocal', productType: 'OPHTHALMIC_LENS' as const },
      { code: 'LENS-PROG', name: 'Progressive', productType: 'OPHTHALMIC_LENS' as const },
      { code: 'LENS-OFFICE', name: 'Office Lenses', productType: 'OPHTHALMIC_LENS' as const },
      { code: 'LENS-PHOTO', name: 'Photochromic Lenses', productType: 'OPHTHALMIC_LENS' as const },
      { code: 'LENS-BLUE', name: 'Blue-Light-Filter Lenses', productType: 'OPHTHALMIC_LENS' as const },
      { code: 'LENS-HI', name: 'High-Index Lenses', productType: 'OPHTHALMIC_LENS' as const },
      { code: 'LENS-SPEC', name: 'Specialty Lenses', productType: 'OPHTHALMIC_LENS' as const },
    ],
  },
  {
    code: 'CONTACT_LENSES',
    name: 'Contact Lenses',
    productType: 'CONTACT_LENS' as const,
    children: [
      { code: 'CL-DAILY', name: 'Daily Disposable', productType: 'CONTACT_LENS' as const },
      { code: 'CL-MONTHLY', name: 'Monthly Disposable', productType: 'CONTACT_LENS' as const },
      { code: 'CL-QUARTERLY', name: 'Quarterly & Other Replacement', productType: 'CONTACT_LENS' as const },
      { code: 'CL-TORIC', name: 'Toric Lenses', productType: 'CONTACT_LENS' as const },
      { code: 'CL-MULTI', name: 'Multifocal Lenses', productType: 'CONTACT_LENS' as const },
      { code: 'CL-COLOR', name: 'Coloured Contact Lenses', productType: 'CONTACT_LENS' as const },
    ],
  },
  {
    code: 'SUNGLASSES',
    name: 'Sunglasses',
    productType: 'SUNGLASSES' as const,
    children: [
      { code: 'SUN-POL', name: 'Polarized Sunglasses', productType: 'SUNGLASSES' as const },
      { code: 'SUN-NONPOL', name: 'Non-Polarized Sunglasses', productType: 'SUNGLASSES' as const },
      { code: 'SUN-RX', name: 'Prescription Sunglasses', productType: 'SUNGLASSES' as const },
      { code: 'SUN-KIDS', name: "Kids' Sunglasses", productType: 'SUNGLASSES' as const },
    ],
  },
  {
    code: 'ACCESSORIES',
    name: 'Accessories & Care',
    productType: 'ACCESSORY' as const,
    children: [
      { code: 'ACC-CASES', name: 'Cases', productType: 'ACCESSORY' as const },
      { code: 'ACC-CLOTH', name: 'Cleaning Cloths', productType: 'ACCESSORY' as const },
      { code: 'ACC-SOL', name: 'Cleaning Solutions', productType: 'OPTICAL_CARE' as const },
      { code: 'ACC-CHAINS', name: 'Chains & Cords', productType: 'ACCESSORY' as const },
      { code: 'ACC-NOSEPADS', name: 'Nose Pads', productType: 'ACCESSORY' as const },
      { code: 'ACC-SCREWS', name: 'Screws & Hardware', productType: 'ACCESSORY' as const },
      { code: 'ACC-OTHER', name: 'Other Optical Accessories', productType: 'ACCESSORY' as const },
    ],
  },
] as const;

const optStr = (max = 120) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .or(z.literal(''))
    .transform((v) => (v === '' ? undefined : v));

const posNum = (max = 500) =>
  z.coerce.number().finite().positive().max(max).optional();

export const spectacleFrameSpecsSchema = z
  .object({
    frameType: optStr(80),
    frameMaterial: optStr(80),
    frameShape: optStr(80),
    frameColor: optStr(80),
    genderCategory: optStr(60),
    bridgeWidthMm: posNum(50),
    lensWidthMm: posNum(120),
    templeLengthMm: posNum(220),
    frameSize: optStr(60),
    rimType: optStr(60),
    nosePadType: optStr(60),
  })
  .strict();

export const ophthalmicLensSpecsSchema = z
  .object({
    lensDesign: optStr(80),
    lensMaterial: optStr(80),
    refractiveIndex: optStr(40),
    lensCoating: optStr(120),
    uvProtection: z.boolean().optional(),
    blueLightFilter: z.boolean().optional(),
    photochromic: z.boolean().optional(),
    tint: optStr(80),
    diameterMm: posNum(150),
    thicknessCategory: optStr(60),
    powerRange: optStr(120),
    additionPowerRange: optStr(80),
    corridorLengthMm: posNum(50),
  })
  .strict();

export const contactLensSpecsSchema = z
  .object({
    lensType: optStr(80),
    material: optStr(80),
    replacementSchedule: optStr(80),
    waterContentPercent: z.coerce.number().finite().min(1).max(99).optional(),
    baseCurveMm: posNum(20),
    diameterMm: posNum(30),
    powerRange: optStr(120),
    cylinderRange: optStr(120),
    axisAvailability: optStr(120),
    additionPowerRange: optStr(80),
    color: optStr(80),
    packSize: optStr(60),
    unitsPerPack: z.coerce.number().int().positive().max(1000).optional(),
  })
  .strict();

export const sunglassesSpecsSchema = z
  .object({
    frameMaterial: optStr(80),
    lensMaterial: optStr(80),
    lensColor: optStr(80),
    uvProtection: optStr(80),
    polarized: z.boolean().optional(),
    frameSize: optStr(60),
    frameShape: optStr(80),
    frameColor: optStr(80),
    genderCategory: optStr(60),
  })
  .strict();

export const accessorySpecsSchema = z
  .object({
    subType: optStr(80),
    material: optStr(80),
    color: optStr(80),
    size: optStr(60),
    packQuantity: z.coerce.number().int().positive().max(10000).optional(),
    volumeMl: posNum(10000),
  })
  .strict();

export function validateProductSpecifications(
  productType: (typeof PRODUCT_TYPES)[number],
  specs?: Record<string, unknown> | null,
): Record<string, unknown> {
  if (!specs || Object.keys(specs).length === 0) {
    return {};
  }

  let parsed;
  switch (productType) {
    case 'SPECTACLE_FRAME':
    case 'READING_GLASSES':
      parsed = spectacleFrameSpecsSchema.safeParse(specs);
      break;
    case 'OPHTHALMIC_LENS':
      parsed = ophthalmicLensSpecsSchema.safeParse(specs);
      break;
    case 'CONTACT_LENS':
      parsed = contactLensSpecsSchema.safeParse(specs);
      break;
    case 'SUNGLASSES':
      parsed = sunglassesSpecsSchema.safeParse(specs);
      break;
    case 'ACCESSORY':
    case 'OPTICAL_CARE':
      parsed = accessorySpecsSchema.safeParse(specs);
      break;
    case 'OTHER':
    default:
      return specs;
  }

  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new Error(
      `Invalid ${productType} specification (${issue.path.join('.') || 'specifications'}): ${issue.message}`,
    );
  }

  return Object.fromEntries(
    Object.entries(parsed.data).filter(([, val]) => val !== undefined),
  );
}

export const decimalStringSchema = z
  .union([z.string().trim(), z.number()])
  .transform((v) => String(v).trim())
  .refine((v) => /^\d+(\.\d{1,3})?$/.test(v), {
    message: 'Must be a valid non-negative decimal number',
  });
