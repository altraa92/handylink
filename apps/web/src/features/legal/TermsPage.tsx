import { LegalLayout, type LegalSection } from './LegalLayout';

const SECTIONS: LegalSection[] = [
  {
    id: 'marketplace-venue',
    number: '01',
    title: '1. Marketplace Venue & Role of HandyLink',
    content: (
      <p>
        HandyLink operates an online local services{' '}
        <strong className="font-semibold text-ink">marketplace</strong> venue connecting customers
        seeking home, maintenance, and tutoring services with third-party service providers.
        HandyLink does not perform the underlying physical or educational services and does not
        employ service providers. All providers listed on the platform operate as{' '}
        <strong className="font-semibold text-ink">independent contractors</strong> responsible for
        their own work, licenses, tools, and compliance.
      </p>
    ),
  },
  {
    id: 'eligibility',
    number: '02',
    title: '2. Eligibility & 18+ Age Gate',
    content: (
      <p>
        You must be at least 18 years of age and legally capable of entering into binding contracts
        to register an account, book a service, or offer services on HandyLink. By creating an
        account, you represent and warrant that you meet this age requirement.
      </p>
    ),
  },
  {
    id: 'booking-holds-escrow',
    number: '03',
    title: '3. Booking Holds, Escrow & Payment Safeguarding',
    content: (
      <>
        <p>
          When a customer initiates a booking, the selected time slot is held for 10 minutes while
          payment is completed. Captured funds are held in platform escrow and are not released to
          the provider until either: (a) the customer confirms completion, (b) 48 hours elapse after
          the scheduled service end time without an open dispute, or (c) an administrator resolves a
          dispute.
        </p>
        <p>
          Cancellation terms (full refund window, partial refund window, and partial refund
          percentage) are snapshotted at the time of booking and govern any eligible refund.
        </p>
      </>
    ),
  },
  {
    id: 'disputes-liability',
    number: '04',
    title: '4. Disputes, Refunds & Limitation of Liability',
    content: (
      <p>
        Customers may open a dispute before escrow release if a service was not delivered as agreed.
        HandyLink reviews submitted evidence and may issue a full refund, a split resolution, or a
        release to the provider. To the maximum extent permitted by law, HandyLink&apos;s aggregate
        liability arising out of or relating to any booking is limited to the platform fees
        collected for that booking, and HandyLink disclaims liability for acts, omissions, or
        property damage caused by independent contractors.
      </p>
    ),
  },
];

export function TermsPage() {
  return (
    <LegalLayout
      activeDoc="terms"
      title="Terms of Service"
      version="2026-01"
      effectiveLine="Effective January 1, 2026 · Applies to all customers and service providers using HandyLink."
      sections={SECTIONS}
    />
  );
}
