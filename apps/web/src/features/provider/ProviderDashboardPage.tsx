import { formatMinorUsd, MAX_ACTIVE_SERVICES_BY_PLAN } from '@handylink/shared';
import { useState, type ReactNode } from 'react';
import { VerifiedProSealSvg } from '../../components/BrandSvg';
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
    <div className="bg-surface px-4 py-3.5">
      <p className="hl-eyebrow text-ink-muted">{label}</p>
      <div className="mt-2 flex min-h-6 items-center">{children}</div>
      {footnote ? <p className="mt-1.5 text-[11px] text-ink-muted">{footnote}</p> : null}
    </div>
  );
}

/** Full provider dashboard: onboarding, listings, schedule, bookings, earnings and plan. */
export function ProviderDashboardPage() {
  const [activeTab, setActiveTab] = useState<TabId>('onboarding');

  // Kept warm for the executive status strip; each tab still owns its own view state.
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
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <header className="mb-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="hl-eyebrow flex items-center gap-2 text-copper">
              <span aria-hidden="true" className="h-px w-5 bg-copper" />
              Provider workspace
            </p>
            <h1 className="mt-1.5 font-serif text-3xl leading-none text-ink sm:text-[34px]">
              Provider Studio
            </h1>
            <p className="mt-2 max-w-2xl text-[13px] leading-relaxed text-ink-secondary">
              Verification, listings, availability, bookings and payouts — all in one place.
            </p>
          </div>
          <span className="inline-flex items-center gap-2 rounded-full border border-trust-line bg-trust-soft px-3 py-1.5 text-[11px] font-semibold text-trust">
            <span className="h-1.5 w-1.5 rounded-full bg-trust" aria-hidden="true" />
            Studio live
          </span>
        </div>
      </header>

      <div className="hl-card mb-5 grid grid-cols-2 gap-px overflow-hidden bg-line lg:grid-cols-4">
        <KpiCell label="Verification" footnote="KYC status">
          {profile ? (
            <StatusBadge status={profile.kycStatus} />
          ) : (
            <span className="hl-num text-sm text-ink-muted" title={describeError(dashboard.error)}>
              —
            </span>
          )}
        </KpiCell>

        <KpiCell label="Active plan" footnote={isPro ? '5% platform fee · 25 listings' : '10% fee · 3 listings'}>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold ring-1 ring-inset ${
              isPro
                ? 'border border-copper-line bg-pine text-surface ring-pine'
                : 'bg-linen text-ink-secondary ring-line'
            }`}
          >
            {isPro ? <VerifiedProSealSvg className="h-3.5 w-3.5" /> : null}
            {isPro ? 'Verified Pro' : 'Free'}
          </span>
        </KpiCell>

        <KpiCell label="Active services" footnote="Against your plan listing cap">
          <div className="w-full max-w-[150px]">
            <CapMeter count={activeServiceCount} max={maxActiveServices} compact />
          </div>
        </KpiCell>

        <KpiCell label="Payable balance" footnote="Net of fees and dispute offsets">
          <span
            className={`hl-num text-lg font-semibold ${isNegativeBalance ? 'text-danger' : 'text-ink'}`}
            title={describeError(payouts.error)}
          >
            {payouts.data ? formatMinorUsd(payableBalanceMinor) : '—'}
          </span>
        </KpiCell>
      </div>

      <nav
        role="tablist"
        aria-label="Provider dashboard sections"
        className="hl-no-scrollbar mb-4 flex gap-1 overflow-x-auto rounded-xl border border-line bg-linen p-1"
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
              className={`inline-flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-[13px] font-semibold transition ${
                selected
                  ? 'bg-surface text-ink shadow-card'
                  : 'text-ink-secondary hover:bg-surface/70 hover:text-ink'
              }`}
            >
              {selected ? (
                <span className="h-1.5 w-1.5 rounded-full bg-copper" aria-hidden="true" />
              ) : null}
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
