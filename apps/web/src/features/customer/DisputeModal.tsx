import { useState, type FormEvent } from 'react';
import { ApiClientError } from '../../api/client';
import { IconCheck } from '../../components/BrandSvg';
import { LoadingSkeleton, StatusBadge } from '../../components/States';
import {
  useDisputeDetail,
  useOpenDisputeMutation,
  useUploadDisputeEvidenceMutation,
  type CustomerBookingListItemDto,
} from './api';
import { ModalShell } from './ModalShell';

const ACCEPTED_EVIDENCE_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/pdf',
]);
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_PDF_BYTES = 10 * 1024 * 1024;

export interface DisputeModalProps {
  booking: CustomerBookingListItemDto;
  knownDisputeId?: string;
  onDisputeCreated: (bookingId: string, disputeId: string) => void;
  onClose: () => void;
}

export function DisputeModal({
  booking,
  knownDisputeId,
  onDisputeCreated,
  onClose,
}: DisputeModalProps) {
  const [disputeId, setDisputeId] = useState<string>(knownDisputeId ?? '');
  const [manualDisputeIdInput, setManualDisputeIdInput] = useState<string>(knownDisputeId ?? '');
  const [reason, setReason] = useState('');
  const [evidenceFile, setEvidenceFile] = useState<File | null>(null);
  const [evidenceDescription, setEvidenceDescription] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);

  const openDisputeMutation = useOpenDisputeMutation();
  const uploadEvidenceMutation = useUploadDisputeEvidenceMutation();
  const disputeDetailQuery = useDisputeDetail(disputeId.length > 0 ? disputeId : null);

  const validateFile = (file: File): string | null => {
    if (file.type && !ACCEPTED_EVIDENCE_TYPES.has(file.type)) {
      return 'Only PNG, JPEG, WebP, or PDF evidence files are supported.';
    }
    const maxBytes = file.type === 'application/pdf' ? MAX_PDF_BYTES : MAX_IMAGE_BYTES;
    if (file.size > maxBytes) {
      return file.type === 'application/pdf'
        ? 'PDF files must be 10 MB or smaller.'
        : 'Images must be 5 MB or smaller.';
    }
    return null;
  };

  const handleOpenDispute = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSuccessNotice(null);

    const trimmedReason = reason.trim();
    if (trimmedReason.length < 10) {
      setFormError('Please provide at least 10 characters explaining the dispute.');
      return;
    }

    if (evidenceFile) {
      const fileError = validateFile(evidenceFile);
      if (fileError) {
        setFormError(fileError);
        return;
      }
    }

    try {
      const { dispute } = await openDisputeMutation.mutateAsync({
        bookingId: booking.id,
        reason: trimmedReason,
      });
      setDisputeId(dispute.id);
      setManualDisputeIdInput(dispute.id);
      onDisputeCreated(booking.id, dispute.id);

      if (evidenceFile) {
        await uploadEvidenceMutation.mutateAsync({
          disputeId: dispute.id,
          file: evidenceFile,
          description: evidenceDescription,
        });
        setEvidenceFile(null);
        setEvidenceDescription('');
        setSuccessNotice('Dispute opened and initial evidence uploaded.');
      } else {
        setSuccessNotice('Dispute opened. You can attach supporting evidence below.');
      }
    } catch (err) {
      if (err instanceof ApiClientError) {
        setFormError(err.message);
      } else {
        setFormError('Unable to open dispute right now.');
      }
    }
  };

  const handleUploadEvidence = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSuccessNotice(null);

    const activeDisputeId = (disputeId || manualDisputeIdInput).trim();
    if (!activeDisputeId) {
      setFormError('Dispute ID is required to upload evidence.');
      return;
    }
    if (!evidenceFile) {
      setFormError('Please choose a file to upload as evidence.');
      return;
    }

    const fileError = validateFile(evidenceFile);
    if (fileError) {
      setFormError(fileError);
      return;
    }

    try {
      await uploadEvidenceMutation.mutateAsync({
        disputeId: activeDisputeId,
        file: evidenceFile,
        description: evidenceDescription,
      });
      setDisputeId(activeDisputeId);
      onDisputeCreated(booking.id, activeDisputeId);
      setEvidenceFile(null);
      setEvidenceDescription('');
      setSuccessNotice('Evidence uploaded and attached to the dispute.');
    } catch (err) {
      if (err instanceof ApiClientError) {
        setFormError(err.message);
      } else {
        setFormError('Failed to upload evidence. Please verify the Dispute ID and file.');
      }
    }
  };

  const isAlreadyDisputed = booking.status === 'disputed' && disputeId.length === 0;
  const activeDispute = disputeDetailQuery.data?.dispute;
  const evidenceList = disputeDetailQuery.data?.evidence ?? [];

  return (
    <ModalShell
      eyebrow="Escrow resolution"
      title={disputeId || isAlreadyDisputed ? 'Dispute & Evidence' : 'Open a Dispute'}
      subtitle={`Booking ${booking.bookingCode}`}
      onClose={onClose}
    >
      <div className="space-y-4">
        {formError ? (
          <div
            role="alert"
            className="rounded-xl border border-danger-line bg-danger-soft px-4 py-3 text-sm text-danger"
          >
            {formError}
          </div>
        ) : null}

        {successNotice ? (
          <div
            role="status"
            className="flex items-start gap-2.5 rounded-xl border border-trust-line bg-trust-soft px-4 py-3 text-sm text-trust"
          >
            <IconCheck className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{successNotice}</span>
          </div>
        ) : null}

        {disputeId.length === 0 && !isAlreadyDisputed ? (
          <form onSubmit={handleOpenDispute} className="space-y-4">
            <div>
              <label htmlFor="dispute-reason" className="mb-1.5 block text-xs font-bold text-ink-secondary">
                Dispute Reason (minimum 10 characters)
              </label>
              <textarea
                id="dispute-reason"
                required
                minLength={10}
                maxLength={2000}
                rows={4}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Describe what went wrong with the service..."
                className="hl-input"
              />
            </div>

            <div className="rounded-xl border border-line bg-linen/50 p-4">
              <p className="text-xs font-bold text-ink-secondary">
                Optional: Attach Initial Evidence
              </p>
              <p className="mt-0.5 text-[11px] text-ink-muted">
                PNG, JPEG, WebP ≤ 5 MB · PDF ≤ 10 MB
              </p>
              <div className="relative mt-2.5 rounded-xl border border-dashed border-line-strong bg-canvas px-4 py-4 text-center transition hover:border-pine hover:bg-pine-soft/30">
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,application/pdf,.png,.jpg,.jpeg,.webp,.pdf"
                  onChange={(e) => setEvidenceFile(e.target.files?.[0] ?? null)}
                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                />
                <p className="pointer-events-none text-xs font-bold text-ink">
                  {evidenceFile ? evidenceFile.name : 'Choose file or drop evidence here'}
                </p>
              </div>
              {evidenceFile ? (
                <input
                  type="text"
                  maxLength={500}
                  value={evidenceDescription}
                  onChange={(e) => setEvidenceDescription(e.target.value)}
                  placeholder="Optional description of this file"
                  className="hl-input mt-2.5"
                />
              ) : null}
            </div>

            <div className="flex justify-end gap-2.5 border-t border-line pt-4">
              <button type="button" onClick={onClose} className="hl-btn-secondary">
                Cancel
              </button>
              <button
                type="submit"
                disabled={openDisputeMutation.isPending || uploadEvidenceMutation.isPending}
                className="inline-flex items-center justify-center rounded-xl bg-danger px-4 py-2.5 text-sm font-semibold text-white shadow-card transition hover:bg-danger/90 disabled:opacity-55"
              >
                {openDisputeMutation.isPending ? 'Opening Dispute...' : 'Submit Dispute'}
              </button>
            </div>
          </form>
        ) : (
          <div className="space-y-5">
            {disputeDetailQuery.isLoading ? (
              <LoadingSkeleton rows={2} />
            ) : activeDispute ? (
              <div className="rounded-xl border border-line bg-linen/60 p-4 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="hl-num text-xs text-ink-muted">
                    Dispute {activeDispute.id}
                  </span>
                  <StatusBadge status={activeDispute.status} />
                </div>
                <p className="mt-2 leading-6 text-ink">{activeDispute.reason}</p>
                {evidenceList.length > 0 ? (
                  <div className="mt-3 border-t border-line pt-2.5">
                    <p className="hl-eyebrow text-[10px] text-ink-muted">
                      Uploaded evidence ({evidenceList.length})
                    </p>
                    <ul className="mt-1.5 space-y-1 text-xs text-ink-secondary">
                      {evidenceList.map((item) => (
                        <li key={item.id} className="flex items-center justify-between gap-2">
                          <span className="truncate font-medium">
                            {item.description ?? item.fileS3Key.split('/').pop()}
                          </span>
                          <span className="hl-num shrink-0 text-[11px] text-ink-muted">
                            {item.mimeType}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            ) : null}

            <form onSubmit={handleUploadEvidence} className="space-y-4">
              {disputeId.length === 0 ? (
                <div>
                  <label
                    htmlFor="dispute-id-input"
                    className="mb-1.5 block text-xs font-bold text-ink-secondary"
                  >
                    Dispute ID
                  </label>
                  <input
                    id="dispute-id-input"
                    type="text"
                    required
                    value={manualDisputeIdInput}
                    onChange={(e) => setManualDisputeIdInput(e.target.value)}
                    placeholder="Paste your Dispute UUID"
                    className="hl-input hl-num"
                  />
                </div>
              ) : null}

              <div>
                <label
                  htmlFor="dispute-evidence-file"
                  className="mb-1.5 block text-xs font-bold text-ink-secondary"
                >
                  Upload Evidence File (PNG, JPEG, WebP ≤ 5MB or PDF ≤ 10MB)
                </label>
                <div className="relative rounded-xl border border-dashed border-line-strong bg-canvas px-4 py-4 text-center transition hover:border-pine hover:bg-pine-soft/30">
                  <input
                    id="dispute-evidence-file"
                    type="file"
                    required
                    accept="image/png,image/jpeg,image/webp,application/pdf,.png,.jpg,.jpeg,.webp,.pdf"
                    onChange={(e) => setEvidenceFile(e.target.files?.[0] ?? null)}
                    className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                  />
                  <p className="pointer-events-none text-xs font-bold text-ink">
                    {evidenceFile ? evidenceFile.name : 'Drop evidence file here, or browse'}
                  </p>
                  <p className="pointer-events-none mt-1 text-[11px] text-ink-muted">
                    PNG, JPEG, WebP ≤ 5 MB · PDF ≤ 10 MB
                  </p>
                </div>
              </div>

              <div>
                <label
                  htmlFor="dispute-evidence-desc"
                  className="mb-1.5 block text-xs font-bold text-ink-secondary"
                >
                  Description (optional)
                </label>
                <input
                  id="dispute-evidence-desc"
                  type="text"
                  maxLength={500}
                  value={evidenceDescription}
                  onChange={(e) => setEvidenceDescription(e.target.value)}
                  placeholder="Photo of incomplete work, invoice, etc."
                  className="hl-input"
                />
              </div>

              <div className="flex justify-end gap-2.5 border-t border-line pt-4">
                <button type="button" onClick={onClose} className="hl-btn-secondary">
                  Done
                </button>
                <button
                  type="submit"
                  disabled={uploadEvidenceMutation.isPending}
                  className="hl-btn-primary"
                >
                  {uploadEvidenceMutation.isPending ? 'Uploading...' : 'Upload Evidence'}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </ModalShell>
  );
}
