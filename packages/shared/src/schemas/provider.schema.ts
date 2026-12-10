import { z } from 'zod';

export const cancellationPolicySchema = z
  .strictObject({
    fullRefundHours: z.number().int().min(0).max(24 * 30),
    partialRefundHours: z.number().int().min(0).max(24 * 30),
    partialRefundBps: z.number().int().min(0).max(10_000),
  })
  .refine((p) => p.fullRefundHours >= p.partialRefundHours, {
    message: 'fullRefundHours must be >= partialRefundHours',
    path: ['fullRefundHours'],
  });
export type CancellationPolicyInput = z.infer<typeof cancellationPolicySchema>;

const weeklySlotSchema = z
  .strictObject({
    dayOfWeek: z.number().int().min(0).max(6),
    startMinute: z.number().int().min(0).max(1439),
    endMinute: z.number().int().min(1).max(1440),
  })
  .refine((s) => s.endMinute > s.startMinute, {
    message: 'endMinute must be greater than startMinute',
    path: ['endMinute'],
  });

export const weeklyAvailabilitySchema = z.array(weeklySlotSchema).max(100);
export type WeeklyAvailabilityInput = z.infer<typeof weeklyAvailabilitySchema>;

export const availabilityExceptionSchema = z
  .strictObject({
    startsAtUtc: z.iso.datetime(),
    endsAtUtc: z.iso.datetime(),
    reason: z.string().max(255).optional(),
  })
  .refine((e) => Date.parse(e.endsAtUtc) > Date.parse(e.startsAtUtc), {
    message: 'endsAtUtc must be after startsAtUtc',
    path: ['endsAtUtc'],
  });
export type AvailabilityExceptionInput = z.infer<typeof availabilityExceptionSchema>;

export const providerProfileUpdateSchema = z.strictObject({
  bio: z.string().trim().max(2000).optional(),
  cityLabel: z.string().trim().min(1).max(120).optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  serviceRadiusKm: z.number().int().min(1).max(500).optional(),
  cancellationPolicy: cancellationPolicySchema.optional(),
});
export type ProviderProfileUpdateInput = z.infer<typeof providerProfileUpdateSchema>;

export const kycDecisionSchema = z
  .strictObject({
    decision: z.enum(['approved', 'rejected']),
    rejectionReason: z.string().trim().min(3).max(2000).optional(),
  })
  .superRefine((value, ctx) => {
    if (value.decision === 'rejected' && !value.rejectionReason) {
      ctx.addIssue({
        code: 'custom',
        path: ['rejectionReason'],
        message: 'rejectionReason is required when the decision is rejected',
      });
    }
  });
export type KycDecisionInput = z.infer<typeof kycDecisionSchema>;
