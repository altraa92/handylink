import {
  disputeWriteoffSchema,
  openDisputeSchema,
  resolveDisputeSchema,
  type DisputeStatus,
  type DisputeWriteoffInput,
  type ResolveDisputeInput,
  type UserRole,
} from '@handylink/shared';
import { and, desc, eq, isNotNull } from 'drizzle-orm';
import { db, withTransaction, type Tx } from '../../db/index.js';
import {
  bookings,
  disputeEvidence,
  disputes,
  payouts,
  users,
} from '../../db/schema/index.js';
import { writeAuditLog, type DbExecutor } from '../../lib/audit.js';
import { AppError } from '../../lib/errors.js';
import { uploadPrivateFile } from '../../lib/s3.js';
import {
  getProviderPayableBalanceMinor,
  postDisputeWriteoff,
  postEscrowRelease,
  postPostReleaseDisputeRefund,
  postPreReleaseFullRefund,
  postPreReleasePartialRefundAndRelease,
  postTransferReversalRecovery,
} from '../ledger/ledger.service.js';
import { createNotification } from '../notifications/notifications.service.js';
import { getPaymentProvider, type PaymentProvider } from '../payments/index.js';

export type BookingRow = typeof bookings.$inferSelect;
export type DisputeRow = typeof disputes.$inferSelect;
export type DisputeEvidenceRow = typeof disputeEvidence.$inferSelect;

const DISPUTE_WINDOW_MS = 14 * 24 * 60 * 60 * 1000;

export interface ResolveDisputeOptions {
  paymentProvider?: PaymentProvider;
}

export interface ResolveDisputeResult {
  dispute: DisputeRow;
  reversedMinor: number;
}

export interface OpenDisputeResult {
  dispute: DisputeRow;
}

export interface UploadDisputeEvidenceInput {
  fileBuffer: Buffer;
  description?: string;
}

export interface UploadDisputeEvidenceResult {
  evidence: DisputeEvidenceRow;
}

export interface GetDisputeResult {
  dispute: DisputeRow;
  evidence: DisputeEvidenceRow[];
  booking: BookingRow;
}

export interface DisputeWriteoffResult {
  dispute: DisputeRow;
  writtenOffMinor: number;
}

function extractPgCode(err: unknown): string | undefined {
  let current: unknown = err;
  for (let depth = 0; depth < 4 && typeof current === 'object' && current !== null; depth += 1) {
    if ('code' in current) {
      const c = (current as { code: unknown }).code;
      if (typeof c === 'string') return c;
    }
    current = 'cause' in current ? (current as { cause: unknown }).cause : null;
  }
  return undefined;
}

async function getUserEmail(executor: DbExecutor, userId: string): Promise<string | undefined> {
  const [row] = await executor
    .select({ email: users.email })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  return row?.email;
}

async function lockBookingForUpdate(tx: Tx, bookingId: string): Promise<BookingRow> {
  const [booking] = await tx
    .select()
    .from(bookings)
    .where(eq(bookings.id, bookingId))
    .for('update')
    .limit(1);
  if (!booking) {
    throw new AppError(404, 'NOT_FOUND', 'Booking not found');
  }
  return booking;
}

async function lockDisputeForUpdate(tx: Tx, disputeId: string): Promise<DisputeRow> {
  const [dispute] = await tx
    .select()
    .from(disputes)
    .where(eq(disputes.id, disputeId))
    .for('update')
    .limit(1);
  if (!dispute) {
    throw new AppError(404, 'NOT_FOUND', 'Dispute not found');
  }
  return dispute;
}

async function findDispute(disputeId: string): Promise<DisputeRow> {
  const [dispute] = await db.select().from(disputes).where(eq(disputes.id, disputeId)).limit(1);
  if (!dispute) {
    throw new AppError(404, 'NOT_FOUND', 'Dispute not found');
  }
  return dispute;
}

