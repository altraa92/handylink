import { formatMinorUsd, MAX_ACTIVE_SERVICES_BY_PLAN } from '@handylink/shared';
import { useState, type ReactNode } from 'react';
import { StatusBadge } from '../../components/States';
import { describeError, useProviderDashboard, useProviderPayouts } from './api';
import { BookingsTab } from './BookingsTab';
import { EarningsTab } from './EarningsTab';
import { OnboardingTab } from './OnboardingTab';
import { ScheduleTab } from './ScheduleTab';
import { ServicesTab } from './ServicesTab';
import { SubscriptionTab } from './SubscriptionTab';
import { CapMeter } from './ui';

const TABS = [
  { id: 'onboarding', label: 'Onboarding & KYC' },
  { id: 'services', label: 'Services' },
  { id: 'schedule', label: 'Schedule' },
  { id: 'bookings', label: 'Bookings' },
  { id: 'earnings', label: 'Earnings & Payouts' },
  { id: 'subscription', label: 'Subscription' },
] as const;

type TabId = (typeof TABS)[number]['id'];

function KpiCell({
  label,
  children,
  footnote,
}: {
  label: string;
  children: ReactNode;
  footnote?: string;
}) {
  return (
    <div className="bg-white px-4 py-3.5">
      <p className="text-xs text-neutral-500">{label}</p>
      <div className="mt-1.5 flex min-h-6 items-center">{children}</div>
      {footnote ? <p className="mt-1 text-[11px] text-neutral-400">{footnote}</p> : null}
    </div>
  );
}

/** Full provider dashboard: onboarding, listings, schedule, bookings, earnings and plan. */
export function ProviderDashboardPage() {
  const [activeTab, setActiveTab] = useState<TabId>('onboarding');

  const dashboard = useProviderDashboard();
  const payouts = useProviderPayouts();
  const profile = dashboard.data?.profile;
  const plan = profile?.planTier ?? 'free';
  const isPro = plan === 'pro';
  const activeServiceCount = dashboard.data?.activeServiceCount ?? 0;
  const maxActiveServices = MAX_ACTIVE_SERVICES_BY_PLAN[plan];
  const payableBalanceMinor = payouts.data?.payableBalanceMinor ?? 0;
  const isNegativeBalance = payouts.data?.isNegativeBalance === true;

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:py-8">
      <header className="mb-5">
        <h1 className="font-display text-2xl font-bold tracking-tight text-neutral-900 sm:text-3xl">
          Provider Studio
        </h1>
        <p className="mt-1 text-sm text-neutral-500">
          Manage verification, service listings, weekly availability, bookings, and payouts.
        </p>
      </header>

      <div className="mb-6 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-neutral-200 bg-neutral-200 lg:grid-cols-4">
        <KpiCell label="Verification" footnote="KYC status">
          {profile ? (
            <StatusBadge status={profile.kycStatus} />
          ) : (
            <span className="hl-num text-sm text-neutral-400" title={describeError(dashboard.error)}>
              -
            </span>
          )}
        </KpiCell>

        <KpiCell
          label="Active plan"
          footnote={isPro ? '5% platform fee · 25 listings' : '10% fee · 3 listings'}
        >
          <span className="text-sm font-semibold text-neutral-900">
            {isPro ? 'Pro' : 'Free'}
          </span>
        </KpiCell>

        <KpiCell label="Active services" footnote="Against your plan listing cap">
          <div className="w-full max-w-[150px]">
            <CapMeter count={activeServiceCount} max={maxActiveServices} compact />
          </div>
        </KpiCell>

        <KpiCell label="Payable balance" footnote="Net of fees and dispute offsets">
          <span
            className={`hl-num text-lg font-semibold ${isNegativeBalance ? 'text-red-600' : 'text-neutral-900'}`}
            title={describeError(payouts.error)}
          >
            {payouts.data ? formatMinorUsd(payableBalanceMinor) : '-'}
          </span>
        </KpiCell>
      </div>

      <nav
        role="tablist"
        aria-label="Provider dashboard sections"
        className="hl-no-scrollbar mb-6 flex gap-6 overflow-x-auto border-b border-neutral-200"
      >
        {TABS.map((tab) => {
          const selected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={`provider-panel-${tab.id}`}
              onClick={() => setActiveTab(tab.id)}
              className={`shrink-0 border-b-2 pb-3 text-sm font-medium whitespace-nowrap transition ${
                selected
                  ? 'border-neutral-900 text-neutral-900'
                  : 'border-transparent text-neutral-500 hover:border-neutral-300 hover:text-neutral-900'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </nav>

      <div id={`provider-panel-${activeTab}`} role="tabpanel" className="min-h-80">
        {activeTab === 'onboarding' ? <OnboardingTab /> : null}
        {activeTab === 'services' ? <ServicesTab /> : null}
        {activeTab === 'schedule' ? <ScheduleTab /> : null}
        {activeTab === 'bookings' ? <BookingsTab /> : null}
        {activeTab === 'earnings' ? <EarningsTab /> : null}
        {activeTab === 'subscription' ? <SubscriptionTab /> : null}
      </div>
    </div>
  );
}
