import { FEE_BPS_BY_PLAN, formatMinorUsd, MAX_ACTIVE_SERVICES_BY_PLAN } from '@handylink/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { apiFetch } from '../../api/client';
import { StatusBadge } from '../../components/States';
import {
  describeError,
  formatUtcTimestamp,
  providerKeys,
  useProviderSubscription,
} from './api';
import type { ProviderSubscriptionRecordDto, ProviderSubscriptionResponse } from './types';
import {
  FeedbackNotice,
  primaryButtonClass,
  secondaryButtonClass,
  SectionCard,
  TabStateView,
  type Feedback,
} from './ui';

function feeLabel(feeBps: number): string {
  return `${(feeBps / 100).toFixed(feeBps % 100 === 0 ? 0 : 1)}%`;
}

function PlanCard({
  plan,
  isCurrent,
  priceMinor,
  children,
}: {
  plan: 'free' | 'pro';
  isCurrent: boolean;
  priceMinor: number;
  children: ReactNode;
}) {
  return (
    <div
      className={`flex h-full flex-col rounded-2xl border p-5 ${
        isCurrent ? 'border-indigo-400 bg-indigo-50/50 ring-2 ring-indigo-100' : 'border-slate-200 bg-white'
      }`}
    >
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-lg font-bold text-slate-900">
          {plan === 'pro' ? 'Pro' : 'Free'}
        </h3>
        {isCurrent ? <StatusBadge status={plan} label="Your plan" /> : null}
      </div>
      <p className="mt-2 text-2xl font-bold text-slate-900">
        {plan === 'free' ? '$0.00' : formatMinorUsd(priceMinor)}
        <span className="text-sm font-normal text-slate-500">
          {plan === 'free' ? ' / always' : ' / month'}
        </span>
      </p>
      <ul className="mt-4 space-y-2 text-sm text-slate-700">{children}</ul>
    </div>
  );
}

