import { DISPUTE_RESOLUTIONS, type DisputeResolution, type DisputeStatus } from '@handylink/shared';
import { useState } from 'react';
import { useAdminDisputes, useResolveDispute, useWriteOffDispute } from './api';
import type { AdminDispute } from './types';
import { EmptyState, ErrorState, LoadingSkeleton, StatusBadge } from '../../components/States';
import {
  ErrorMessage,
  FilterChip,
  FormField,
  Modal,
  MoneyInput,
  SectionCard,
  SuccessMessage,
  dangerButtonClass,
  formatDateTime,
  formatMoney,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
} from './ui';

type DisputeFilter = 'all' | DisputeStatus;

const DISPUTE_FILTERS: Array<{ value: DisputeFilter; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'open', label: 'Open' },
  { value: 'under_review', label: 'Under review' },
  { value: 'resolved', label: 'Resolved' },
];

const RESOLUTION_LABELS: Record<DisputeResolution, string> = {
  full_refund: 'Full refund to customer',
  release_to_provider: 'Release to provider',
  split: 'Split between customer and provider',
};

export function DisputesTab() {
  const [filter, setFilter] = useState<DisputeFilter>('all');
  const disputesQuery = useAdminDisputes(filter === 'all' ? undefined : filter);
  const resolveMutation = useResolveDispute();
  const writeOffMutation = useWriteOffDispute();

  const [resolveTarget, setResolveTarget] = useState<AdminDispute | null>(null);
  const [resolution, setResolution] = useState<DisputeResolution>('full_refund');
  const [refundMinor, setRefundMinor] = useState<number | null>(null);
  const [releaseMinor, setReleaseMinor] = useState<number | null>(null);
  const [notes, setNotes] = useState('');

  const [writeOffTarget, setWriteOffTarget] = useState<AdminDispute | null>(null);
  const [writeOffMinor, setWriteOffMinor] = useState<number | null>(null);
  const [writeOffNotes, setWriteOffNotes] = useState('');

  const [notice, setNotice] = useState<string | null>(null);

  const openResolve = (dispute: AdminDispute) => {
    setResolveTarget(dispute);
    setResolution('full_refund');
    setRefundMinor(null);
    setReleaseMinor(null);
    setNotes('');
    resolveMutation.reset();
  };

  const closeResolve = () => {
    setResolveTarget(null);
    setNotes('');
  };

  const openWriteOff = (dispute: AdminDispute) => {
    setWriteOffTarget(dispute);
    setWriteOffMinor(null);
    setWriteOffNotes('');
    writeOffMutation.reset();
  };

  const closeWriteOff = () => {
    setWriteOffTarget(null);
    setWriteOffNotes('');
  };

  const splitValid =
    resolution !== 'split' ||
    (refundMinor !== null && refundMinor > 0 && releaseMinor !== null && releaseMinor > 0);

  const resolveValid = notes.trim().length > 0 && splitValid;

  const submitResolve = () => {
    if (!resolveTarget || !resolveValid) return;
    setNotice(null);
    resolveMutation.mutate(
      {
        disputeId: resolveTarget.id,
        payload: {
          resolution,
          resolutionNotes: notes.trim(),
          ...(resolution === 'split'
            ? {
                refundAmountMinor: refundMinor ?? undefined,
                releaseAmountMinor: releaseMinor ?? undefined,
              }
            : {}),
        },
      },
      {
        onSuccess: () => {
          setNotice('Dispute resolved and the ledger posted the corresponding legs.');
          closeResolve();
        },
      },
    );
  };

  const submitWriteOff = () => {
    if (!writeOffTarget || writeOffMinor === null || writeOffMinor <= 0) return;
    if (writeOffNotes.trim().length === 0) return;
    setNotice(null);
    writeOffMutation.mutate(
      {
        disputeId: writeOffTarget.id,
        payload: { amountMinor: writeOffMinor, notes: writeOffNotes.trim() },
      },
      {
        onSuccess: () => {
          setNotice('Uncollectible provider deficit written off to platform dispute loss.');
          closeWriteOff();
        },
      },
    );
  };

  const disputes = disputesQuery.data?.disputes ?? [];

  return (
    <div className="space-y-4">
      {notice ? <SuccessMessage message={notice} /> : null}

      <SectionCard
        title="Disputes Console"
        description="Resolve customer disputes with full refunds, provider release or splits. Deficits left on a provider payable account can be written off as platform dispute loss."
        actions={
          <span className="text-xs font-semibold text-slate-500">
            {disputes.length} dispute{disputes.length === 1 ? '' : 's'}
          </span>
        }
      >
        <div className="mb-4 flex flex-wrap gap-2">
          {DISPUTE_FILTERS.map((option) => (
            <FilterChip
              key={option.value}
              label={option.label}
              active={filter === option.value}
              onClick={() => setFilter(option.value)}
            />
          ))}
        </div>

        {disputesQuery.isPending ? <LoadingSkeleton rows={4} /> : null}

        {disputesQuery.isError ? (
          <ErrorState
            title="Could not load disputes"
            message={disputesQuery.error.message}
            onRetry={() => {
              void disputesQuery.refetch();
            }}
          />
        ) : null}

        {disputesQuery.data && disputes.length === 0 ? (
          <EmptyState
            title="No disputes for this filter"
            description="There is nothing to review right now. New customer disputes will surface here."
          />
        ) : null}

        {disputes.length > 0 ? (
          <ul className="grid grid-cols-1 gap-3 xl:grid-cols-2">
            {disputes.map((dispute) => {
              const isResolving =
                resolveMutation.isPending && resolveMutation.variables?.disputeId === dispute.id;
              return (
                <li
                  key={dispute.id}
                  className="flex flex-col rounded-xl border border-slate-200 bg-slate-50/60 p-4"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge status={dispute.status} />
                    {dispute.openedAfterRelease ? (
                      <span className="inline-flex items-center rounded-full bg-rose-50 px-2.5 py-0.5 text-[11px] font-semibold text-rose-800 ring-1 ring-inset ring-rose-200">
                        Post-release dispute
                      </span>
                    ) : (
                      <span className="inline-flex items-center rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-800 ring-1 ring-inset ring-indigo-200">
                        Pre-release dispute
                      </span>
                    )}
                    <span className="ml-auto text-[11px] text-slate-500">
                      {formatDateTime(dispute.createdAt)}
                    </span>
                  </div>

                  <p className="mt-3 text-sm font-semibold text-slate-900">{dispute.reason}</p>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Booking <span className="font-mono">{dispute.bookingId.slice(0, 8)}…</span> ·
                    opened by{' '}
                    <span className="font-mono">{dispute.openedByUserId.slice(0, 8)}…</span>
                  </p>

                  {dispute.status === 'resolved' ? (
                    <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-[11px] text-emerald-900">
                      <p className="font-semibold">
                        Resolution: {dispute.resolution ? RESOLUTION_LABELS[dispute.resolution] : '—'}
                      </p>
                      <p className="mt-1 font-mono">
                        Refund {formatMoney(dispute.refundAmountMinor)} · Release{' '}
                        {formatMoney(dispute.releaseAmountMinor)}
                      </p>
                      {dispute.resolutionNotes ? (
                        <p className="mt-1 text-emerald-800">{dispute.resolutionNotes}</p>
                      ) : null}
                      <p className="mt-1 text-emerald-700">
                        Resolved {formatDateTime(dispute.resolvedAt)}
                      </p>
                    </div>
                  ) : (
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => openResolve(dispute)}
                        disabled={isResolving}
                        className={primaryButtonClass}
                      >
                        Resolve Dispute
                      </button>
                      <button
                        type="button"
                        onClick={() => openWriteOff(dispute)}
                        className={secondaryButtonClass}
                      >
                        Write Off Uncollectible Deficit
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        ) : null}
      </SectionCard>

      {resolveTarget ? (
        <Modal
          title="Resolve Dispute"
          description="The server validates splits against the snapshotted booking price and posts the ledger legs atomically."
          onClose={closeResolve}
          footer={
            <>
              <button type="button" onClick={closeResolve} className={secondaryButtonClass}>
                Cancel
              </button>
              <button
                type="button"
                onClick={submitResolve}
                disabled={resolveMutation.isPending || !resolveValid}
                className={primaryButtonClass}
              >
                {resolveMutation.isPending ? 'Resolving…' : 'Resolve Dispute'}
              </button>
            </>
          }
        >
          <div className="space-y-4">
            {resolveMutation.isError ? (
              <ErrorMessage message={resolveMutation.error.message} />
            ) : null}

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
              <p className="font-semibold text-slate-900">{resolveTarget.reason}</p>
              <p className="mt-1">
                {resolveTarget.openedAfterRelease
                  ? 'Opened after escrow release — platform fee revenue stays irrevocable.'
                  : 'Opened before escrow release — funds are still held in escrow.'}
              </p>
            </div>

            <FormField label="Resolution" htmlFor="dispute-resolution">
              <select
                id="dispute-resolution"
                value={resolution}
                onChange={(event) => setResolution(event.target.value as DisputeResolution)}
                className={inputClass}
              >
                {DISPUTE_RESOLUTIONS.map((option) => (
                  <option key={option} value={option}>
                    {RESOLUTION_LABELS[option]}
                  </option>
                ))}
              </select>
            </FormField>

            {resolution === 'split' ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <MoneyInput
                  id="dispute-refund-amount"
                  label="Refund to customer"
                  valueMinor={refundMinor}
                  onChange={setRefundMinor}
                  required
                  hint="Credited to refunds_paid."
                />
                <MoneyInput
                  id="dispute-release-amount"
                  label="Release to provider"
                  valueMinor={releaseMinor}
                  onChange={setReleaseMinor}
                  required
                  hint="Credited to provider payable after platform fee."
                />
                <p className="text-[11px] text-slate-500 sm:col-span-2">
                  Refund + release must equal the booking price. Enter amounts in dollars or exact
                  minor units.
                </p>
              </div>
            ) : null}

            <FormField
              label="Resolution notes"
              htmlFor="dispute-resolution-notes"
              hint="Required. Stored on the dispute and in the immutable audit trail."
            >
              <textarea
                id="dispute-resolution-notes"
                rows={4}
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                className={inputClass}
                placeholder="Explain the evidence reviewed and the decision."
              />
            </FormField>
          </div>
        </Modal>
      ) : null}

      {writeOffTarget ? (
        <Modal
          title="Write Off Uncollectible Deficit"
          description="Posts Dr platform_dispute_loss / Cr provider_payable for an unrecoverable negative provider balance."
          onClose={closeWriteOff}
          footer={
            <>
              <button type="button" onClick={closeWriteOff} className={secondaryButtonClass}>
                Cancel
              </button>
              <button
                type="button"
                onClick={submitWriteOff}
                disabled={
                  writeOffMutation.isPending ||
                  writeOffMinor === null ||
                  writeOffMinor <= 0 ||
                  writeOffNotes.trim().length === 0
                }
                className={dangerButtonClass}
              >
                {writeOffMutation.isPending ? 'Writing off…' : 'Write Off Deficit'}
              </button>
            </>
          }
        >
          <div className="space-y-4">
            {writeOffMutation.isError ? (
              <ErrorMessage message={writeOffMutation.error.message} />
            ) : null}

            <MoneyInput
              id="dispute-writeoff-amount"
              label="Deficit amount"
              valueMinor={writeOffMinor}
              onChange={setWriteOffMinor}
              required
              hint="Cannot exceed the provider's outstanding negative payable balance."
            />

            <FormField
              label="Write-off notes"
              htmlFor="dispute-writeoff-notes"
              hint="Required. Records why the deficit is uncollectible."
            >
              <textarea
                id="dispute-writeoff-notes"
                rows={4}
                value={writeOffNotes}
                onChange={(event) => setWriteOffNotes(event.target.value)}
                className={inputClass}
                placeholder="e.g. Stripe reversal failed and provider is unresponsive after collections."
              />
            </FormField>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
