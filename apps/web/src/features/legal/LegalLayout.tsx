import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { IconArrowLeft, IconArrowRight } from '../../components/BrandSvg';

export type LegalDocKey = 'terms' | 'privacy' | 'contractor-terms';

export interface LegalSection {
  id: string;
  number: string;
  title: string;
  content: ReactNode;
}

export interface LegalLayoutProps {
  activeDoc: LegalDocKey;
  title: string;
  version: string;
  effectiveLine: string;
  sections: LegalSection[];
}

const LEGAL_DOCS: Array<{
  key: LegalDocKey;
  to: string;
  label: string;
  shortDesc: string;
}> = [
  {
    key: 'terms',
    to: '/legal/terms',
    label: 'Terms of Service',
    shortDesc: 'Marketplace venue, escrow & disputes',
  },
  {
    key: 'privacy',
    to: '/legal/privacy',
    label: 'Privacy Policy',
    shortDesc: 'Data collection, KYC retention & erasure',
  },
  {
    key: 'contractor-terms',
    to: '/legal/contractor-terms',
    label: 'Contractor Terms',
    shortDesc: 'Independent providers, fees & payouts',
  },
];

export function LegalLayout({
  activeDoc,
  title,
  version,
  effectiveLine,
  sections,
}: LegalLayoutProps) {
  const siblingDocs = LEGAL_DOCS.filter((doc) => doc.key !== activeDoc);

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
      {/* Top Return Link */}
      <div className="mb-6">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold text-ink-secondary transition hover:bg-linen hover:text-pine"
        >
          <IconArrowLeft className="h-3.5 w-3.5" />
          Back to Marketplace
        </Link>
      </div>

      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
        {/* Sticky Quick-Nav Sidebar */}
        <aside className="lg:col-span-4 xl:col-span-3">
          <div className="space-y-5 lg:sticky lg:top-20">
            {/* Document Switcher */}
            <nav aria-label="Legal documents" className="hl-card p-4">
              <p className="hl-eyebrow px-2 text-ink-muted">Legal Library</p>
              <ul className="mt-3 space-y-1">
                {LEGAL_DOCS.map((doc) => {
                  const isActive = doc.key === activeDoc;
                  return (
                    <li key={doc.key}>
                      <Link
                        to={doc.to}
                        aria-current={isActive ? 'page' : undefined}
                        className={`block rounded-xl px-3 py-2.5 transition ${
                          isActive
                            ? 'bg-pine text-canvas shadow-xs'
                            : 'text-ink-secondary hover:bg-linen hover:text-ink'
                        }`}
                      >
                        <span className="block text-sm font-bold">{doc.label}</span>
                        <span
                          className={`mt-0.5 block text-[11.5px] leading-snug ${
                            isActive ? 'text-pine-mist/85' : 'text-ink-muted'
                          }`}
                        >
                          {doc.shortDesc}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </nav>

            {/* On This Page Section Anchors */}
            <nav aria-label="On this page" className="hl-card hidden p-4 lg:block">
              <p className="hl-eyebrow px-2 text-ink-muted">On This Page</p>
              <ol className="mt-3 space-y-1">
                {sections.map((section) => (
                  <li key={section.id}>
                    <a
                      href={`#${section.id}`}
                      className="group flex items-start gap-2.5 rounded-lg px-2 py-1.5 text-xs font-medium text-ink-secondary transition hover:bg-linen hover:text-pine"
                    >
                      <span className="hl-num shrink-0 font-semibold text-copper">
                        {section.number}
                      </span>
                      <span className="leading-snug">{section.title}</span>
                    </a>
                  </li>
                ))}
              </ol>
            </nav>
          </div>
        </aside>

        {/* Main Editorial Document */}
        <article className="hl-card p-6 sm:p-10 lg:col-span-8 xl:col-span-9">
          <div className="max-w-3xl">
            <header className="border-b border-line pb-6">
              <div className="flex flex-wrap items-center gap-2.5">
                <p className="hl-eyebrow flex items-center gap-2 text-copper">
                  <span className="h-1.5 w-1.5 rounded-full bg-copper" aria-hidden="true" />
                  Legal
                </p>
                <span className="hl-num rounded-full border border-line bg-linen px-2.5 py-0.5 text-[11px] font-semibold text-ink-secondary">
                  Version {version}
                </span>
              </div>

              <h1 className="mt-3 font-serif text-3xl leading-[1.12] font-normal tracking-[-0.015em] text-ink sm:text-4xl">
                {title}
              </h1>

              <p className="mt-2.5 text-sm leading-relaxed text-ink-secondary">{effectiveLine}</p>
            </header>

            <div className="mt-8 divide-y divide-line">
              {sections.map((section) => (
                <section
                  key={section.id}
                  id={section.id}
                  className="scroll-mt-24 py-7 first:pt-0 last:pb-0"
                >
                  <p className="hl-eyebrow text-copper">
                    Section <span className="hl-num">{section.number}</span>
                  </p>
                  <h2 className="mt-1.5 text-lg font-bold tracking-[-0.01em] text-ink">
                    {section.title}
                  </h2>
                  <div className="mt-3 space-y-3 text-sm leading-7 text-ink-secondary sm:text-[15px]">
                    {section.content}
                  </div>
                </section>
              ))}
            </div>

            <footer className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-line pt-6 text-xs font-semibold">
              {siblingDocs.map((doc) => (
                <Link
                  key={doc.key}
                  to={doc.to}
                  className="inline-flex items-center gap-1.5 text-copper transition hover:text-copper-hover hover:underline"
                >
                  Read {doc.key === 'contractor-terms' ? 'Independent Contractor Terms' : doc.label}
                  <IconArrowRight className="h-3.5 w-3.5" />
                </Link>
              ))}
            </footer>
          </div>
        </article>
      </div>
    </div>
  );
}