function SubscriptionContent({
  data,
}: {
  data: ProviderSubscriptionResponse;
}) {
  const queryClient = useQueryClient();
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const { subscription } = data;

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: providerKeys.subscription });
    void queryClient.invalidateQueries({ queryKey: providerKeys.dashboard });
  };

  const handleSuccess = (message: string) => {
    setFeedback({ kind: 'success', text: message });
    refresh();
  };

  const handleError = (error: unknown) => setFeedback({ kind: 'error', text: describeError(error) });

  const upgrade = useMutation({
    mutationFn: () =>
      apiFetch<{ subscription: ProviderSubscriptionRecordDto; proratedAmountMinor: number }>(
        '/api/v1/provider/subscription/upgrade',
        { method: 'POST', body: { plan: 'pro' } },
      ),
    onSuccess: (result) =>
      handleSuccess(
        result.proratedAmountMinor > 0
          ? `Pro is active. Prorated charge: ${formatMinorUsd(result.proratedAmountMinor)}.`
          : 'Pro is active. No prorated charge was needed.',
      ),
    onError: handleError,
  });

  const downgrade = useMutation({
    mutationFn: () =>
      apiFetch<{ subscription: ProviderSubscriptionRecordDto }>(
        '/api/v1/provider/subscription/downgrade',
        { method: 'POST', body: { plan: 'free' } },
      ),
    onSuccess: () => handleSuccess('Downgrade to Free scheduled for the end of your billing period.'),
    onError: handleError,
  });

  const recover = useMutation({
    mutationFn: () =>
      apiFetch<{ subscription: ProviderSubscriptionRecordDto; recovered: boolean }>(
        '/api/v1/provider/subscription/update-payment-method',
        { method: 'POST', body: {} },
      ),
    onSuccess: (result) =>
      handleSuccess(
        result.recovered
          ? 'Payment method updated. Your Pro subscription has been recovered.'
          : 'Payment method updated.',
      ),
    onError: handleError,
  });

  const simulateFailure = useMutation({
    mutationFn: () =>
      apiFetch<{ subscription: ProviderSubscriptionRecordDto }>(
        '/api/v1/provider/subscription/simulate-renewal-failure',
        { method: 'POST', body: {} },
      ),
    onSuccess: () => handleSuccess('Test renewal failure applied. The 7-day grace period is now active.'),
    onError: handleError,
  });

  const isPastDue = subscription.status === 'past_due';
  const isPro = subscription.plan === 'pro';
  const downgradeScheduled = subscription.scheduledPlan === 'free';

  return (
    <div className="space-y-6">
      <FeedbackNotice feedback={feedback} />

      {isPastDue ? (
        <div role="alert" className="rounded-2xl border-2 border-amber-300 bg-amber-50 p-5 text-amber-950">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-amber-700">
                7-Day Grace Period
              </p>
              <h2 className="mt-1 text-lg font-bold">Your Pro renewal payment failed</h2>
              <p className="mt-2 max-w-2xl text-sm">
                Update your payment method before{' '}
                <strong>{formatUtcTimestamp(subscription.gracePeriodEndsAt)}</strong> (
                <span className="font-mono">gracePeriodEndsAt: {subscription.gracePeriodEndsAt ?? '—'}</span>
                ) to keep Pro benefits. If the grace period expires, your plan drops to Free, the fee
                increases from 5% to 10%, and listings beyond the Free cap of 3 are paused.
              </p>
            </div>
            <button
              type="button"
              className={primaryButtonClass}
              disabled={recover.isPending}
              onClick={() => recover.mutate()}
            >
              {recover.isPending ? 'Updating…' : 'Update Payment Method & Recover Pro'}
            </button>
          </div>
        </div>
      ) : null}

      <SectionCard
        title="Subscription"
        description="Change plans any time. Downgrades take effect at the end of the current period."
        actions={<StatusBadge status={subscription.status} />}
      >
        <div className="mb-5 text-sm text-slate-600">
          <p>
            Current plan: <strong className="text-slate-900">{isPro ? 'Pro' : 'Free'}</strong> ·
            Platform fee: <strong className="text-slate-900">{feeLabel(data.feeBps)}</strong> ·
            Active listing limit: <strong className="text-slate-900">{data.maxActiveServices}</strong>
          </p>
          <p className="mt-1">
            Billing period ends: {formatUtcTimestamp(subscription.currentPeriodEnd)}
            {downgradeScheduled ? ' · Downgrade to Free already scheduled' : ''}
          </p>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <PlanCard plan="free" isCurrent={!isPro} priceMinor={0}>
            <li className="flex items-start gap-2">
              <span aria-hidden="true">✓</span>
              <span>
                {feeLabel(FEE_BPS_BY_PLAN.free)} platform fee ({FEE_BPS_BY_PLAN.free} bps)
              </span>
            </li>
            <li className="flex items-start gap-2">
              <span aria-hidden="true">✓</span>
              <span>{MAX_ACTIVE_SERVICES_BY_PLAN.free} active services</span>
            </li>
            <li className="flex items-start gap-2">
              <span aria-hidden="true">✓</span>
              <span>No monthly charge</span>
            </li>
          </PlanCard>

          <PlanCard plan="pro" isCurrent={isPro} priceMinor={data.proPlanPriceMinor}>
            <li className="flex items-start gap-2">
              <span aria-hidden="true">✓</span>
              <span>
                {feeLabel(FEE_BPS_BY_PLAN.pro)} platform fee ({FEE_BPS_BY_PLAN.pro} bps)
              </span>
            </li>
            <li className="flex items-start gap-2">
              <span aria-hidden="true">✓</span>
              <span>{MAX_ACTIVE_SERVICES_BY_PLAN.pro} active services</span>
            </li>
            <li className="flex items-start gap-2">
              <span aria-hidden="true">✓</span>
              <span>Search boost in discovery results</span>
            </li>
            <li className="flex items-start gap-2">
              <span aria-hidden="true">✓</span>
              <span>{formatMinorUsd(data.proPlanPriceMinor)} per month</span>
            </li>
          </PlanCard>
        </div>

        <div className="mt-6 grid gap-4 border-t border-slate-100 pt-5 sm:grid-cols-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Upgrade to Pro</h3>
            <p className="mt-1 text-xs text-slate-600">
              Immediate prorated billing for the remainder of your current period.
            </p>
            <button
              type="button"
              className={`${primaryButtonClass} mt-3`}
              disabled={upgrade.isPending || isPro}
              onClick={() => upgrade.mutate()}
            >
              {upgrade.isPending ? 'Upgrading…' : 'Upgrade to Pro (Immediate Prorated)'}
            </button>
          </div>

          <div>
            <h3 className="text-sm font-semibold text-slate-900">Downgrade to Free</h3>
            <p className="mt-1 text-xs text-slate-600">
              One click, no hidden steps. Your Pro benefits stay active until{' '}
              <strong>{formatUtcTimestamp(subscription.currentPeriodEnd)}</strong> (currentPeriodEnd).
              At period end the fee changes from 5% → 10%, and more than 3 active listings are paused
              (the 3 most recently updated stay active). You can undo this before then.
            </p>
            <button
              type="button"
              className={`${secondaryButtonClass} mt-3`}
              disabled={downgrade.isPending || !isPro || downgradeScheduled}
              onClick={() => downgrade.mutate()}
            >
              {downgrade.isPending
                ? 'Scheduling…'
                : downgradeScheduled
                  ? 'Downgrade already scheduled'
                  : '1-Click Downgrade to Free'}
            </button>
          </div>
        </div>
      </SectionCard>

      <SectionCard
        title="Test-mode helper"
        description="Development / QA only: simulate a failed Pro renewal to exercise the 7-day grace period."
      >
        <button
          type="button"
          className={secondaryButtonClass}
          disabled={simulateFailure.isPending || !isPro}
          onClick={() => simulateFailure.mutate()}
        >
          {simulateFailure.isPending ? 'Simulating…' : 'Simulate Renewal Failure'}
        </button>
        <p className="mt-2 text-xs text-slate-500">
          This helper is disabled in production environments by the API.
        </p>
      </SectionCard>
    </div>
  );
}

export function SubscriptionTab() {
  const subscriptionQuery = useProviderSubscription();

  return (
    <TabStateView
      isLoading={subscriptionQuery.isPending}
      isError={subscriptionQuery.isError}
      errorMessage={describeError(subscriptionQuery.error)}
      onRetry={() => void subscriptionQuery.refetch()}
      isEmpty={!subscriptionQuery.data}
      emptyTitle="Subscription unavailable"
      emptyDescription="Your subscription details could not be loaded. Please try again."
      skeletonVariant="detail"
      skeletonRows={2}
    >
      {subscriptionQuery.data ? <SubscriptionContent data={subscriptionQuery.data} /> : null}
    </TabStateView>
  );
}
