import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { apiDownloadText } from '../../api/client';
import { useAdminPayouts, useDisbursePayout } from './api';
import type { EligiblePayoutProvider } from './types';
import { EmptyState, ErrorState, LoadingSkeleton, StatusBadge } from '../../components/States';
import {
  ErrorMessage,
  FormField,
  Modal,
  MoneyInput,
  SectionCard,
  SuccessMessage,
  formatDateTime,
  formatMoney,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
} from './ui';

function triggerTextDownload(fileName: string, contents: string, mimeType: string): void {
  const blob = new Blob([contents], { type: mimeType });
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = fileName;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(objectUrl);
}

export function PayoutsTab() {
  const payoutsQuery = useAdminPayouts();
  const disburseMutation = useDisbursePayout();

  const [disburseTarget, setDisburseTarget] = useState<EligiblePayoutProvider | null>(null);
  const [amountMinor, setAmountMinor] = useState<number | null>(null);
  const [manualRef, setManualRef] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  const exportMutation = useMutation({
    mutationFn: () => apiDownloadText('/api/v1/admin/payouts/export.csv'),
    onSuccess: (csv) => {
      triggerTextDownload('admin-payouts-batch.csv', csv, 'text/csv;charset=utf-8');
      setNotice('Payout batch CSV exported.');
    },
  });

  const openDisburse = (provider: EligiblePayoutProvider) => {
    setDisburseTarget(provider);
    setAmountMinor(provider.payableBalanceMinor);
    setManualRef('');
    disburseMutation.reset();
  };

  const closeDisburse = () => {
    setDisburseTarget(null);
    setManualRef('');
  };

  const amountValid =
    amountMinor !== null &&
    amountMinor > 0 &&
    (disburseTarget === null || amountMinor <= disburseTarget.payableBalanceMinor);

  const submitDisburse = () => {
    if (!disburseTarget || !amountValid) return;
    const trimmedRef = manualRef.trim();
    setNotice(null);
    disburseMutation.mutate(
      {
        providerId: disburseTarget.providerId,
        amountMinor,
        ...(trimmedRef.length > 0 ? { manualRef: trimmedRef } : {}),
      },
      {
        onSuccess: () => {
          setNotice(`Payout recorded for ${disburseTarget.fullName}.`);
          closeDisburse();
        },
      },
    );
  };

  if (payoutsQuery.isPending) {
    return <LoadingSkeleton rows={5} />;
  }

  if (payoutsQuery.isError) {
    return (
      <ErrorState
        title="Could not load payouts"
        message={payoutsQuery.error.message}
        onRetry={() => {
          void payoutsQuery.refetch();
        }}
      />
    );
  }

  const eligibleProviders = payoutsQuery.data?.eligibleProviders ?? [];
  const completedPayouts = (payoutsQuery.data?.payouts ?? []).filter(
    (payout) => payout.status === 'paid',
  );
  const providerNameById = new Map(
    eligibleProviders.map((provider) => [provider.providerId, provider.fullName]),
  );

  return (
    <div className="space-y-4">
      {notice ? <SuccessMessage message={notice} /> : null}
      {exportMutation.isError ? (
        <ErrorMessage message={exportMutation.error.message} />
      ) : null}

      <SectionCard
        title="Eligible Providers"
        description="Providers with a positive payable balance. Disbursements call the configured payment adapter and post the immutable payout ledger transaction."
        actions={
          <button
            type="button"
            onClick={() => exportMutation.mutate()}
            disabled={exportMutation.isPending}
            className={secondaryButtonClass}
          >
            {exportMutation.isPending ? 'Exporting…' : 'Export Batch CSV'}
          </button>
        }
      >
        {eligibleProviders.length === 0 ? (
          <EmptyState
            title="No eligible providers"
            description="Every provider has a zero or negative payable balance. Released escrow will surface here."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead>
                <tr className="text-[11px] uppercase tracking-wide text-slate-500">
                  <th scope="col" className="px-3 py-2 font-semibold">
                    Provider
                  </th>
                  <th scope="col" className="px-3 py-2 font-semibold">
                    Stripe account
                  </th>
                  <th scope="col" className="px-3 py-2 font-semibold">
                    Payable balance
                  </th>
                  <th scope="col" className="px-3 py-2 text-right font-semibold">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {eligibleProviders.map((provider) => (
                  <tr key={provider.providerId} className="hover:bg-slate-50">
                    <td className="px-3 py-3">
                      <p className="font-semibold text-slate-900">{provider.fullName}</p>
                      <p className="text-[11px] text-slate-500">{provider.email}</p>
                    </td>
                    <td className="px-3 py-3 font-mono text-[11px] text-slate-600">
                      {provider.stripeAccountId ?? 'manual adapter'}
                    </td>
                    <td className="px-3 py-3 font-mono font-bold text-emerald-700">
                      {formatMoney(provider.payableBalanceMinor)}
                    </td>
                    <td className="px-3 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => openDisburse(provider)}
                        className={primaryButtonClass}
                      >
                        Disburse / Mark Paid
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>

      <SectionCard
        title="Completed Payout History"
        description="Payouts the provider has been paid out for, newest first."
      >
        {completedPayouts.length === 0 ? (
          <EmptyState
            title="No completed payouts"
            description="Once a disbursement is marked paid it will be listed here with its external reference."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead>
                <tr className="text-[11px] uppercase tracking-wide text-slate-500">
                  <th scope="col" className="px-3 py-2 font-semibold">
                    Payout
                  </th>
                  <th scope="col" className="px-3 py-2 font-semibold">
                    Provider
                  </th>
                  <th scope="col" className="px-3 py-2 font-semibold">
                    Amount
                  </th>
                  <th scope="col" className="px-3 py-2 font-semibold">
                    Adapter
                  </th>
                  <th scope="col" className="px-3 py-2 font-semibold">
                    External reference
                  </th>
                  <th scope="col" className="px-3 py-2 font-semibold">
                    Paid at
                  </th>
                  <th scope="col" className="px-3 py-2 font-semibold">
                    Status
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {completedPayouts.map((payout) => (
                  <tr key={payout.id} className="hover:bg-slate-50">
                    <td className="px-3 py-3 font-mono text-[11px] text-slate-700">
                      {payout.id.slice(0, 8)}…
                    </td>
                    <td className="px-3 py-3">
                      {providerNameById.get(payout.providerId) ?? (
                        <span className="font-mono text-[11px]">{payout.providerId.slice(0, 8)}…</span>
                      )}
                    </td>
                    <td className="px-3 py-3 font-mono font-bold text-slate-900">
                      {formatMoney(payout.amountMinor)}{' '}
                      <span className="text-[10px] font-normal uppercase text-slate-500">
                        {payout.currency}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-slate-700">{payout.paymentProvider}</td>
                    <td className="px-3 py-3 font-mono text-[11px] text-slate-600">
                      {payout.externalTransferId ?? '—'}
                    </td>
                    <td className="px-3 py-3 text-slate-600">{formatDateTime(payout.paidAt)}</td>
                    <td className="px-3 py-3">
                      <StatusBadge status={payout.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>

      {disburseTarget ? (
        <Modal
          title={`Disburse payout — ${disburseTarget.fullName}`}
          description="Uses the active payment adapter. The provider payable balance is locked with FOR UPDATE to prevent double-spending."
          onClose={closeDisburse}
          footer={
            <>
              <button type="button" onClick={closeDisburse} className={secondaryButtonClass}>
                Cancel
              </button>
              <button
                type="button"
                onClick={submitDisburse}
                disabled={disburseMutation.isPending || !amountValid}
                className={primaryButtonClass}
              >
                {disburseMutation.isPending ? 'Disbursing…' : 'Disburse / Mark Paid'}
              </button>
            </>
          }
        >
          <div className="space-y-4">
            {disburseMutation.isError ? (
              <ErrorMessage message={disburseMutation.error.message} />
            ) : null}

            <dl className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
              <div>
                <dt className="text-slate-500">Available balance</dt>
                <dd className="font-mono font-bold text-emerald-700">
                  {formatMoney(disburseTarget.payableBalanceMinor)}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Destination</dt>
                <dd className="truncate font-mono text-[11px] text-slate-800">
                  {disburseTarget.stripeAccountId ?? 'Manual adapter'}
                </dd>
              </div>
            </dl>

            <MoneyInput
              id="payout-amount"
              label="Amount to disburse"
              valueMinor={amountMinor}
              onChange={setAmountMinor}
              required
              hint="Must be greater than zero and cannot exceed the available payable balance."
            />

            <FormField
              label="Manual reference"
              htmlFor="payout-manual-ref"
              hint="Optional bank transfer or external reference, stored on the payout record."
            >
              <input
                id="payout-manual-ref"
                type="text"
                value={manualRef}
                onChange={(event) => setManualRef(event.target.value)}
                className={inputClass}
                placeholder="e.g. ACH-2026-000123"
              />
            </FormField>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
