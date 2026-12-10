import { z } from 'zod';

export const disbursePayoutSchema = z.strictObject({
  providerId: z.uuid(),
  amountMinor: z.number().int().positive().optional(),
  manualRef: z.string().trim().min(1).max(255).optional(),
});
export type DisbursePayoutInput = z.infer<typeof disbursePayoutSchema>;
