import { useState, type ReactNode } from 'react';
import { IconLock, VerifiedProSealSvg } from '../../components/BrandSvg';
import { BookingsTab } from './BookingsTab';
import { DisputesTab } from './DisputesTab';
import { KpisTab } from './KpisTab';
import { KycTab } from './KycTab';
import { LedgerTab } from './LedgerTab';
import { PayoutsTab } from './PayoutsTab';
import { useAdminKpis } from './api';
import { UsersTab } from './UsersTab';
import { WebhooksTab } from './WebhooksTab';
import { formatMoney } from './ui';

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
  shortLabel: string;
  description: string;
  icon: (props: { className?: string }) => ReactNode;
}

/* --------------------------------------------------------------------------
   Crisp 1.5px console glyphs — inline, dependency-free, currentColor.
   -------------------------------------------------------------------------- */

const glyph = (className: string) => ({
  viewBox: '0 0 20 20',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.5,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  className,
  'aria-hidden': true,
});

function IconGauge({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg {...glyph(className)}>
      <path d="M3 15.4a8 8 0 1 1 14 0" />
      <path d="M10 10.6 13 7.4" />
      <circle cx="10" cy="11.4" r="1.2" fill="currentColor" stroke="none" />
    </svg>
  );
}

function IconIdCard({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg {...glyph(className)}>
      <rect x="2.4" y="4.6" width="15.2" height="10.8" rx="2.2" />
      <circle cx="7" cy="9.2" r="1.7" />
      <path d="M4.5 13.2c.5-1.3 1.5-2 2.5-2s2 .7 2.5 2M11.4 8.4h4.2M11.4 11.2h4.2" />
    </svg>
  );
}

function IconReceipt({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg {...glyph(className)}>
      <path d="M4.6 2.8h10.8v14.4l-2.7-1.6-2.7 1.6-2.7-1.6-2.7 1.6z" />
      <path d="M7.4 7h5.2M7.4 10.2h5.2M7.4 13.4h3" />
    </svg>
  );
}

function IconScale({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg {...glyph(className)}>
      <path d="M10 3v13.4M6.2 16.6h7.6M4 6.4h12" />
      <path d="M4 6.4 6.4 11h-4.8zM16 6.4 13.6 11h4.8z" />
    </svg>
  );
}

function IconBanknote({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg {...glyph(className)}>
      <rect x="2.2" y="5.4" width="15.6" height="9.2" rx="2" />
      <circle cx="10" cy="10" r="2.2" />
      <path d="M4.8 8v-.4M15.2 12v.4" />
    </svg>
  );
}

function IconLedger({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg {...glyph(className)}>
      <path d="M4 3.2h11.4v13.6H4z" />
      <path d="M4 3.2v13.6M7 3.2v13.6M9.6 7h3.4M9.6 10.2h3.4M9.6 13.4h2" />
    </svg>
  );
}

function IconWebhook({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg {...glyph(className)}>
      <circle cx="10" cy="10" r="2.2" />
      <path d="M10 3.4a6.6 6.6 0 0 1 5.7 3.3M6.6 15.4A6.6 6.6 0 0 1 3.7 9M15.4 13.4a6.6 6.6 0 0 1-5.7 3.2" />
      <circle cx="15.8" cy="7" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="4.2" cy="13.2" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="9.6" cy="16.4" r="1.1" fill="currentColor" stroke="none" />
    </svg>
  );
}

function IconUsers({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg {...glyph(className)}>
      <circle cx="7.6" cy="7.4" r="2.8" />
      <path d="M2.6 16c.6-2.6 2.6-4 5-4s4.4 1.4 5 4" />
      <path d="M13.2 4.9a2.6 2.6 0 0 1 0 5M14.4 12.4c1.6.4 2.7 1.6 3.1 3.6" />
    </svg>
  );
}

