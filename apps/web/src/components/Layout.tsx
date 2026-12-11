import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { HandyLinkLogo, IconLock } from './BrandSvg';
import { Navbar } from './Navbar';

const footerLink = 'text-[#57534E] transition hover:text-[#0F241D]';

export function Layout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-[#F7F5F0] text-[#171614]">
      <Navbar />
      <main className="flex-1">{children}</main>
      <footer className="border-t border-[#E6E2DA] bg-[#F7F5F0]">
        <div className="mx-auto flex max-w-7xl flex-col gap-5 px-4 py-6 sm:px-6 md:flex-row md:items-center md:justify-between lg:px-8">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-5">
            <Link to="/" aria-label="HandyLink home" className="shrink-0">
              <HandyLinkLogo size={26} withWordmark />
            </Link>
            <p className="flex items-center gap-1.5 text-xs text-[#78716C]">
              <IconLock className="h-3.5 w-3.5 text-[#0D7A55]" />
              Every booking is paid upfront into escrow and released only when the job is done.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-medium">
            <nav className="flex flex-wrap items-center gap-x-5 gap-y-2" aria-label="Legal navigation">
              <Link to="/legal/terms" className={footerLink}>
                Terms of Service
              </Link>
              <Link to="/legal/privacy" className={footerLink}>
                Privacy Policy
              </Link>
              <Link to="/legal/contractor-terms" className={footerLink}>
                Contractor Terms
              </Link>
            </nav>
            <span className="hl-num text-[11px] text-[#A8A29E]">© {new Date().getFullYear()} HandyLink</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
