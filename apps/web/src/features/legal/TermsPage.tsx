import { Link } from 'react-router-dom';

export function TermsPage() {
  return (
    <article className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm sm:p-10">
        <div className="border-b border-slate-200 pb-6">
          <p className="text-xs font-semibold tracking-wider text-indigo-600 uppercase">
            Legal · Version 2026-01
          </p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900">
            Terms of Service
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            Effective January 1, 2026 · Applies to all customers and service providers using
            HandyLink.
          </p>
        </div>

        <div className="mt-8 space-y-8 text-sm leading-relaxed text-slate-700">
          <section>
            <h2 className="text-lg font-semibold text-slate-900">
              1. Marketplace Venue &amp; Role of HandyLink
            </h2>
            <p className="mt-2">
              HandyLink operates an online local services <strong>marketplace</strong> venue
              connecting customers seeking home, maintenance, and tutoring services with third-party
              service providers. HandyLink does not perform the underlying physical or educational
              services and does not employ service providers. All providers listed on the platform
              operate as <strong>independent contractors</strong> responsible for their own work,
              licenses, tools, and compliance.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-slate-900">2. Eligibility &amp; 18+ Age Gate</h2>
            <p className="mt-2">
              You must be at least 18 years of age and legally capable of entering into binding
              contracts to register an account, book a service, or offer services on HandyLink. By
              creating an account, you represent and warrant that you meet this age requirement.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-slate-900">
              3. Booking Holds, Escrow &amp; Payment Safeguarding
            </h2>
            <p className="mt-2">
              When a customer initiates a booking, the selected time slot is held for 10 minutes
              while payment is completed. Captured funds are held in platform escrow and are not
              released to the provider until either: (a) the customer confirms completion, (b) 48
              hours elapse after the scheduled service end time without an open dispute, or (c) an
              administrator resolves a dispute.
            </p>
            <p className="mt-2">
              Cancellation terms (full refund window, partial refund window, and partial refund
              percentage) are snapshotted at the time of booking and govern any eligible refund.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-slate-900">
              4. Disputes, Refunds &amp; Limitation of Liability
            </h2>
            <p className="mt-2">
              Customers may open a dispute before escrow release if a service was not delivered as
              agreed. HandyLink reviews submitted evidence and may issue a full refund, a split
              resolution, or a release to the provider. To the maximum extent permitted by law,
              HandyLink&apos;s aggregate liability arising out of or relating to any booking is
              limited to the platform fees collected for that booking, and HandyLink disclaims
              liability for acts, omissions, or property damage caused by independent contractors.
            </p>
          </section>

          <div className="flex flex-wrap gap-4 border-t border-slate-200 pt-6 text-xs font-medium">
            <Link to="/legal/privacy" className="text-indigo-600 hover:underline">
              Read Privacy Policy →
            </Link>
            <Link to="/legal/contractor-terms" className="text-indigo-600 hover:underline">
              Read Independent Contractor Terms →
            </Link>
          </div>
        </div>
      </div>
    </article>
  );
}
