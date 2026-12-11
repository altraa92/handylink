import { useState } from 'react';
import { useKycDecision, useKycDocumentUrl, usePendingKyc } from './api';
import type { PendingKycProvider } from './types';
import { EmptyState, ErrorState, LoadingSkeleton, StatusBadge } from '../../components/States';
import { IconLock } from '../../components/BrandSvg';
import {
  ErrorMessage,
  FormField,
  ModalShell,
  SectionCard,
  SuccessMessage,
  dangerButtonClass,
  formatDateTime,
  inputClass,
  secondaryButtonClass,
  successButtonClass,
  tableActionClass,
  tableClass,
  tableRowClass,
  tdClass,
  thClass,
} from './ui';

const KYC_METHOD_LABELS: Record<string, string> = {
  stripe_identity: 'Stripe Identity',
  manual_upload: 'Manual upload',
};

function isPdfUrl(url: string): boolean {
  return /\.pdf(\?|#|$)/i.test(url);
}

function initialsOf(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter((part) => part.length > 0);
  const first = parts[0]?.[0] ?? '?';
  const last = parts.length > 1 ? parts[parts.length - 1]?.[0] : '';
  return `${first}${last ?? ''}`.toUpperCase();
}

export function KycTab() {
  const kycQuery = usePendingKyc();
  const docUrlMutation = useKycDocumentUrl();
  const decisionMutation = useKycDecision();

  const [viewerProvider, setViewerProvider] = useState<PendingKycProvider | null>(null);
  const [rejectTarget, setRejectTarget] = useState<PendingKycProvider | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  const openDocument = (provider: PendingKycProvider) => {
    setViewerProvider(provider);
    docUrlMutation.reset();
    docUrlMutation.mutate(provider.providerId);
  };

  const closeDocument = () => {
    setViewerProvider(null);
    docUrlMutation.reset();
  };

  const openReject = (provider: PendingKycProvider) => {
    setRejectTarget(provider);
    setRejectionReason('');
    decisionMutation.reset();
  };

  const closeReject = () => {
    setRejectTarget(null);
    setRejectionReason('');
  };

  const approve = (provider: PendingKycProvider) => {
    setNotice(null);
    decisionMutation.mutate(
      { providerId: provider.providerId, decision: 'approved' },
      {
        onSuccess: () => {
          setNotice(`KYC approved for ${provider.fullName}.`);
        },
      },
    );
  };

  const submitRejection = () => {
    if (!rejectTarget || rejectionReason.trim().length < 3) return;
    setNotice(null);
    decisionMutation.mutate(
      {
        providerId: rejectTarget.providerId,
        decision: 'rejected',
        rejectionReason: rejectionReason.trim(),
      },
      {
        onSuccess: () => {
          setNotice(`KYC rejected for ${rejectTarget.fullName}.`);
          closeReject();
        },
      },
    );
  };

  if (kycQuery.isPending) {
    return <LoadingSkeleton rows={4} />;
  }

  if (kycQuery.isError) {
    return (
      <ErrorState
        title="Could not load the KYC queue"
        message={kycQuery.error.message}
        onRetry={() => {
          void kycQuery.refetch();
        }}
      />
    );
  }

  const providers = kycQuery.data?.providers ?? [];

  return (
    <div className="space-y-4">
      {notice ? <SuccessMessage message={notice} /> : null}
      {decisionMutation.isError ? (
        <ErrorMessage message={decisionMutation.error.message} />
      ) : null}

      <SectionCard
        title="Pending KYC Approvals"
        description="Review manual identity submissions. Opening a document generates a 60-second presigned URL and writes an immutable audit entry."
        actions={
          <span className="hl-num rounded-full border border-line bg-linen px-2.5 py-1 text-[10.5px] font-semibold text-ink-secondary">
            {providers.length} in queue
          </span>
        }
      >
        {providers.length === 0 ? (
          <EmptyState
            title="No pending KYC submissions"
            description="Every provider identity has been reviewed. New manual uploads will appear here."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className={tableClass}>
              <thead>
                <tr>
                  <th scope="col" className={thClass}>
                    Provider
                  </th>
                  <th scope="col" className={thClass}>
                    Method
                  </th>
                  <th scope="col" className={thClass}>
                    Submitted
                  </th>
                  <th scope="col" className={thClass}>
                    Status
                  </th>
                  <th scope="col" className={`${thClass} text-right`}>
                    Decision
                  </th>
                </tr>
              </thead>
              <tbody>
                {providers.map((provider) => {
                  const isRowBusy =
                    decisionMutation.isPending &&
                    decisionMutation.variables?.providerId === provider.providerId;
                  return (
                    <tr key={provider.providerId} className={tableRowClass}>
                      <td className={tdClass}>
                        <div className="flex items-start gap-2.5">
                          <span className="hl-num flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line bg-linen text-[11px] font-bold text-pine">
                            {initialsOf(provider.fullName)}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-[12.5px] leading-5 font-semibold text-ink">
                              {provider.fullName}
                            </p>
                            <p className="truncate text-[11px] text-ink-muted">{provider.email}</p>
                            <p className="hl-num mt-0.5 text-[10px] text-ink-faint">
                              {provider.providerId.slice(0, 8)}…
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className={tdClass}>
                        <p className="text-[11.5px] font-medium text-ink-secondary">
                          {KYC_METHOD_LABELS[provider.kycMethod ?? ''] ?? 'Unknown method'}
                        </p>
                        <p className="mt-0.5 text-[10.5px] text-ink-faint">
                          Private identity document
                        </p>
                      </td>
                      <td className={tdClass}>
                        <span className="hl-num text-[11px] text-ink-secondary">
                          {formatDateTime(provider.updatedAt)}
                        </span>
                      </td>
                      <td className={tdClass}>
                        <StatusBadge status={provider.kycStatus} />
                      </td>
                      <td className={`${tdClass} text-right`}>
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => openDocument(provider)}
                            className={tableActionClass}
                          >
                            View ID · 60s
                          </button>
                          <button
                            type="button"
                            onClick={() => approve(provider)}
                            disabled={isRowBusy}
                            className={successButtonClass}
                          >
                            {isRowBusy && decisionMutation.variables?.decision === 'approved'
                              ? 'Approving…'
                              : 'Approve'}
                          </button>
                          <button
                            type="button"
                            onClick={() => openReject(provider)}
                            disabled={isRowBusy}
                            className={dangerButtonClass}
                          >
                            Reject
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>

      {viewerProvider ? (
        <ModalShell
          title={`ID document — ${viewerProvider.fullName}`}
          description="Private KYC bucket · presigned access is recorded in the audit trail."
          onClose={closeDocument}
          wide
          footer={
            <button type="button" onClick={closeDocument} className={secondaryButtonClass}>
              Close
            </button>
          }
        >
          <div className="space-y-4">
            <div className="flex items-start gap-3 rounded-xl border border-amber-line bg-amber-soft px-3.5 py-3">
              <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-amber-line bg-surface text-amber-warm">
                <IconLock className="h-4 w-4" />
              </span>
              <div>
                <p className="hl-eyebrow text-amber-warm">Security audit notice</p>
                <p className="mt-0.5 text-[11.5px] font-semibold text-ink">
                  Link expires in {docUrlMutation.data?.expiresInSeconds ?? 60} seconds
                </p>
                <p className="mt-0.5 text-[10.5px] leading-4 text-ink-secondary">
                  This view is logged in the immutable Audit Trail — access is attributed to your
                  admin identity.
                </p>
              </div>
            </div>

            {docUrlMutation.isPending ? <LoadingSkeleton rows={2} /> : null}

            {docUrlMutation.isError ? (
              <ErrorState
                title="Could not generate the presigned URL"
                message={docUrlMutation.error.message}
                onRetry={() => {
                  docUrlMutation.mutate(viewerProvider.providerId);
                }}
              />
            ) : null}

            {docUrlMutation.data ? (
              isPdfUrl(docUrlMutation.data.url) ? (
                <a
                  href={docUrlMutation.data.url}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-3 rounded-xl border border-line bg-linen/50 p-4 text-[12.5px] font-semibold text-pine transition hover:border-copper-line hover:bg-copper-soft"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-copper-line bg-surface text-copper">
                    <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M19.5 14.25v-2.625A2.625 2.625 0 0016.875 9H14.25V6.375A2.625 2.625 0 0011.625 3.75H6.75A2.625 2.625 0 004.125 6.375v11.25A2.625 2.625 0 006.75 20.25h10.125a2.625 2.625 0 002.625-2.625v-3.375zM14.25 3.75v5.25h5.25"
                      />
                    </svg>
                  </span>
                  <span>
                    Open PDF identity document
                    <span className="ml-1.5 text-[10.5px] font-medium text-ink-muted">
                      (new tab, presigned)
                    </span>
                  </span>
                </a>
              ) : (
                <div className="space-y-3">
                  <div className="hl-blueprint-light rounded-xl border border-line bg-linen/40 p-2">
                    <img
                      src={docUrlMutation.data.url}
                      alt={`KYC identity document for ${viewerProvider.fullName}`}
                      className="mx-auto max-h-[55vh] w-auto rounded-lg border border-line bg-surface object-contain shadow-card"
                    />
                  </div>
                  <a
                    href={docUrlMutation.data.url}
                    target="_blank"
                    rel="noreferrer"
                    className="block text-center text-[11px] font-semibold text-copper hover:underline"
                  >
                    Open full-size image in a new tab
                  </a>
                </div>
              )
            ) : null}
          </div>
        </ModalShell>
      ) : null}

      {rejectTarget ? (
        <ModalShell
          title={`Reject KYC — ${rejectTarget.fullName}`}
          description="A rejection reason is required and is shared with the provider."
          onClose={closeReject}
          tone="danger"
          footer={
            <>
              <button type="button" onClick={closeReject} className={secondaryButtonClass}>
                Cancel
              </button>
              <button
                type="button"
                onClick={submitRejection}
                disabled={decisionMutation.isPending || rejectionReason.trim().length < 3}
                className={dangerButtonClass}
              >
                {decisionMutation.isPending ? 'Rejecting…' : 'Reject KYC'}
              </button>
            </>
          }
        >
          <div className="space-y-4">
            {decisionMutation.isError ? (
              <ErrorMessage message={decisionMutation.error.message} />
            ) : null}
            <div className="rounded-xl border border-line bg-linen/50 p-3 text-[11px] leading-5 text-ink-secondary">
              <p className="font-semibold text-ink">Provider</p>
              <p className="mt-0.5">
                {rejectTarget.fullName} · {rejectTarget.email}
              </p>
              <p className="hl-num mt-1 text-[10.5px] text-ink-faint">
                {KYC_METHOD_LABELS[rejectTarget.kycMethod ?? ''] ?? 'Unknown method'} · submitted{' '}
                {formatDateTime(rejectTarget.updatedAt)}
              </p>
            </div>
            <FormField
              label="Rejection reason"
              htmlFor="kyc-rejection-reason"
              hint="Minimum 3 characters. Be specific so the provider can correct the submission."
            >
              <textarea
                id="kyc-rejection-reason"
                rows={4}
                value={rejectionReason}
                onChange={(event) => setRejectionReason(event.target.value)}
                className={inputClass}
                placeholder="e.g. Document is expired or the photo is unreadable."
              />
            </FormField>
          </div>
        </ModalShell>
      ) : null}
    </div>
  );
}
