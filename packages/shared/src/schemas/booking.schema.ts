import { z } from 'zod';
import { timezoneSchema } from './auth.schema.js';

export const createBookingSchema = z.strictObject({
  serviceId: z.uuid(),
  startsAtUtc: z.iso.datetime(),
  customerTimezone: timezoneSchema,
  tosVersion: z.string().min(1).max(32),
});
export type CreateBookingInput = z.infer<typeof createBookingSchema>;

export const rescheduleBookingSchema = z.strictObject({
  startsAtUtc: z.iso.datetime(),
});
export type RescheduleBookingInput = z.infer<typeof rescheduleBookingSchema>;

export const manualProofSchema = z.strictObject({
  manualBankRef: z.string().trim().min(3).max(120),
});
export type ManualProofInput = z.infer<typeof manualProofSchema>;

export const manualPaymentRejectSchema = z.strictObject({
  reason: z.string().trim().min(1).max(1000),
});
export type ManualPaymentRejectInput = z.infer<typeof manualPaymentRejectSchema>;
