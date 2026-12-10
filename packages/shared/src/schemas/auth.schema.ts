import { IANAZone } from 'luxon';
import { z } from 'zod';

export const timezoneSchema = z
  .string()
  .min(1)
  .refine((tz) => IANAZone.isValidZone(tz), { message: 'Invalid IANA timezone' });

const emailSchema = z.string().trim().toLowerCase().pipe(z.email().max(254));
const passwordSchema = z.string().min(8).max(128);

export const registerSchema = z.strictObject({
  email: emailSchema,
  password: passwordSchema,
  fullName: z.string().trim().min(1).max(120),
  role: z.enum(['customer', 'provider']),
  timezone: timezoneSchema.default('UTC'),
  isAdultConfirmed: z.literal(true),
  tosVersion: z.string().min(1).max(32),
  privacyVersion: z.string().min(1).max(32),
});
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.strictObject({
  email: emailSchema,
  password: z.string().min(1).max(128),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const verifyEmailSchema = z.strictObject({ token: z.string().min(1).max(512) });
export type VerifyEmailInput = z.infer<typeof verifyEmailSchema>;

export const forgotPasswordSchema = z.strictObject({ email: emailSchema });
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;

export const resetPasswordSchema = z.strictObject({
  token: z.string().min(1).max(512),
  password: passwordSchema,
});
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
