import { useState, type FormEvent } from 'react';
import { ApiClientError } from '../../api/client';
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
      title={disputeId || isAlreadyDisputed ? 'Dispute & Evidence' : 'Open a Dispute'}
      subtitle={`Booking ${booking.bookingCode}`}
      onClose={onClose}
    >
      <div className="space-y-5">
        {formError ? (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
          >
            {formError}
          </div>
        ) : null}

        {successNotice ? (
          <div
            role="status"
            className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
          >
            {successNotice}
          </div>
        ) : null}

        {disputeId.length === 0 && !isAlreadyDisputed ? (
          <form onSubmit={handleOpenDispute} className="space-y-4">
            <div>
              <label htmlFor="dispute-reason" className="block text-sm font-medium text-slate-700">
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
                className="mt-1.5 block w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 shadow-xs outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <p className="text-xs font-semibold text-slate-700">
                Optional: Attach Initial Evidence (PNG/JPEG/WebP ≤ 5MB, PDF ≤ 10MB)
              </p>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,application/pdf,.png,.jpg,.jpeg,.webp,.pdf"
                onChange={(e) => setEvidenceFile(e.target.files?.[0] ?? null)}
                className="mt-2 block w-full text-xs text-slate-700 file:mr-3 file:rounded-lg file:border-0 file:bg-indigo-600 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white"
              />
              {evidenceFile ? (
                <input
                  type="text"
                  maxLength={500}
                  value={evidenceDescription}
                  onChange={(e) => setEvidenceDescription(e.target.value)}
                  placeholder="Optional description of this file"
                  className="mt-2 block w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900"
                />
              ) : null}
            </div>

            <div className="flex justify-end gap-3 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={openDisputeMutation.isPending || uploadEvidenceMutation.isPending}
                className="rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-rose-700 disabled:opacity-60"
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
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs text-slate-500">
                    Dispute ID: {activeDispute.id}
                  </span>
                  <StatusBadge status={activeDispute.status} />
                </div>
                <p className="mt-2 text-slate-800">{activeDispute.reason}</p>
                {evidenceList.length > 0 ? (
                  <div className="mt-3 border-t border-slate-200 pt-2.5">
                    <p className="text-xs font-semibold text-slate-600">
                      Uploaded Evidence ({evidenceList.length})
                    </p>
                    <ul className="mt-1.5 space-y-1 text-xs text-slate-700">
                      {evidenceList.map((item) => (
                        <li key={item.id} className="flex items-center justify-between gap-2">
                          <span className="truncate">
                            {item.description ?? item.fileS3Key.split('/').pop()}
                          </span>
                          <span className="shrink-0 font-mono text-[11px] text-slate-500">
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
                    className="block text-sm font-medium text-slate-700"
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
                    className="mt-1.5 block w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm font-mono text-slate-900"
                  />
                </div>
              ) : null}

              <div>
                <label
                  htmlFor="dispute-evidence-file"
                  className="block text-sm font-medium text-slate-700"
                >
                  Upload Evidence File (PNG, JPEG, WebP ≤ 5MB or PDF ≤ 10MB)
                </label>
                <input
                  id="dispute-evidence-file"
                  type="file"
                  required
                  accept="image/png,image/jpeg,image/webp,application/pdf,.png,.jpg,.jpeg,.webp,.pdf"
                  onChange={(e) => setEvidenceFile(e.target.files?.[0] ?? null)}
                  className="mt-1.5 block w-full cursor-pointer rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-700 file:mr-4 file:rounded-lg file:border-0 file:bg-indigo-600 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white"
                />
              </div>

              <div>
                <label
                  htmlFor="dispute-evidence-desc"
                  className="block text-sm font-medium text-slate-700"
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
                  className="mt-1.5 block w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900"
                />
              </div>

              <div className="flex justify-end gap-3 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Done
                </button>
                <button
                  type="submit"
                  disabled={uploadEvidenceMutation.isPending}
                  className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:opacity-60"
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
