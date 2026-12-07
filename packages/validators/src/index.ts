import { z } from 'zod';

export const uuidSchema = z.string().uuid('Must be a valid UUID');

export const emailSchema = z.string().trim().toLowerCase().email('Invalid email address');

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type PaginationQueryInput = z.infer<typeof paginationQuerySchema>;

export * from './auth';
export * from './organization';
export * from './branch';
export * from './role';
export * from './customer';
export * from './product-inventory';
export * from './procurement';
export * from './sales';
export * from './clinic';
export * from './spectacle-orders';
export * from './accounting';
export * from './notifications';
export * from './analytics';
export * from './platform';
