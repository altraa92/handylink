import { useState } from 'react';
import { BookingsTab } from './BookingsTab';
import { EarningsTab } from './EarningsTab';
import { OnboardingTab } from './OnboardingTab';
import { ScheduleTab } from './ScheduleTab';
import { ServicesTab } from './ServicesTab';
import { SubscriptionTab } from './SubscriptionTab';

const TABS = [
  { id: 'onboarding', label: 'Onboarding & KYC' },
  { id: 'services', label: 'Services' },
  { id: 'schedule', label: 'Schedule' },
  { id: 'bookings', label: 'Bookings' },
  { id: 'earnings', label: 'Earnings & Payouts' },
  { id: 'subscription', label: 'Subscription' },
] as const;

type TabId = (typeof TABS)[number]['id'];

/** Full provider dashboard: onboarding, listings, schedule, bookings, earnings and plan. */
export function ProviderDashboardPage() {
  const [activeTab, setActiveTab] = useState<TabId>('onboarding');

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <header className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">Provider Studio</h1>
        <p className="mt-1 text-sm text-slate-600">
          Manage your verification, services, availability, bookings, payouts and subscription.
        </p>
      </header>

      <nav
        role="tablist"
        aria-label="Provider dashboard sections"
        className="-mx-4 flex gap-1 overflow-x-auto border-b border-slate-200 px-4 sm:mx-0 sm:px-0"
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
              className={`shrink-0 border-b-2 px-4 py-3 text-sm font-medium transition ${
                selected
                  ? 'border-indigo-600 text-indigo-700'
                  : 'border-transparent text-slate-600 hover:border-slate-300 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </nav>

      <div
        id={`provider-panel-${activeTab}`}
        role="tabpanel"
        className="mt-6 min-h-80"
      >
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
