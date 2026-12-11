import type { ReactNode } from 'react';
import { HandyLinkLogo, IconCheck } from '../../components/BrandSvg';

export interface AuthShellProps {
  eyebrow: string;
  title: string;
  subtitle: string;
  asideHeadline?: string;
  asideBody?: string;
  children: ReactNode;
  footer?: ReactNode;
}

export function AuthShell({
  eyebrow,
  title,
  subtitle,
  asideHeadline = 'Home care handled with upfront clarity.',
  asideBody,
  children,
  footer,
}: AuthShellProps) {
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:py-12">
      <div className="grid grid-cols-1 overflow-hidden rounded-3xl border border-neutral-200 bg-white shadow-sm lg:grid-cols-12">
        {/* Clean editorial lifestyle photo showcase */}
        <div className="relative hidden min-h-[540px] flex-col justify-between overflow-hidden bg-neutral-900 p-8 text-white lg:col-span-5 lg:flex">
          <img
            src="/images/auth-interior.webp"
            alt="Sunlit modern home interior"
            decoding="async"
            className="absolute inset-0 h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-neutral-950/90 via-neutral-950/45 to-neutral-950/30" />

          <div className="relative z-10 flex items-center gap-2.5">
            <HandyLinkLogo size={32} variant="light" />
            <span className="font-display text-lg font-bold tracking-tight text-white">
              HandyLink
            </span>
          </div>

          <div className="relative z-10 space-y-5">
            <div>
              <p className="text-xs font-semibold tracking-wider text-teal-300 uppercase">
                Trusted Local Services
              </p>
              <h2 className="mt-2 font-display text-2xl leading-snug font-bold text-white">
                {asideHeadline}
              </h2>
              {asideBody ? (
                <p className="mt-2 text-sm leading-relaxed text-neutral-300">{asideBody}</p>
              ) : null}
            </div>

            <ul className="space-y-2.5 text-sm text-neutral-200">
              <li className="flex items-center gap-2.5">
                <IconCheck className="h-4 w-4 shrink-0 text-teal-400" />
                100% upfront escrow protection
              </li>
              <li className="flex items-center gap-2.5">
                <IconCheck className="h-4 w-4 shrink-0 text-teal-400" />
                KYC-verified local professionals
              </li>
              <li className="flex items-center gap-2.5">
                <IconCheck className="h-4 w-4 shrink-0 text-teal-400" />
                Guaranteed zero double-bookings
              </li>
            </ul>
          </div>
        </div>

        {/* Clean minimal form panel */}
        <div className="flex flex-col justify-center p-6 sm:p-10 lg:col-span-7">
          <div className="mx-auto w-full max-w-md">
            <p className="text-xs font-semibold tracking-wider text-teal-700 uppercase">{eyebrow}</p>
            <h1 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-neutral-900">
              {title}
            </h1>
            <p className="mt-1.5 text-sm text-neutral-500">{subtitle}</p>

            <div className="mt-6">{children}</div>

            {footer ? (
              <div className="mt-6 border-t border-neutral-100 pt-5 text-center text-sm text-neutral-500">
                {footer}
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
