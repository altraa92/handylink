import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { apiDownloadText } from '../../api/client';
import { useAdminPayouts, useDisbursePayout } from './api';
import type { EligiblePayoutProvider } from './types';
import { EmptyState, ErrorState, LoadingSkeleton, StatusBadge } from '../../components/States';
import {
  ErrorMessage,
  FormField,
  ModalShell,
  MoneyInput,
  SectionCard,
  SuccessMessage,
  formatDateTime,
  formatMoney,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
  tableClass,
  tablePrimaryActionClass,
  tableRowClass,
  tdClass,
  thClass,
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
  const totalPayableMinor = eligibleProviders.reduce(
    (sum, provider) => sum + provider.payableBalanceMinor,
    0,
  );
  const totalPaidMinor = completedPayouts.reduce((sum, payout) => sum + payout.amountMinor, 0);

  return (
    <div className="space-y-4">
      {notice ? <SuccessMessage message={notice} /> : null}
      {exportMutation.isError ? (
        <ErrorMessage message={exportMutation.error.message} />
      ) : null}

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
        <div className="relative overflow-hidden rounded-xl border border-line bg-surface p-3 shadow-card">
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-0.5 bg-pine/25" />
          <p className="hl-eyebrow text-ink-muted">Eligible Providers</p>
          <p className="hl-num mt-1 text-2xl leading-none font-semibold text-ink">
            {eligibleProviders.length}
          </p>
        </div>
        <div className="relative overflow-hidden rounded-xl border border-trust-line bg-trust-soft p-3 shadow-card">
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-0.5 bg-trust" />
          <p className="hl-eyebrow text-trust">Total Payable</p>
          <p className="hl-num mt-1 text-2xl leading-none font-semibold text-trust">
            {formatMoney(totalPayableMinor)}
          </p>
        </div>
        <div className="relative col-span-2 overflow-hidden rounded-xl border border-line bg-surface p-3 shadow-card sm:col-span-1">
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-0.5 bg-copper/50" />
          <p className="hl-eyebrow text-ink-muted">Paid to Date</p>
          <p className="hl-num mt-1 text-2xl leading-none font-semibold text-ink">
            {formatMoney(totalPaidMinor)}
          </p>
        </div>
      </div>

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
            <table className={tableClass}>
              <thead>
                <tr>
                  <th scope="col" className={thClass}>
                    Provider
                  </th>
                  <th scope="col" className={thClass}>
                    Stripe account
                  </th>
                  <th scope="col" className={`${thClass} text-right`}>
                    Payable balance
                  </th>
                  <th scope="col" className={`${thClass} text-right`}>
                    Action
                  </th>
                </tr>
              </thead>
              <tbody>
                {eligibleProviders.map((provider) => (
                  <tr key={provider.providerId} className={tableRowClass}>
                    <td className={tdClass}>
                      <p className="text-[12px] font-semibold text-ink">{provider.fullName}</p>
                      <p className="text-[10.5px] text-ink-muted">{provider.email}</p>
                    </td>
                    <td className={`${tdClass} hl-num text-[10.5px] text-ink-secondary`}>
                      {provider.stripeAccountId ?? 'manual adapter'}
                    </td>
                    <td className={`${tdClass} text-right`}>
                      <span className="hl-num text-[11.5px] font-bold text-trust">
                        {formatMoney(provider.payableBalanceMinor)}
                      </span>
                    </td>
                    <td className={`${tdClass} text-right`}>
                      <button
                        type="button"
                        onClick={() => openDisburse(provider)}
                        className={tablePrimaryActionClass}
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
        actions={
          <span className="hl-num rounded-full border border-line bg-linen px-2.5 py-1 text-[10.5px] font-semibold text-ink-secondary">
            {completedPayouts.length} paid
          </span>
        }
      >
        {completedPayouts.length === 0 ? (
          <EmptyState
            title="No completed payouts"
            description="Once a disbursement is marked paid it will be listed here with its external reference."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className={tableClass}>
              <thead>
                <tr>
                  <th scope="col" className={thClass}>
                    Payout
                  </th>
                  <th scope="col" className={thClass}>
                    Provider
                  </th>
                  <th scope="col" className={`${thClass} text-right`}>
                    Amount
                  </th>
                  <th scope="col" className={thClass}>
                    Adapter
                  </th>
                  <th scope="col" className={thClass}>
                    External reference
                  </th>
                  <th scope="col" className={thClass}>
                    Paid at
                  </th>
                  <th scope="col" className={thClass}>
                    Status
                  </th>
                </tr>
              </thead>
              <tbody>
                {completedPayouts.map((payout) => (
                  <tr key={payout.id} className={tableRowClass}>
                    <td className={`${tdClass} hl-num text-[10.5px] text-ink-secondary`}>
                      {payout.id.slice(0, 8)}…
                    </td>
                    <td className={tdClass}>
                      {providerNameById.get(payout.providerId) ?? (
                        <span className="hl-num text-[10.5px]">
                          {payout.providerId.slice(0, 8)}…
                        </span>
                      )}
                    </td>
                    <td className={`${tdClass} text-right`}>
                      <span className="hl-num text-[11px] font-bold text-ink">
                        {formatMoney(payout.amountMinor)}
                      </span>{' '}
                      <span className="text-[9.5px] font-medium text-ink-faint uppercase">
                        {payout.currency}
                      </span>
                    </td>
                    <td className={`${tdClass} text-[11px] text-ink-secondary`}>
                      {payout.paymentProvider}
                    </td>
                    <td className={`${tdClass} hl-num text-[10.5px] text-ink-muted`}>
                      {payout.externalTransferId ?? '—'}
                    </td>
                    <td className={tdClass}>
                      <span className="hl-num text-[10.5px] text-ink-secondary">
                        {formatDateTime(payout.paidAt)}
                      </span>
                    </td>
                    <td className={tdClass}>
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
        <ModalShell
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

            <dl className="grid grid-cols-2 gap-2.5 rounded-xl border border-line bg-linen/50 p-3.5">
              <div>
                <dt className="hl-eyebrow text-ink-muted">Available balance</dt>
                <dd className="hl-num mt-0.5 text-sm font-semibold text-trust">
                  {formatMoney(disburseTarget.payableBalanceMinor)}
                </dd>
              </div>
              <div>
                <dt className="hl-eyebrow text-ink-muted">Destination</dt>
                <dd className="hl-num mt-0.5 truncate text-[11px] text-ink-secondary">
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

            <p className={`text-[10.5px] leading-4 ${amountValid ? 'text-ink-muted' : 'text-danger'}`}>
              {amountValid
                ? 'The payout posts Dr provider_payable / Cr payouts_disbursed and keeps the booking equation intact.'
                : 'Enter an amount greater than zero and within the available payable balance.'}
            </p>
          </div>
        </ModalShell>
      ) : null}
    </div>
  );
}
