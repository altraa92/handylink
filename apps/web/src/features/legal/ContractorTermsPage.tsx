import { Link } from 'react-router-dom';

export function ContractorTermsPage() {
  return (
    <article className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm sm:p-10">
        <div className="border-b border-slate-200 pb-6">
          <p className="text-xs font-semibold tracking-wider text-indigo-600 uppercase">
            Legal · Version 2026-01
          </p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900">
            Independent Contractor Terms
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            Effective January 1, 2026 · Supplemental terms governing service providers on the
            HandyLink marketplace.
          </p>
        </div>

        <div className="mt-8 space-y-8 text-sm leading-relaxed text-slate-700">
          <section>
            <h2 className="text-lg font-semibold text-slate-900">
              1. Independent Contractor Relationship
            </h2>
            <p className="mt-2">
              Every service provider using HandyLink operates as an{' '}
              <strong>independent contractor</strong> and not as an employee, agent, joint
              venturer, or partner of HandyLink. HandyLink acts strictly as a{' '}
              <strong>marketplace</strong> venue facilitating discovery, scheduling, and escrow
              payment settlement. You control your own pricing, schedule, service radius,
              cancellation policy, tools, and methods of performance.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-slate-900">
              2. Verification, Plans &amp; Platform Fees
            </h2>
            <p className="mt-2">
              Providers must complete identity verification (KYC) before their service listings
              appear publicly in marketplace search results. The Free plan carries a 10% platform
              service fee and allows up to 3 active service listings. The Pro subscription plan
              reduces the platform fee to 5% and raises the active listing limit to 25, with
              priority placement in recommended search results.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-slate-900">
              3. Escrow Settlement, Payouts &amp; Dispute Offsets
            </h2>
            <p className="mt-2">
              Net earnings are credited to your provider payable balance upon escrow release.
              Payouts are disbursed to your connected payout destination in accordance with
              marketplace settlement cycles. If a post-release dispute results in a refund or
              chargeback, the refunded amount may debit your payable balance and automatically offset
              future earnings.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-slate-900">
              4. Insurance, Licenses &amp; Tax Obligations
            </h2>
            <p className="mt-2">
              As an independent contractor, you are solely responsible for maintaining any trade
              licenses, permits, and liability insurance required in your jurisdiction, as well as
              reporting and paying all applicable income, self-employment, and sales taxes.
            </p>
          </section>

          <div className="flex flex-wrap gap-4 border-t border-slate-200 pt-6 text-xs font-medium">
            <Link to="/legal/terms" className="text-indigo-600 hover:underline">
              Read Terms of Service →
            </Link>
            <Link to="/legal/privacy" className="text-indigo-600 hover:underline">
              Read Privacy Policy →
            </Link>
          </div>
        </div>
      </div>
    </article>
  );
}
