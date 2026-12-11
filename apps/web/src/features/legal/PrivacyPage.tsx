import { Link } from 'react-router-dom';

export function PrivacyPage() {
  return (
    <article className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm sm:p-10">
        <div className="border-b border-slate-200 pb-6">
          <p className="text-xs font-semibold tracking-wider text-indigo-600 uppercase">
            Legal · Version 2026-01
          </p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900">Privacy Policy</h1>
          <p className="mt-2 text-sm text-slate-600">
            Effective January 1, 2026 · How HandyLink collects, safeguards, and deletes personal
            data.
          </p>
        </div>

        <div className="mt-8 space-y-8 text-sm leading-relaxed text-slate-700">
          <section>
            <h2 className="text-lg font-semibold text-slate-900">1. Information We Collect</h2>
            <p className="mt-2">
              HandyLink collects account registration details (name, email address, role, IANA
              timezone, and consent audit records), booking details (service address, schedule, and
              transaction metadata), and provider onboarding data (approximate service location,
              availability, and identity verification status).
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-slate-900">
              2. Safeguarding &amp; KYC Document Retention
            </h2>
            <p className="mt-2">
              Payment credentials are processed by our PCI-compliant payment partner or verified
              manual review workflows; HandyLink never stores raw card numbers. Provider identity
              verification (KYC) documents uploaded for manual review are stored in a private,
              encrypted bucket accessed solely via short-lived 60-second presigned URLs and are
              automatically purged 7 days after review completion.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-slate-900">
              3. Cookies &amp; Session Security
            </h2>
            <p className="mt-2">
              We use strictly necessary HTTP-only refresh cookies to keep your session secure and
              rotate authentication tokens on every refresh. Access tokens remain in memory only
              and are never persisted in browser local storage.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-slate-900">
              4. Account Erasure &amp; PII Pseudonymization
            </h2>
            <p className="mt-2">
              You may request account deletion at any time. Upon deletion, HandyLink permanently
              pseudonymizes personally identifiable fields while preserving immutable financial
              ledger and audit records required for tax, fraud-prevention, and marketplace dispute
              compliance.
            </p>
          </section>

          <div className="flex flex-wrap gap-4 border-t border-slate-200 pt-6 text-xs font-medium">
            <Link to="/legal/terms" className="text-indigo-600 hover:underline">
              Read Terms of Service →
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
