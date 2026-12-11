import { LegalLayout, type LegalSection } from './LegalLayout';

const SECTIONS: LegalSection[] = [
  {
    id: 'information-collected',
    number: '01',
    title: '1. Information We Collect',
    content: (
      <p>
        HandyLink collects account registration details (name, email address, role, IANA timezone,
        and consent audit records), booking details (service address, schedule, and transaction
        metadata), and provider onboarding data (approximate service location, availability, and
        identity verification status).
      </p>
    ),
  },
  {
    id: 'kyc-retention',
    number: '02',
    title: '2. Safeguarding & KYC Document Retention',
    content: (
      <p>
        Payment credentials are processed by our PCI-compliant payment partner or verified manual
        review workflows; HandyLink never stores raw card numbers. Provider identity verification
        (KYC) documents uploaded for manual review are stored in a private, encrypted bucket
        accessed solely via short-lived 60-second presigned URLs and are automatically purged 7 days
        after review completion.
      </p>
    ),
  },
  {
    id: 'cookies-security',
    number: '03',
    title: '3. Cookies & Session Security',
    content: (
      <p>
        We use strictly necessary HTTP-only refresh cookies to keep your session secure and rotate
        authentication tokens on every refresh. Access tokens remain in memory only and are never
        persisted in browser local storage.
      </p>
    ),
  },
  {
    id: 'account-erasure',
    number: '04',
    title: '4. Account Erasure & PII Pseudonymization',
    content: (
      <p>
        You may request account deletion at any time. Upon deletion, HandyLink permanently
        pseudonymizes personally identifiable fields while preserving immutable financial ledger and
        audit records required for tax, fraud-prevention, and marketplace dispute compliance.
      </p>
    ),
  },
];

export function PrivacyPage() {
  return (
    <LegalLayout
      activeDoc="privacy"
      title="Privacy Policy"
      version="2026-01"
      effectiveLine="Effective January 1, 2026 · How HandyLink collects, safeguards, and deletes personal data."
      sections={SECTIONS}
    />
  );
}
