import { LegalLayout, type LegalSection } from './LegalLayout';

const SECTIONS: LegalSection[] = [
  {
    id: 'contractor-relationship',
    number: '01',
    title: '1. Independent Contractor Relationship',
    content: (
      <p>
        Every service provider using HandyLink operates as an{' '}
        <strong className="font-semibold text-ink">independent contractor</strong> and not as an
        employee, agent, joint venturer, or partner of HandyLink. HandyLink acts strictly as a{' '}
        <strong className="font-semibold text-ink">marketplace</strong> venue facilitating
        discovery, scheduling, and escrow payment settlement. You control your own pricing,
        schedule, service radius, cancellation policy, tools, and methods of performance.
      </p>
    ),
  },
  {
    id: 'verification-plans-fees',
    number: '02',
    title: '2. Verification, Plans & Platform Fees',
    content: (
      <p>
        Providers must complete identity verification (KYC) before their service listings appear
        publicly in marketplace search results. The Free plan carries a 10% platform service fee and
        allows up to 3 active service listings. The Pro subscription plan reduces the platform fee
        to 5% and raises the active listing limit to 25, with priority placement in recommended search
        results.
      </p>
    ),
  },
  {
    id: 'escrow-settlement',
    number: '03',
    title: '3. Escrow Settlement, Payouts & Dispute Offsets',
    content: (
      <p>
        Net earnings are credited to your provider payable balance upon escrow release. Payouts are
        disbursed to your connected payout destination in accordance with marketplace settlement
        cycles. If a post-release dispute results in a refund or chargeback, the refunded amount may
        debit your payable balance and automatically offset future earnings.
      </p>
    ),
  },
  {
    id: 'insurance-taxes',
    number: '04',
    title: '4. Insurance, Licenses & Tax Obligations',
    content: (
      <p>
        As an independent contractor, you are solely responsible for maintaining any trade licenses,
        permits, and liability insurance required in your jurisdiction, as well as reporting and
        paying all applicable income, self-employment, and sales taxes.
      </p>
    ),
  },
];

export function ContractorTermsPage() {
  return (
    <LegalLayout
      activeDoc="contractor-terms"
      title="Independent Contractor Terms"
      version="2026-01"
      effectiveLine="Effective January 1, 2026 · Supplemental terms governing service providers on the HandyLink marketplace."
      sections={SECTIONS}
    />
  );
}
