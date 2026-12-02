import { z } from 'zod';

export const ROLE_SCOPES = ['ORGANIZATION', 'BRANCH'] as const;

export const roleFormSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .min(2, 'Role code must be at least 2 characters')
    .max(80)
    .regex(/^[A-Z0-9_]+$/, 'Role code must use uppercase letters, numbers, and underscores'),
  name: z
    .string()
    .trim()
    .min(2, 'Role name must be at least 2 characters')
    .max(120),
  description: z
    .string()
    .trim()
    .max(500)
    .optional()
    .or(z.literal(''))
    .transform((v) => (v === '' ? undefined : v)),
  scope: z.enum(ROLE_SCOPES).default('BRANCH'),
  permissionKeys: z
    .array(z.string().min(1))
    .min(1, 'Select at least one permission for the role'),
});

export const updateUserProfileSchema = z.object({
  firstName: z.string().trim().min(1, 'First name is required').max(100),
  lastName: z.string().trim().min(1, 'Last name is required').max(100),
  phone: z
    .string()
    .trim()
    .max(30)
    .optional()
    .or(z.literal(''))
    .transform((v) => (v === '' ? undefined : v)),
  defaultBranchId: z
    .string()
    .uuid()
    .optional()
    .or(z.literal(''))
    .transform((v) => (v === '' ? undefined : v)),
});

export const suspendUserSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(3, 'Provide a brief suspension reason')
    .max(500),
});

export type RoleFormInput = z.infer<typeof roleFormSchema>;
export type UpdateUserProfileInput = z.infer<typeof updateUserProfileSchema>;
export type SuspendUserInput = z.infer<typeof suspendUserSchema>;
