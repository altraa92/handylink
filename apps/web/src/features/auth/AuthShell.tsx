import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { EscrowShieldSvg, HandyLinkLogo, IconCheck } from '../../components/BrandSvg';

export interface AuthShellProps {
  eyebrow?: string;
  title: string;
  subtitle: string;
  asideHeadline?: string;
  asideBody?: string;
  children: ReactNode;
}

const CRAFT_GUARANTEES = [
  {
    title: 'Upfront Escrow',
    detail: '100% held safely until job completion or 48h auto-release.',
  },
  {
    title: 'DB-Level No Double-Booking',
    detail: 'Atomic slot exclusions lock your appointment window cleanly.',
  },
  {
    title: 'Double-Entry Ledger',
    detail: 'Append-only, balanced accounting on every booking and payout.',
  },
] as const;

export function AuthShell({
  eyebrow = 'HandyLink Account',
  title,
  subtitle,
  asideHeadline = 'Trusted local craft, protected from booking to sign-off.',
  asideBody = 'Every home service on HandyLink pairs vetted local trades with upfront escrow and transparent settlement.',
  children,
}: AuthShellProps) {
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
      <div className="flex flex-col overflow-hidden rounded-3xl border border-line bg-surface shadow-card lg:flex-row">
        {/* Editorial Architectural Left Panel */}
        <aside className="hidden flex-col justify-between p-8 text-white hl-blueprint-dark lg:flex lg:w-[44%] lg:shrink-0">
          <div>
            <Link to="/" aria-label="HandyLink home" className="inline-flex">
              <HandyLinkLogo size={34} variant="light" withWordmark />
            </Link>

            <div className="mt-10">
              <p className="hl-eyebrow flex items-center gap-2 text-[#E58A63]">
                <span className="h-1.5 w-1.5 rounded-full bg-copper" aria-hidden="true" />
                Escrow-Backed Marketplace
              </p>
              <h2 className="mt-3 font-serif text-3xl leading-[1.15] font-normal tracking-[-0.01em] text-canvas">
                {asideHeadline}
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-pine-mist/85">{asideBody}</p>
            </div>

            <div className="mt-7 flex items-center gap-3.5 rounded-2xl border border-white/10 bg-white/[0.04] p-4">
              <EscrowShieldSvg className="h-11 w-11 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-bold tracking-wide text-canvas uppercase">
                  Escrow Safeguard
                </p>
                <p className="mt-0.5 text-xs leading-relaxed text-pine-mist/80">
                  Funds never release prematurely—verified by ledger invariants.
                </p>
              </div>
            </div>
          </div>

          <ul className="mt-10 space-y-3.5 border-t border-white/10 pt-6">
            {CRAFT_GUARANTEES.map((item) => (
              <li key={item.title} className="flex items-start gap-3">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-trust/30 text-[#6EE0B2] ring-1 ring-trust/50">
                  <IconCheck className="h-3 w-3" />
                </span>
                <div>
                  <p className="text-xs font-bold text-canvas">{item.title}</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-pine-mist/75">{item.detail}</p>
                </div>
              </li>
            ))}
          </ul>
        </aside>

        {/* Focused Form Right Panel */}
        <section className="flex-1 bg-surface p-6 sm:p-10">
          <div className="mb-6 lg:hidden">
            <Link to="/" aria-label="HandyLink home" className="inline-flex">
              <HandyLinkLogo size={30} variant="dark" withWordmark />
            </Link>
          </div>

          <div className="mb-6">
            <p className="hl-eyebrow text-copper">{eyebrow}</p>
            <h1 className="mt-1.5 text-2xl font-extrabold tracking-[-0.025em] text-ink sm:text-[26px]">
              {title}
            </h1>
            <p className="mt-1.5 text-sm leading-relaxed text-ink-secondary">{subtitle}</p>
          </div>

          {children}
        </section>
      </div>
    </div>
  );
}
