import nodemailer, { type Transporter } from 'nodemailer';
import { env } from '../config/env.js';

let cachedTransporter: Transporter | null = null;

function getTransporter(): Transporter {
  if (!cachedTransporter) {
    cachedTransporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: false,
      ...(env.SMTP_USER && env.SMTP_PASS
        ? { auth: { user: env.SMTP_USER, pass: env.SMTP_PASS } }
        : {}),
    });
  }
  return cachedTransporter;
}

export interface SendEmailInput {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

/** Sends an email through the configured SMTP transport (Mailpit in dev/test). */
export async function sendEmail(input: SendEmailInput): Promise<void> {
  const transporter = getTransporter();
  await transporter.sendMail({
    from: env.EMAIL_FROM,
    to: input.to,
    subject: input.subject,
    text: input.text,
    html: input.html,
  });
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/** Sends the account email verification message containing the single-use token link. */
export async function sendVerificationEmail(params: {
  to: string;
  fullName: string;
  token: string;
}): Promise<void> {
  const verifyUrl = `${env.APP_URL}/verify-email?token=${encodeURIComponent(params.token)}`;
  const safeName = escapeHtml(params.fullName);
  await sendEmail({
    to: params.to,
    subject: 'Verify your HandyLink email address',
    text: `Hi ${params.fullName},\n\nPlease verify your email address by visiting:\n${verifyUrl}\n\nThis link expires in 24 hours.`,
    html: `<p>Hi ${safeName},</p><p>Please verify your email address by clicking <a href="${verifyUrl}">Verify Email</a>.</p><p>Or open: ${verifyUrl}</p><p>This link expires in 24 hours.</p>`,
  });
}

/** Sends the password reset email containing the single-use token link. */
export async function sendPasswordResetEmail(params: {
  to: string;
  fullName: string;
  token: string;
}): Promise<void> {
  const resetUrl = `${env.APP_URL}/reset-password?token=${encodeURIComponent(params.token)}`;
  const safeName = escapeHtml(params.fullName);
  await sendEmail({
    to: params.to,
    subject: 'Reset your HandyLink password',
    text: `Hi ${params.fullName},\n\nYou requested a password reset. Open the link below within 1 hour:\n${resetUrl}\n\nIf you did not request this, you can safely ignore this email.`,
    html: `<p>Hi ${safeName},</p><p>Reset your password by clicking <a href="${resetUrl}">Reset Password</a>.</p><p>Or open: ${resetUrl}</p><p>This link expires in 1 hour.</p>`,
  });
}
