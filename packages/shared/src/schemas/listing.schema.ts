import { z } from 'zod';
import { SERVICE_CATEGORIES } from '../states.js';

const categorySchema = z.enum(SERVICE_CATEGORIES);

export const createServiceSchema = z.strictObject({
  category: categorySchema,
  title: z.string().trim().min(3).max(120),
  description: z.string().trim().min(10).max(5000),
  priceMinor: z.number().int().positive().max(100_000_000),
  durationMinutes: z.number().int().min(15).max(720),
  photos: z.array(z.string().min(1).max(512)).max(10).optional(),
  isActive: z.boolean().optional(),
});
export type CreateServiceInput = z.infer<typeof createServiceSchema>;

export const updateServiceSchema = z
  .strictObject({
    category: categorySchema,
    title: z.string().trim().min(3).max(120),
    description: z.string().trim().min(10).max(5000),
    priceMinor: z.number().int().positive().max(100_000_000),
    durationMinutes: z.number().int().min(15).max(720),
    photos: z.array(z.string().min(1).max(512)).max(10),
    isActive: z.boolean(),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'At least one field is required' });
export type UpdateServiceInput = z.infer<typeof updateServiceSchema>;

export const serviceSearchQuerySchema = z.strictObject({
  category: categorySchema.optional(),
  q: z.string().trim().max(120).optional(),
  minPrice: z.coerce.number().int().min(0).optional(),
  maxPrice: z.coerce.number().int().min(0).optional(),
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
  radiusKm: z.coerce.number().min(1).max(500).optional(),
  minRating: z.coerce.number().min(0).max(5).optional(),
  sort: z.enum(['recommended', 'price_asc', 'price_desc', 'rating', 'distance']).default('recommended'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type ServiceSearchQuery = z.infer<typeof serviceSearchQuerySchema>;

export const createReviewSchema = z.strictObject({
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().max(2000).optional(),
});
export type CreateReviewInput = z.infer<typeof createReviewSchema>;
