import { useState } from 'react';
import { BookingsTab } from './BookingsTab';
import { DisputesTab } from './DisputesTab';
import { KpisTab } from './KpisTab';
import { KycTab } from './KycTab';
import { LedgerTab } from './LedgerTab';
import { PayoutsTab } from './PayoutsTab';
import { UsersTab } from './UsersTab';
import { WebhooksTab } from './WebhooksTab';

type AdminTab =
  | 'kpis'
  | 'kyc'
  | 'bookings'
  | 'disputes'
  | 'payouts'
  | 'ledger'
  | 'webhooks'
  | 'users';

interface AdminTabDefinition {
  id: AdminTab;
  label: string;
  description: string;
}

const ADMIN_TABS: AdminTabDefinition[] = [
  { id: 'kpis', label: 'KPIs Overview', description: 'Platform health & ledger delta' },
  { id: 'kyc', label: 'KYC Approvals', description: 'Identity review queue' },
  { id: 'bookings', label: 'Bookings & Transfers', description: 'Manual payment proofs' },
  { id: 'disputes', label: 'Disputes Console', description: 'Resolution & write-offs' },
  { id: 'payouts', label: 'Payouts', description: 'Disburse & export batch' },
  { id: 'ledger', label: 'Live Ledger Viewer', description: 'Immutable double-entry' },
  { id: 'webhooks', label: 'Webhook Log', description: 'Dead letters & replay' },
  { id: 'users', label: 'Users & Audit Logs', description: 'Directory & PII erasure' },
];

function renderTab(tab: AdminTab) {
  switch (tab) {
    case 'kpis':
      return <KpisTab />;
    case 'kyc':
      return <KycTab />;
    case 'bookings':
      return <BookingsTab />;
    case 'disputes':
      return <DisputesTab />;
    case 'payouts':
      return <PayoutsTab />;
    case 'ledger':
      return <LedgerTab />;
    case 'webhooks':
      return <WebhooksTab />;
    case 'users':
      return <UsersTab />;
  }
}

export function AdminPanelPage() {
  const [activeTab, setActiveTab] = useState<AdminTab>('kpis');
  const activeDefinition = ADMIN_TABS.find((tab) => tab.id === activeTab) ?? ADMIN_TABS[0];

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <header className="flex flex-col gap-3 border-b border-slate-200 pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-widest text-indigo-600">
            HandyLink Operations
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">Admin Console</h1>
          <p className="mt-1 text-sm text-slate-600">
            KYC, manual transfers, disputes, payouts, ledger integrity, webhooks and PII compliance —
            every privileged action is audited.
          </p>
        </div>
        <span className="inline-flex w-fit items-center gap-2 rounded-full bg-slate-900 px-3 py-1 text-[11px] font-semibold text-white">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
          Admin role required
        </span>
      </header>

      <div className="mt-6 flex flex-col gap-6 lg:flex-row">
        <nav
          aria-label="Admin sections"
          className="shrink-0 lg:w-64"
        >
          <ul className="flex gap-2 overflow-x-auto pb-2 lg:flex-col lg:overflow-visible lg:pb-0">
            {ADMIN_TABS.map((tab) => {
              const active = tab.id === activeTab;
              return (
                <li key={tab.id} className="shrink-0 lg:shrink">
                  <button
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    aria-current={active ? 'page' : undefined}
                    className={`group flex w-full flex-col items-start gap-0.5 rounded-xl border px-3.5 py-2.5 text-left transition ${
                      active
                        ? 'border-indigo-600 bg-indigo-600 text-white shadow-sm'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-indigo-300 hover:bg-indigo-50/50'
                    }`}
                  >
                    <span className="whitespace-nowrap text-sm font-semibold">{tab.label}</span>
                    <span
                      className={`hidden whitespace-nowrap text-[11px] lg:block ${
                        active ? 'text-indigo-100' : 'text-slate-500'
                      }`}
                    >
                      {tab.description}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>

        <main className="min-w-0 flex-1">
          <div className="mb-4 flex items-center gap-2 lg:hidden">
            <h2 className="text-lg font-bold text-slate-900">{activeDefinition.label}</h2>
            <span className="text-xs text-slate-500">{activeDefinition.description}</span>
          </div>
          {renderTab(activeTab)}
        </main>
      </div>
    </div>
  );
}
