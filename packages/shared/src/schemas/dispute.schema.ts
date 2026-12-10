import { z } from 'zod';
import { DISPUTE_RESOLUTIONS } from '../states.js';

export const openDisputeSchema = z.strictObject({
  reason: z.string().trim().min(10).max(2000),
});
export type OpenDisputeInput = z.infer<typeof openDisputeSchema>;

export const resolveDisputeSchema = z
  .strictObject({
    resolution: z.enum(DISPUTE_RESOLUTIONS),
    refundAmountMinor: z.number().int().positive().optional(),
    releaseAmountMinor: z.number().int().positive().optional(),
    resolutionNotes: z.string().trim().min(1).max(2000),
  })
  .superRefine((v, ctx) => {
    if (v.resolution === 'split') {
      if (v.refundAmountMinor === undefined) {
        ctx.addIssue({ code: 'custom', path: ['refundAmountMinor'], message: 'Required for split' });
      }
      if (v.releaseAmountMinor === undefined) {
        ctx.addIssue({ code: 'custom', path: ['releaseAmountMinor'], message: 'Required for split' });
      }
    }
  });
export type ResolveDisputeInput = z.infer<typeof resolveDisputeSchema>;

export const disputeWriteoffSchema = z.strictObject({
  amountMinor: z.number().int().positive(),
  notes: z.string().trim().min(1).max(2000),
});
export type DisputeWriteoffInput = z.infer<typeof disputeWriteoffSchema>;