async function findBooking(bookingId: string): Promise<BookingRow> {
  const [booking] = await db.select().from(bookings).where(eq(bookings.id, bookingId)).limit(1);
  if (!booking) {
    throw new AppError(404, 'NOT_FOUND', 'Booking not found');
  }
  return booking;
}

function assertDisputeParticipant(booking: BookingRow, userId: string, userRole: UserRole): void {
  if (userRole === 'admin') return;
  if (booking.customerId !== userId && booking.providerId !== userId) {
    throw new AppError(403, 'FORBIDDEN', 'You do not have access to this dispute');
  }
}

/**
 * Opens a dispute for a booking either before escrow release (`confirmed` /
 * `in_progress`, moving the booking to `disputed`) or within the 14-day
 * post-release window (booking stays `completed`). Serialises against the
 * auto-release sweeper with a `FOR UPDATE` lock on the booking.
 */
export async function openDispute(
  bookingId: string,
  userId: string,
  input: { reason: string },
  ipHash?: string,
): Promise<OpenDisputeResult> {
  const parsed = openDisputeSchema.parse(input);

  return withTransaction(async (tx) => {
    const booking = await lockBookingForUpdate(tx, bookingId);

    if (booking.customerId !== userId && booking.providerId !== userId) {
      throw new AppError(403, 'FORBIDDEN', 'Not authorized to open a dispute for this booking');
    }

    const now = new Date();
    let openedAfterRelease: boolean;

    if (booking.status === 'confirmed' || booking.status === 'in_progress') {
      openedAfterRelease = false;
      await tx
        .update(bookings)
        .set({ status: 'disputed', updatedAt: now })
        .where(eq(bookings.id, booking.id));
    } else if (booking.status === 'completed') {
      if (!booking.fundsReleasedAt) {
        throw new AppError(
          400,
          'INVALID_STATE_TRANSITION',
          'Booking has no recorded escrow release timestamp',
        );
      }
      if (now.getTime() - booking.fundsReleasedAt.getTime() > DISPUTE_WINDOW_MS) {
        throw new AppError(
          400,
          'INVALID_STATE_TRANSITION',
          'The 14-day post-release dispute window has expired',
        );
      }
      openedAfterRelease = true;
    } else {
      throw new AppError(
        409,
        'INVALID_STATE_TRANSITION',
        `Cannot open a dispute from booking status: ${booking.status}`,
      );
    }

    let dispute: DisputeRow;
    try {
      [dispute] = await tx
        .insert(disputes)
        .values({
          bookingId: booking.id,
          openedByUserId: userId,
          openedAfterRelease,
          reason: parsed.reason,
          status: 'open',
        })
        .returning();
    } catch (err) {
      if (extractPgCode(err) === '23505') {
        throw new AppError(409, 'DUPLICATE_RESOURCE', 'A dispute already exists for this booking');
      }
      throw err;
    }

    await writeAuditLog(tx, {
      actorUserId: userId,
      action: 'dispute.opened',
      targetType: 'dispute',
      targetId: dispute.id,
      metadata: {
        bookingId: booking.id,
        openedAfterRelease,
        reason: parsed.reason,
      },
      ipHash: ipHash ?? null,
    });

    const otherUserId = userId === booking.customerId ? booking.providerId : booking.customerId;
    const otherEmail = await getUserEmail(tx, otherUserId);
    await createNotification(tx, {
      userId: otherUserId,
      type: 'dispute.opened',
      title: 'Dispute Opened',
      body: `A dispute has been opened for booking ${booking.bookingCode}.`,
      metadata: { disputeId: dispute.id, bookingId: booking.id },
      sendEmailTo: otherEmail,
    });

    return { dispute };
  });
}

/**
 * Uploads a magic-byte-validated evidence file to the private bucket. SVG,
 * HTML, scripts and executables are rejected by `uploadPrivateFile`; images are
 * limited to 5MB and PDFs to 10MB. Only dispute participants and admins may
 * attach evidence, and resolved disputes are immutable.
 */
