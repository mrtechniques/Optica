import { z } from 'zod';
import { GSTIN_REGEX } from './organization';

export const BRANCH_TYPES = [
  'RETAIL',
  'CLINIC',
  'RETAIL_AND_CLINIC',
  'WAREHOUSE_LAB',
] as const;

const optionalBranchText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .or(z.literal(''))
    .transform((v) => (v === '' ? undefined : v));

export const branchFormSchema = z
  .object({
    code: z
      .string()
      .trim()
      .toUpperCase()
      .min(2, 'Branch code must be at least 2 characters')
      .max(40, 'Branch code must not exceed 40 characters'),
    name: z
      .string()
      .trim()
      .min(2, 'Branch name must be at least 2 characters')
      .max(200),
    branchType: z.enum(BRANCH_TYPES).default('RETAIL_AND_CLINIC'),
    contactPerson: optionalBranchText(120),
    phone: optionalBranchText(30),
    email: z
      .string()
      .trim()
      .toLowerCase()
      .email('Enter a valid email address')
      .max(320)
      .optional()
      .or(z.literal(''))
      .transform((v) => (v === '' ? undefined : v)),
    addressLine1: optionalBranchText(255),
    addressLine2: optionalBranchText(255),
    city: optionalBranchText(100),
    state: optionalBranchText(100),
    postalCode: optionalBranchText(20),
    gstin: z
      .string()
      .trim()
      .toUpperCase()
      .optional()
      .or(z.literal(''))
      .transform((v) => (v === '' ? undefined : v)),
    openingDate: z
      .string()
      .trim()
      .optional()
      .or(z.literal(''))
      .transform((v) => (v === '' ? undefined : v)),
    managerId: z
      .string()
      .uuid('Must be a valid manager UUID')
      .optional()
      .or(z.literal(''))
      .transform((v) => (v === '' ? undefined : v)),
    isHeadquarters: z.boolean().default(false),
  })
  .superRefine((data, ctx) => {
    if (data.gstin && !GSTIN_REGEX.test(data.gstin)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['gstin'],
        message: 'Enter a valid 15-character GSTIN',
      });
    }
  });

export type BranchFormInput = z.infer<typeof branchFormSchema>;
