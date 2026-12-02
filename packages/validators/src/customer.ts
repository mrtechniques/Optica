import { z } from 'zod';

export const CUSTOMER_CATEGORIES = [
  'REGULAR',
  'WALK_IN',
  'CORPORATE',
  'FAMILY',
  'VIP',
] as const;

export const CUSTOMER_STATUSES = ['ACTIVE', 'INACTIVE', 'MERGED'] as const;

export const CUSTOMER_GENDERS = [
  'MALE',
  'FEMALE',
  'OTHER',
  'PREFER_NOT_TO_SAY',
] as const;

export const CUSTOMER_SOURCES = [
  'WALK_IN',
  'REFERRAL',
  'GOOGLE',
  'SOCIAL_MEDIA',
  'CORPORATE',
  'CAMPAIGN',
  'CSV_IMPORT',
  'OTHER',
] as const;

export const CUSTOMER_ADDRESS_TYPES = ['HOME', 'OFFICE', 'OTHER'] as const;

export const CUSTOMER_CONTACT_TYPES = ['PHONE', 'EMAIL', 'WHATSAPP'] as const;

export const MARKETING_CONSENT_STATUSES = [
  'NOT_GIVEN',
  'OPTED_IN',
  'OPTED_OUT',
] as const;

export function normalizePhoneNumber(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return null;

  // Normalize Indian 10-digit mobile / landline or +91 / 0 prefixed mobile
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return digits.slice(1);
  }
  if (digits.length === 10) {
    return digits;
  }

  return hasPlus ? `+${digits}` : digits;
}

export function normalizeEmailAddress(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim().toLowerCase();
  return trimmed || null;
}

const optionalTrimmed = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .or(z.literal(''))
    .transform((v) => (v === '' ? undefined : v));

const phoneField = z
  .string()
  .trim()
  .max(30)
  .optional()
  .or(z.literal(''))
  .transform((v) => (v === '' ? undefined : v))
  .refine(
    (v) => {
      if (!v) return true;
      const digits = v.replace(/\D/g, '');
      return digits.length >= 7 && digits.length <= 15;
    },
    { message: 'Phone number must contain 7 to 15 digits' },
  );

const emailField = z
  .string()
  .trim()
  .toLowerCase()
  .email('Enter a valid email address')
  .max(320)
  .optional()
  .or(z.literal(''))
  .transform((v) => (v === '' ? undefined : v));

export const customerAddressSchema = z
  .object({
    addressType: z.enum(CUSTOMER_ADDRESS_TYPES).default('HOME'),
    addressLine1: z
      .string()
      .trim()
      .min(2, 'Address line 1 is required')
      .max(255),
    addressLine2: optionalTrimmed(255),
    city: z.string().trim().min(2, 'City is required').max(100),
    district: optionalTrimmed(100),
    state: optionalTrimmed(100),
    postalCode: optionalTrimmed(20),
    country: z.string().trim().min(2).max(80).default('India'),
    isDefault: z.boolean().default(false),
  })
  .superRefine((data, ctx) => {
    if (
      data.postalCode &&
      (data.country.toLowerCase() === 'india' ||
        data.country.toUpperCase() === 'IN') &&
      !/^\d{6}$/.test(data.postalCode)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['postalCode'],
        message: 'Indian PIN code must be 6 digits',
      });
    }
  });

export const customerConsentSchema = z.object({
  smsTransactional: z.boolean().default(true),
  emailTransactional: z.boolean().default(true),
  whatsappTransactional: z.boolean().default(true),
  smsMarketing: z.boolean().default(false),
  emailMarketing: z.boolean().default(false),
  whatsappMarketing: z.boolean().default(false),
  consentSource: optionalTrimmed(100),
  reason: optionalTrimmed(255),
});

export const createCustomerSchema = z.object({
  firstName: z
    .string()
    .trim()
    .min(1, 'First name is required')
    .max(120, 'First name must not exceed 120 characters'),
  lastName: optionalTrimmed(120),
  displayName: optionalTrimmed(240),
  primaryPhone: phoneField,
  secondaryPhone: phoneField,
  email: emailField,
  alternativeEmail: emailField,
  dateOfBirth: optionalTrimmed(20),
  gender: z.enum(CUSTOMER_GENDERS).optional(),
  category: z.enum(CUSTOMER_CATEGORIES).default('REGULAR'),
  customCategoryLabel: optionalTrimmed(80),
  source: optionalTrimmed(80),
  address: customerAddressSchema.optional(),
  initialNote: optionalTrimmed(2000),
  consents: customerConsentSchema.optional(),
  confirmDuplicate: z.boolean().optional(),
});

export const customerNoteSchema = z.object({
  content: z
    .string()
    .trim()
    .min(2, 'Note content is required')
    .max(2000, 'Note must not exceed 2000 characters'),
  isInternal: z.boolean().default(true),
});

export const customerTagSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Tag name must be at least 2 characters')
    .max(80),
  color: optionalTrimmed(20),
  description: optionalTrimmed(255),
});

export type CustomerAddressInput = z.infer<typeof customerAddressSchema>;
export type CustomerConsentInput = z.infer<typeof customerConsentSchema>;
export type CreateCustomerFormInput = z.infer<typeof createCustomerSchema>;
export type CustomerNoteInput = z.infer<typeof customerNoteSchema>;
export type CustomerTagInput = z.infer<typeof customerTagSchema>;