export async function uploadDisputeEvidence(
  disputeId: string,
  userId: string,
  userRole: UserRole,
  input: UploadDisputeEvidenceInput,
): Promise<UploadDisputeEvidenceResult> {
  const dispute = await findDispute(disputeId);
  const booking = await findBooking(dispute.bookingId);

  assertDisputeParticipant(booking, userId, userRole);

  if (dispute.status === 'resolved') {
    throw new AppError(409, 'INVALID_STATE_TRANSITION', 'Cannot add evidence to a resolved dispute');
  }

  const { key, mimeType } = await uploadPrivateFile(input.fileBuffer, `disputes/${disputeId}`, {
    allowPdf: true,
  });

  const [evidence] = await db
    .insert(disputeEvidence)
    .values({
      disputeId,
      uploadedByUserId: userId,
      fileS3Key: key,
      mimeType,
      description: input.description ?? null,
    })
    .returning();

  return { evidence };
}

/**
 * Returns a dispute with its evidence and booking, enforcing participant/admin
 * access (anti-IDOR).
 */
export async function getDisputeById(
  disputeId: string,
  userId: string,
  userRole: UserRole,
): Promise<GetDisputeResult> {
  const dispute = await findDispute(disputeId);
  const booking = await findBooking(dispute.bookingId);

  assertDisputeParticipant(booking, userId, userRole);

  const evidence = await db
    .select()
    .from(disputeEvidence)
    .where(eq(disputeEvidence.disputeId, disputeId))
    .orderBy(desc(disputeEvidence.createdAt));

  return { dispute, evidence, booking };
}

/**
 * Resolves a dispute as an admin. Pre-release resolutions unwind or release the
 * still-held escrow; post-release refunds claw back from `provider_payable`
 * without touching irrevocable platform fee revenue. After commit, the payment
 * adapter issues the customer refund and (for post-release) attempts to reverse
 * the provider transfer; successful recoveries are posted to the ledger.
 */
