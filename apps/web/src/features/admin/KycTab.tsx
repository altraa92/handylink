import { useState } from 'react';
import { useKycDecision, useKycDocumentUrl, usePendingKyc } from './api';
import type { PendingKycProvider } from './types';
import { EmptyState, ErrorState, LoadingSkeleton, StatusBadge } from '../../components/States';
import {
  ErrorMessage,
  FormField,
  Modal,
  SectionCard,
  SuccessMessage,
  dangerButtonClass,
  formatDateTime,
  inputClass,
  secondaryButtonClass,
  successButtonClass,
} from './ui';

const KYC_METHOD_LABELS: Record<string, string> = {
  stripe_identity: 'Stripe Identity',
  manual_upload: 'Manual upload',
};

function isPdfUrl(url: string): boolean {
  return /\.pdf(\?|#|$)/i.test(url);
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
      >
        {providers.length === 0 ? (
          <EmptyState
            title="No pending KYC submissions"
            description="Every provider identity has been reviewed. New manual uploads will appear here."
          />
        ) : (
          <ul className="space-y-3">
            {providers.map((provider) => {
              const isRowBusy =
                decisionMutation.isPending &&
                decisionMutation.variables?.providerId === provider.providerId;
              return (
                <li
                  key={provider.providerId}
                  className="rounded-xl border border-slate-200 bg-slate-50/60 p-4"
                >
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-sm font-bold text-slate-900">
                          {provider.fullName}
                        </p>
                        <StatusBadge status={provider.kycStatus} />
                      </div>
                      <p className="mt-0.5 truncate text-xs text-slate-600">{provider.email}</p>
                      <p className="mt-1 text-[11px] text-slate-500">
                        {KYC_METHOD_LABELS[provider.kycMethod ?? ''] ?? 'Unknown method'} ·
                        submitted {formatDateTime(provider.updatedAt)} · ID{' '}
                        <span className="font-mono">{provider.providerId.slice(0, 8)}…</span>
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openDocument(provider)}
                        className={secondaryButtonClass}
                      >
                        View ID Document (60s Presigned URL)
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
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </SectionCard>

      {viewerProvider ? (
        <Modal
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
            <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-900">
              Link expires in {docUrlMutation.data?.expiresInSeconds ?? 60} seconds — view logged in
              Audit Trail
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
                  className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm font-semibold text-indigo-700 hover:bg-slate-100"
                >
                  <svg className="h-8 w-8 text-rose-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M19.5 14.25v-2.625A2.625 2.625 0 0016.875 9H14.25V6.375A2.625 2.625 0 0011.625 3.75H6.75A2.625 2.625 0 004.125 6.375v11.25A2.625 2.625 0 006.75 20.25h10.125a2.625 2.625 0 002.625-2.625v-3.375zM14.25 3.75v5.25h5.25"
                    />
                  </svg>
                  Open PDF identity document in a new tab
                </a>
              ) : (
                <div className="space-y-3">
                  <img
                    src={docUrlMutation.data.url}
                    alt={`KYC identity document for ${viewerProvider.fullName}`}
                    className="mx-auto max-h-[55vh] w-auto rounded-xl border border-slate-200 object-contain shadow-xs"
                  />
                  <a
                    href={docUrlMutation.data.url}
                    target="_blank"
                    rel="noreferrer"
                    className="block text-center text-xs font-semibold text-indigo-700 hover:underline"
                  >
                    Open full-size image in a new tab
                  </a>
                </div>
              )
            ) : null}
          </div>
        </Modal>
      ) : null}

      {rejectTarget ? (
        <Modal
          title={`Reject KYC — ${rejectTarget.fullName}`}
          description="A rejection reason is required and is shared with the provider."
          onClose={closeReject}
          footer={
            <>
              <button type="button" onClick={closeReject} className={secondaryButtonClass}>
                Cancel
              </button>
              <button
                type="button"
                onClick={submitRejection}
                disabled={
                  decisionMutation.isPending || rejectionReason.trim().length < 3
                }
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
        </Modal>
      ) : null}
    </div>
  );
}
