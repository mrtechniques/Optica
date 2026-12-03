import { z } from 'zod';

export const GSTIN_REGEX =
  /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
export const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;

export const ORGANIZATION_BUSINESS_TYPES = [
  'OPTICAL_RETAIL',
  'OPTICAL_CLINIC',
  'RETAIL_AND_CLINIC',
  'OPTICAL_CHAIN',
] as const;

export const ORGANIZATION_STATUSES = ['ACTIVE', 'INACTIVE', 'SUSPENDED'] as const;

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .or(z.literal(''))
    .transform((v) => (v === '' ? undefined : v));

export const updateOrganizationSchema = z
  .object({
    name: z.string().trim().min(2, 'Display name is required').max(200),
    legalName: optionalText(250),
    code: z
      .string()
      .trim()
      .toUpperCase()
      .max(40)
      .regex(/^[A-Z0-9_-]*$/, 'Code may contain only letters, numbers, - and _')
      .optional()
      .or(z.literal(''))
      .transform((v) => (v === '' ? undefined : v)),
    businessType: optionalText(80),
    contactEmail: z
      .string()
      .trim()
      .toLowerCase()
      .email('Enter a valid contact email')
      .max(320)
      .optional()
      .or(z.literal(''))
      .transform((v) => (v === '' ? undefined : v)),
    contactPhone: optionalText(30),
    website: z
      .string()
      .trim()
      .url('Enter a valid URL (e.g. https://example.com)')
      .max(255)
      .optional()
      .or(z.literal(''))
      .transform((v) => (v === '' ? undefined : v)),
    addressLine1: optionalText(255),
    addressLine2: optionalText(255),
    city: optionalText(100),
    state: optionalText(100),
    postalCode: optionalText(20),
    countryCode: z
      .string()
      .trim()
      .toUpperCase()
      .length(2, 'Country code must be 2 letters (e.g. IN)')
      .default('IN'),
    currencyCode: z
      .string()
      .trim()
      .toUpperCase()
      .length(3, 'Currency code must be 3 letters (e.g. INR)')
      .default('INR'),
    timezone: z.string().trim().min(2).max(64).default('Asia/Kolkata'),
    financialYearStartMonth: z.coerce.number().int().min(1).max(12).default(4),
    isGstRegistered: z.boolean().default(false),
    gstin: z
      .string()
      .trim()
      .toUpperCase()
      .optional()
      .or(z.literal(''))
      .transform((v) => (v === '' ? undefined : v)),
    pan: z
      .string()
      .trim()
      .toUpperCase()
      .optional()
      .or(z.literal(''))
      .transform((v) => (v === '' ? undefined : v)),
    registrationNumber: optionalText(100),
    logoUrl: z
      .string()
      .trim()
      .url('Enter a valid logo URL')
      .max(500)
      .optional()
      .or(z.literal(''))
      .transform((v) => (v === '' ? undefined : v)),
    defaultBranchId: z
      .string()
      .uuid('Must be a valid branch UUID')
      .optional()
      .or(z.literal(''))
      .transform((v) => (v === '' ? undefined : v)),
    allowPoSelfApproval: z.boolean().optional(),
    status: z.enum(ORGANIZATION_STATUSES).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.isGstRegistered && !data.gstin) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['gstin'],
        message: 'GSTIN is required when GST registration is enabled',
      });
    }
    if (data.gstin && !GSTIN_REGEX.test(data.gstin)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['gstin'],
        message: 'Enter a valid 15-character GSTIN (e.g. 29ABCDE1234F1Z5)',
      });
    }
    if (data.pan && !PAN_REGEX.test(data.pan)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['pan'],
        message: 'Enter a valid 10-character PAN (e.g. ABCDE1234F)',
      });
    }
  });

export type UpdateOrganizationInput = z.infer<typeof updateOrganizationSchema>;