export async function resolveDispute(
  disputeId: string,
  adminUserId: string,
  input: ResolveDisputeInput,
  ipHash?: string,
  opts?: ResolveDisputeOptions,
): Promise<ResolveDisputeResult> {
  const parsed = resolveDisputeSchema.parse(input);

  const outcome = await withTransaction(async (tx) => {
    const dispute = await lockDisputeForUpdate(tx, disputeId);
    const booking = await lockBookingForUpdate(tx, dispute.bookingId);

    if (dispute.status === 'resolved') {
      throw new AppError(409, 'INVALID_STATE_TRANSITION', 'Dispute has already been resolved');
    }

    const now = new Date();
    const feeBps = booking.platformFeeBps!;
    let refundMinor: number;
    let releaseMinor: number;

    if (!dispute.openedAfterRelease) {
      if (parsed.resolution === 'full_refund') {
        refundMinor = booking.priceMinor;
        releaseMinor = 0;
        await postPreReleaseFullRefund(tx, {
          bookingId: booking.id,
          amountMinor: refundMinor,
          currency: booking.currency,
          idempotencyKey: `dispute_pre_full:${disputeId}`,
        });
      } else if (parsed.resolution === 'release_to_provider') {
        refundMinor = 0;
        releaseMinor = booking.priceMinor;
        await postEscrowRelease(tx, {
          bookingId: booking.id,
          providerId: booking.providerId,
          amountMinor: releaseMinor,
          feeBps,
          currency: booking.currency,
          idempotencyKey: `dispute_pre_release:${disputeId}`,
        });
        await tx
          .update(bookings)
          .set({
            status: 'completed',
            fundsReleasedAt: now,
            completedAt: now,
            updatedAt: now,
          })
          .where(eq(bookings.id, booking.id));
      } else {
        const refundAmountMinor = parsed.refundAmountMinor!;
        const releaseAmountMinor = parsed.releaseAmountMinor!;
        if (refundAmountMinor + releaseAmountMinor !== booking.priceMinor) {
          throw new AppError(
            400,
            'VALIDATION_ERROR',
            'Split amounts must sum to the booking price',
          );
        }
        refundMinor = refundAmountMinor;
        releaseMinor = releaseAmountMinor;
        await postPreReleasePartialRefundAndRelease(tx, {
          bookingId: booking.id,
          providerId: booking.providerId,
          totalMinor: booking.priceMinor,
          refundMinor,
          feeBps,
          currency: booking.currency,
          idempotencyKey: `dispute_pre_split:${disputeId}`,
        });
        await tx
          .update(bookings)
          .set({
            status: 'completed',
            fundsReleasedAt: now,
            completedAt: now,
            updatedAt: now,
          })
          .where(eq(bookings.id, booking.id));
      }
    } else if (parsed.resolution === 'release_to_provider') {
      refundMinor = 0;
      releaseMinor = 0;
    } else if (parsed.resolution === 'full_refund') {
      refundMinor = booking.priceMinor;
      releaseMinor = 0;
      await postPostReleaseDisputeRefund(tx, {
        disputeId,
        providerId: booking.providerId,
        refundMinor,
        currency: booking.currency,
      });
    } else {
      const refundAmountMinor = parsed.refundAmountMinor!;
      if (refundAmountMinor > booking.priceMinor) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          'Refund amount cannot exceed the booking price',
        );
      }
      refundMinor = refundAmountMinor;
      releaseMinor = booking.priceMinor - refundMinor;
      await postPostReleaseDisputeRefund(tx, {
        disputeId,
        providerId: booking.providerId,
        refundMinor,
        currency: booking.currency,
      });
    }

    const [resolved] = await tx
      .update(disputes)
      .set({
        status: 'resolved',
        resolution: parsed.resolution,
        refundAmountMinor: refundMinor,
        releaseAmountMinor: releaseMinor,
        resolvedByAdminId: adminUserId,
        resolutionNotes: parsed.resolutionNotes,
        resolvedAt: now,
      })
      .where(eq(disputes.id, disputeId))
      .returning();

    await writeAuditLog(tx, {
      actorUserId: adminUserId,
      action: 'dispute.resolved',
      targetType: 'dispute',
      targetId: disputeId,
      metadata: {
        bookingId: booking.id,
        resolution: parsed.resolution,
        refundMinor,
        releaseMinor,
        openedAfterRelease: dispute.openedAfterRelease,
      },
      ipHash: ipHash ?? null,
    });

    const [customerEmail, providerEmail] = await Promise.all([
      getUserEmail(tx, booking.customerId),
      getUserEmail(tx, booking.providerId),
    ]);

    await createNotification(tx, {
      userId: booking.customerId,
      type: 'dispute.resolved',
      title: 'Dispute Resolved',
      body: `The dispute for booking ${booking.bookingCode} has been resolved.`,
      metadata: { disputeId, resolution: parsed.resolution, refundMinor, releaseMinor },
      sendEmailTo: customerEmail,
    });

    await createNotification(tx, {
      userId: booking.providerId,
      type: 'dispute.resolved',
      title: 'Dispute Resolved',
      body: `The dispute for booking ${booking.bookingCode} has been resolved.`,
      metadata: { disputeId, resolution: parsed.resolution, refundMinor, releaseMinor },
      sendEmailTo: providerEmail,
    });

    return { dispute: resolved, booking, refundMinor };
  });

  const provider =
    opts?.paymentProvider ??
    getPaymentProvider(outcome.booking.paymentProvider ?? undefined);

  let reversedMinor = 0;

  if (outcome.refundMinor > 0) {
    try {
      await provider.refundPayment({
        bookingId: outcome.booking.id,
        externalPaymentId:
          outcome.booking.externalPaymentId ?? outcome.booking.bookingCode,
        amountMinor: outcome.refundMinor,
        reason: 'dispute_resolved',
        idempotencyKey: `dispute_refund:${disputeId}`,
      });
    } catch (err) {
      console.error(`Post-commit dispute refund failed for dispute ${disputeId}:`, err);
    }
  }

  if (outcome.dispute.openedAfterRelease && outcome.refundMinor > 0) {
    const [payout] = await db
      .select()
      .from(payouts)
      .where(
        and(
          eq(payouts.providerId, outcome.booking.providerId),
          eq(payouts.status, 'paid'),
          isNotNull(payouts.externalTransferId),
        ),
      )
      .orderBy(desc(payouts.paidAt), desc(payouts.createdAt))
      .limit(1);

    if (payout?.externalTransferId) {
      try {
        const reversal = await provider.reverseProviderTransfer({
          externalTransferId: payout.externalTransferId,
          amountMinor: Math.min(outcome.refundMinor, payout.amountMinor),
          idempotencyKey: `dispute_rev:${disputeId}`,
        });

        if (reversal.succeeded && reversal.reversedAmountMinor > 0) {
          reversedMinor = reversal.reversedAmountMinor;
          await withTransaction((tx) =>
            postTransferReversalRecovery(tx, {
              disputeId,
              providerId: outcome.booking.providerId,
              reversedMinor,
              currency: outcome.booking.currency,
            }),
          );
        }
      } catch (err) {
        console.error(`Post-commit transfer reversal failed for dispute ${disputeId}:`, err);
      }
    }
  }

  return { dispute: outcome.dispute, reversedMinor };
}

