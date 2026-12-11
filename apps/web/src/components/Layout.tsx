import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Navbar } from './Navbar';

export function Layout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
      <Navbar />
      <main className="flex-1">{children}</main>
      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-8 text-sm text-slate-600 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <div>
            <span className="font-semibold text-slate-900">HandyLink</span> — Trusted local services
            marketplace with upfront escrow protection.
          </div>
          <nav className="flex flex-wrap items-center gap-5" aria-label="Legal navigation">
            <Link to="/legal/terms" className="transition hover:text-indigo-600">
              Terms of Service
            </Link>
            <Link to="/legal/privacy" className="transition hover:text-indigo-600">
              Privacy Policy
            </Link>
            <Link to="/legal/contractor-terms" className="transition hover:text-indigo-600">
              Contractor Terms
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
