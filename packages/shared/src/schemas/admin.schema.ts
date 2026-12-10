import { z } from 'zod';

export const paginationQuerySchema = z.strictObject({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type PaginationQuery = z.infer<typeof paginationQuerySchema>;

export const eraseUserSchema = z.strictObject({
  reason: z.string().trim().min(1).max(1000),
});
export type EraseUserInput = z.infer<typeof eraseUserSchema>;