/**
 * Writes off an unrecoverable negative `provider_payable` deficit after a
 * post-release dispute. Debits `platform_dispute_loss` and credits the provider
 * payable account, keeping the global ledger at zero.
 */
export async function writeoffDisputeDeficit(
  disputeId: string,
  adminUserId: string,
  input: DisputeWriteoffInput,
  ipHash?: string,
): Promise<DisputeWriteoffResult> {
  const parsed = disputeWriteoffSchema.parse(input);

  return withTransaction(async (tx) => {
    const dispute = await lockDisputeForUpdate(tx, disputeId);
    const booking = await lockBookingForUpdate(tx, dispute.bookingId);

    const balance = await getProviderPayableBalanceMinor(tx, booking.providerId, true);

    if (balance >= 0) {
      throw new AppError(
        422,
        'VALIDATION_ERROR',
        'Provider has no outstanding payable deficit to write off',
      );
    }
    if (parsed.amountMinor > Math.abs(balance)) {
      throw new AppError(
        422,
        'VALIDATION_ERROR',
        'Write-off amount exceeds the outstanding provider deficit',
      );
    }

    await postDisputeWriteoff(tx, {
      disputeId,
      providerId: booking.providerId,
      amountMinor: parsed.amountMinor,
      currency: booking.currency,
    });

    await writeAuditLog(tx, {
      actorUserId: adminUserId,
      action: 'dispute.writeoff',
      targetType: 'dispute',
      targetId: disputeId,
      metadata: {
        bookingId: booking.id,
        providerId: booking.providerId,
        amountMinor: parsed.amountMinor,
        notes: parsed.notes,
      },
      ipHash: ipHash ?? null,
    });

    return { dispute, writtenOffMinor: parsed.amountMinor };
  });
}

/** Lists disputes, optionally filtered by status (used by the Admin console). */
export async function listDisputes(filters?: { status?: DisputeStatus }): Promise<DisputeRow[]> {
  const status = filters?.status;
  if (status) {
    return db
      .select()
      .from(disputes)
      .where(eq(disputes.status, status))
      .orderBy(desc(disputes.createdAt));
  }
  return db.select().from(disputes).orderBy(desc(disputes.createdAt));
}
