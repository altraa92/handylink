import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { HandyLinkLogo } from './BrandSvg';
import { Navbar } from './Navbar';

export function Layout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-white text-neutral-900">
      <Navbar />
      <main className="flex-1">{children}</main>
      <footer className="border-t border-neutral-200 bg-neutral-50/70">
        <div className="mx-auto flex max-w-[1440px] flex-col gap-4 px-4 py-7 text-sm text-neutral-500 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-10">
          <div className="flex items-center gap-2.5">
            <HandyLinkLogo size={24} />
            <span className="font-semibold text-neutral-900">HandyLink</span>
            <span className="hidden text-neutral-300 sm:inline">·</span>
            <span className="hidden text-neutral-500 sm:inline">
              Vetted local services with upfront escrow protection
            </span>
          </div>
          <nav className="flex flex-wrap items-center gap-6" aria-label="Legal navigation">
            <Link to="/legal/terms" className="transition hover:text-neutral-900">
              Terms
            </Link>
            <Link to="/legal/privacy" className="transition hover:text-neutral-900">
              Privacy
            </Link>
            <Link to="/legal/contractor-terms" className="transition hover:text-neutral-900">
              Contractor Policy
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
