import { FEE_BPS_BY_PLAN, formatMinorUsd, MAX_ACTIVE_SERVICES_BY_PLAN } from '@handylink/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { apiFetch } from '../../api/client';
import { IconCheck, IconClock, VerifiedProSealSvg } from '../../components/BrandSvg';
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

function PlanBenefit({ text, dark = false }: { text: string; dark?: boolean }) {
  return (
    <li className="flex items-start gap-2">
      <IconCheck
        className={`mt-0.5 h-4 w-4 shrink-0 ${dark ? 'text-[#E58A63]' : 'text-trust'}`}
      />
      <span>{text}</span>
    </li>
  );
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
  const isPro = plan === 'pro';
  return (
    <div
      className={
        isPro
          ? 'hl-blueprint-dark relative flex h-full flex-col overflow-hidden rounded-2xl border border-pine p-5 text-surface'
          : `flex h-full flex-col rounded-2xl border p-5 ${
              isCurrent
                ? 'border-copper-line bg-copper-soft/70 ring-1 ring-copper-line'
                : 'border-line bg-surface'
            }`
      }
    >
      {isPro ? (
        <span aria-hidden="true" className="absolute right-4 top-4 h-10 w-0.5 rounded-full bg-copper" />
      ) : null}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {isPro ? <VerifiedProSealSvg className="h-5 w-5" /> : null}
          <h3 className={`font-serif text-xl font-semibold ${isPro ? 'text-surface' : 'text-ink'}`}>
            {isPro ? 'Pro' : 'Free'}
          </h3>
        </div>
        {isCurrent ? (
          isPro ? (
            <span className="rounded-full bg-surface/10 px-2.5 py-0.5 text-[11px] font-bold text-surface ring-1 ring-inset ring-surface/20">
              Your plan
            </span>
          ) : (
            <StatusBadge status={plan} label="Your plan" />
          )
        ) : null}
      </div>
      <p className={`hl-num mt-3 text-2xl font-semibold ${isPro ? 'text-surface' : 'text-ink'}`}>
        {isPro ? formatMinorUsd(priceMinor) : '$0.00'}
        <span
          className={`ml-1 text-[13px] font-normal ${isPro ? 'text-surface/60' : 'text-ink-muted'}`}
        >
          {isPro ? '/mo' : '/ always'}
        </span>
      </p>
      <ul
        className={`mt-4 flex-1 space-y-2.5 text-[13px] ${
          isPro ? 'text-surface/80' : 'text-ink-secondary'
        }`}
      >
        {children}
      </ul>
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
    <div className="space-y-5">
      <FeedbackNotice feedback={feedback} />

      {isPastDue ? (
        <div
          role="alert"
          className="relative overflow-hidden rounded-2xl border border-amber-line bg-amber-soft p-5 text-ink"
        >
          <span
            aria-hidden="true"
            className="absolute left-0 top-0 h-full w-1 rounded-r bg-amber-warm"
          />
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3.5">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-line bg-surface text-amber-warm">
                <IconClock className="h-5 w-5" />
              </span>
              <div>
                <p className="hl-eyebrow text-amber-warm">7-Day Grace Period</p>
                <h2 className="mt-1 font-serif text-xl font-semibold text-ink">
                  Your Pro renewal payment failed
                </h2>
                <p className="mt-2 max-w-2xl text-[13px] leading-relaxed text-ink-secondary">
                  Update your payment method before{' '}
                  <strong className="text-ink">{formatUtcTimestamp(subscription.gracePeriodEndsAt)}</strong>{' '}
                  (
                  <span className="hl-num text-[12px] text-amber-warm">
                    gracePeriodEndsAt: {subscription.gracePeriodEndsAt ?? '-'}
                  </span>
                  ) to keep Pro benefits. If the grace period expires, your plan drops to Free, the
                  fee increases from 5% to 10%, and listings beyond the Free cap of 3 are paused.
                </p>
              </div>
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
        <div className="mb-5 rounded-xl border border-line bg-linen/50 px-4 py-3 text-[13px] leading-relaxed text-ink-secondary">
          <p>
            Current plan: <strong className="text-ink">{isPro ? 'Pro' : 'Free'}</strong> · Platform
            fee: <strong className="hl-num text-ink">{feeLabel(data.feeBps)}</strong> · Active
            listing limit: <strong className="hl-num text-ink">{data.maxActiveServices}</strong>
          </p>
          <p className="mt-1">
            Billing period ends: {formatUtcTimestamp(subscription.currentPeriodEnd)}
            {downgradeScheduled ? ' · Downgrade to Free already scheduled' : ''}
          </p>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <PlanCard plan="free" isCurrent={!isPro} priceMinor={0}>
            <PlanBenefit
              text={`${feeLabel(FEE_BPS_BY_PLAN.free)} platform fee (${FEE_BPS_BY_PLAN.free} bps)`}
            />
            <PlanBenefit text={`${MAX_ACTIVE_SERVICES_BY_PLAN.free} active services`} />
            <PlanBenefit text="No monthly charge" />
          </PlanCard>

          <PlanCard plan="pro" isCurrent={isPro} priceMinor={data.proPlanPriceMinor}>
            <PlanBenefit
              dark
              text={`${feeLabel(FEE_BPS_BY_PLAN.pro)} platform fee (${FEE_BPS_BY_PLAN.pro} bps)`}
            />
            <PlanBenefit dark text={`${MAX_ACTIVE_SERVICES_BY_PLAN.pro} active listings`} />
            <PlanBenefit dark text="Search boost in discovery results" />
            <PlanBenefit dark text={`${formatMinorUsd(data.proPlanPriceMinor)} per month`} />
          </PlanCard>
        </div>

        <div className="mt-6 grid gap-4 border-t border-line pt-5 sm:grid-cols-2">
          <div className="rounded-xl border border-line bg-surface p-4">
            <h3 className="text-sm font-semibold text-ink">Upgrade to Pro</h3>
            <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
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

          <div className="rounded-xl border border-line bg-surface p-4">
            <h3 className="text-sm font-semibold text-ink">Downgrade to Free</h3>
            <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
              One click, no hidden steps. Your Pro benefits stay active until{' '}
              <strong className="text-ink">{formatUtcTimestamp(subscription.currentPeriodEnd)}</strong>{' '}
              (currentPeriodEnd). At period end the fee changes from 5% → 10%, and more than 3 active
              listings are paused (the 3 most recently updated stay active). You can undo this before
              then.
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
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-dashed border-line bg-linen/40 p-4">
          <p className="text-[11px] leading-relaxed text-ink-muted">
            This helper is disabled in production environments by the API.
          </p>
          <button
            type="button"
            className="inline-flex items-center gap-2.5 rounded-full border border-line bg-surface px-3 py-1.5 text-[12px] font-semibold text-ink-secondary transition hover:border-copper-line hover:text-ink disabled:cursor-not-allowed disabled:opacity-55"
            disabled={simulateFailure.isPending || !isPro}
            onClick={() => simulateFailure.mutate()}
          >
            <span
              aria-hidden="true"
              className="relative h-4 w-7 rounded-full bg-linen ring-1 ring-line"
            >
              <span className="absolute left-0.5 top-0.5 h-3 w-3 rounded-full bg-copper" />
            </span>
            {simulateFailure.isPending ? 'Simulating…' : 'Simulate Renewal Failure'}
          </button>
        </div>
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