const ADMIN_TABS: AdminTabDefinition[] = [
  {
    id: 'kpis',
    label: 'KPIs Overview',
    shortLabel: 'KPIs',
    description: 'Platform health & ledger delta',
    icon: IconGauge,
  },
  {
    id: 'kyc',
    label: 'KYC Approvals',
    shortLabel: 'KYC',
    description: 'Identity review queue',
    icon: IconIdCard,
  },
  {
    id: 'bookings',
    label: 'Bookings & Transfers',
    shortLabel: 'Bookings',
    description: 'Manual payment proofs',
    icon: IconReceipt,
  },
  {
    id: 'disputes',
    label: 'Disputes Console',
    shortLabel: 'Disputes',
    description: 'Resolution & write-offs',
    icon: IconScale,
  },
  {
    id: 'payouts',
    label: 'Payouts',
    shortLabel: 'Payouts',
    description: 'Disburse & export batch',
    icon: IconBanknote,
  },
  {
    id: 'ledger',
    label: 'Live Ledger Viewer',
    shortLabel: 'Ledger',
    description: 'Immutable double-entry',
    icon: IconLedger,
  },
  {
    id: 'webhooks',
    label: 'Webhook Log',
    shortLabel: 'Webhooks',
    description: 'Dead letters & replay',
    icon: IconWebhook,
  },
  {
    id: 'users',
    label: 'Users & Audit Logs',
    shortLabel: 'Users',
    description: 'Directory & PII erasure',
    icon: IconUsers,
  },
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

interface AttentionCounters {
  kyc: number;
  disputes: number;
  webhooks: number;
  bookings: number;
  users: number;
}

function tabCounter(tab: AdminTab, counters: AttentionCounters | undefined): number | undefined {
  if (!counters) return undefined;
  switch (tab) {
    case 'kyc':
      return counters.kyc;
    case 'disputes':
      return counters.disputes;
    case 'webhooks':
      return counters.webhooks;
    case 'bookings':
      return counters.bookings;
    case 'users':
      return counters.users;
    default:
      return undefined;
  }
}

function isAttentionTab(tab: AdminTab): boolean {
  return tab === 'kyc' || tab === 'disputes' || tab === 'webhooks';
}

export function AdminPanelPage() {
  const [activeTab, setActiveTab] = useState<AdminTab>('kpis');
  const activeDefinition = ADMIN_TABS.find((tab) => tab.id === activeTab) ?? ADMIN_TABS[0];
  const kpisQuery = useAdminKpis();

  const kpis = kpisQuery.data;
  const counters: AttentionCounters | undefined = kpis
    ? {
        kyc: kpis.pendingKycCount,
        disputes: kpis.openDisputesCount,
        webhooks: kpis.deadLetterWebhooksCount,
        bookings: kpis.totalBookings,
        users: kpis.totalUsers,
      }
    : undefined;
  const ledgerDelta = kpis?.ledger.deltaMinor;
  const ledgerBalanced = ledgerDelta === 0;
  const attentionTotal = kpis
    ? kpis.pendingKycCount + kpis.openDisputesCount + kpis.deadLetterWebhooksCount
    : 0;

  return (
    <div className="min-h-screen bg-canvas">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8">
        <header className="flex flex-col gap-4 border-b border-line pt-7 pb-5 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex items-start gap-3.5">
            <span className="hl-blueprint-dark flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-pine-hover text-canvas shadow-card">
              <VerifiedProSealSvg className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="hl-eyebrow text-copper">HandyLink Operations</p>
              <h1 className="mt-1 text-[26px] leading-8 font-bold tracking-[-0.02em] text-ink">
                Admin Console
              </h1>
              <p className="mt-1 max-w-2xl text-[12.5px] leading-5 text-ink-secondary">
                KYC, manual transfers, disputes, payouts, ledger integrity, webhooks and PII
                compliance — every privileged action is audited.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1.5 text-[11px] font-semibold text-ink-secondary shadow-card">
              <span
                className={`h-1.5 w-1.5 rounded-full ${ledgerBalanced ? 'bg-trust' : 'bg-danger'}`}
              />
              {kpis ? (
                <span className="hl-num">
                  {ledgerBalanced ? 'Ledger balanced' : `Ledger Δ ${formatMoney(ledgerDelta)}`}
                </span>
              ) : (
                <span>Ledger sync…</span>
              )}
            </span>
            {attentionTotal > 0 ? (
              <span className="inline-flex items-center gap-2 rounded-full border border-copper-line bg-copper-soft px-3 py-1.5 text-[11px] font-semibold text-copper">
                <span className="hl-num">{attentionTotal}</span> awaiting attention
              </span>
            ) : null}
            <span className="inline-flex items-center gap-1.5 rounded-full bg-pine px-3 py-1.5 text-[11px] font-semibold text-white">
              <IconLock className="h-3.5 w-3.5" />
              Admin role · audited
            </span>
          </div>
        </header>

        <div className="flex flex-col gap-6 py-6 lg:flex-row">
          <nav aria-label="Admin sections" className="shrink-0 lg:w-56">
            <div className="hl-card overflow-hidden p-2 lg:sticky lg:top-4">
              <p className="hl-eyebrow px-2.5 pt-1 pb-2 text-ink-muted">Operations</p>
              <ul className="hl-no-scrollbar flex gap-1 overflow-x-auto lg:flex-col lg:overflow-visible">
                {ADMIN_TABS.map((tab) => {
                  const active = tab.id === activeTab;
                  const count = tabCounter(tab.id, counters);
                  const showCount =
                    count !== undefined && (!isAttentionTab(tab.id) || count > 0);
                  const Icon = tab.icon;
                  return (
                    <li key={tab.id} className="shrink-0 lg:shrink">
                      <button
                        type="button"
                        onClick={() => setActiveTab(tab.id)}
                        aria-current={active ? 'page' : undefined}
                        className={`group flex w-full items-center gap-2.5 rounded-xl border px-2.5 py-2 text-left transition ${
                          active
                            ? 'border-pine bg-pine text-white shadow-[0_1px_2px_rgb(15_36_29/0.22)]'
                            : 'border-transparent text-ink-secondary hover:border-line hover:bg-linen hover:text-ink'
                        }`}
                      >
                        <span
                          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border ${
                            active
                              ? 'border-white/15 bg-white/10 text-copper-line'
                              : 'border-line bg-surface text-ink-muted group-hover:text-pine'
                          }`}
                        >
                          <Icon className="h-4 w-4" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[12.5px] leading-5 font-semibold">
                            <span className="lg:hidden">{tab.shortLabel}</span>
                            <span className="hidden lg:inline">{tab.label}</span>
                          </span>
                          <span
                            className={`hidden truncate text-[10.5px] leading-4 lg:block ${
                              active ? 'text-pine-mist' : 'text-ink-muted'
                            }`}
                          >
                            {tab.description}
                          </span>
                        </span>
                        {showCount ? (
                          <span
                            className={`hl-num shrink-0 rounded-full border px-1.5 py-0.5 text-[10px] font-bold ${
                              active
                                ? 'border-white/15 bg-white/15 text-white'
                                : isAttentionTab(tab.id)
                                  ? 'border-copper-line bg-copper-soft text-copper'
                                  : 'border-line bg-linen text-ink-muted'
                            }`}
                          >
                            {count}
                          </span>
                        ) : null}
                      </button>
                    </li>
                  );
                })}
              </ul>
              <div className="mt-2 border-t border-line px-2.5 pt-2.5 pb-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="hl-eyebrow text-ink-muted">Ledger Δ</span>
                  <span
                    className={`hl-num text-[11px] font-bold ${
                      ledgerBalanced ? 'text-trust' : 'text-danger'
                    }`}
                  >
                    {kpis ? formatMoney(ledgerDelta) : '—'}
                  </span>
                </div>
                <p className="mt-0.5 text-[10.5px] leading-4 text-ink-muted">
                  Double-entry integrity · append-only journal
                </p>
              </div>
            </div>
          </nav>

          <main className="min-w-0 flex-1">
            <div className="mb-4 flex flex-col gap-1 border-b border-line/70 pb-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="hl-eyebrow text-ink-muted">Active workspace</p>
                <h2 className="mt-0.5 text-lg leading-6 font-bold tracking-tight text-ink">
                  {activeDefinition.label}
                </h2>
              </div>
              <p className="text-[11.5px] text-ink-muted">{activeDefinition.description}</p>
            </div>
            <div key={activeTab} className="animate-rise">
              {renderTab(activeTab)}
            </div>
          </main>
        </div>
      </div>
    </div>
  );
}
