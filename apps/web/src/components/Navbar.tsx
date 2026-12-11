import { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../api/auth-context';
import { HandyLinkLogo } from './BrandSvg';
import { NotificationBell } from './NotificationBell';
import { StatusBadge } from './States';

function navLinkClass({ isActive }: { isActive: boolean }): string {
  return `rounded-full px-3.5 py-2 text-sm font-medium transition-colors ${
    isActive
      ? 'bg-neutral-100 text-neutral-900'
      : 'text-neutral-600 hover:bg-neutral-100/70 hover:text-neutral-900'
  }`;
}

function mobileNavLinkClass({ isActive }: { isActive: boolean }): string {
  return `rounded-lg px-3 py-2 text-sm font-medium transition ${
    isActive ? 'bg-neutral-100 text-neutral-900' : 'text-neutral-600 hover:bg-neutral-50'
  }`;
}

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const first = parts[0][0] ?? '';
  const last = parts.length > 1 ? (parts[parts.length - 1][0] ?? '') : '';
  return `${first}${last}`.toUpperCase();
}

export function Navbar() {
  const { user, isLoading, logout } = useAuth();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleLogout = async () => {
    await logout();
    setMobileOpen(false);
    navigate('/');
  };

  const roleLinks = (
    linkClass: (state: { isActive: boolean }) => string,
    onNavigate?: () => void,
  ) => (
    <>
      <NavLink to="/" end className={linkClass} onClick={onNavigate}>
        Explore
      </NavLink>
      {user?.role === 'customer' ? (
        <NavLink to="/customer" className={linkClass} onClick={onNavigate}>
          My Bookings
        </NavLink>
      ) : null}
      {user?.role === 'provider' ? (
        <NavLink to="/provider" className={linkClass} onClick={onNavigate}>
          Provider Studio
        </NavLink>
      ) : null}
      {user?.role === 'admin' ? (
        <NavLink to="/admin" className={linkClass} onClick={onNavigate}>
          Admin Console
        </NavLink>
      ) : null}
    </>
  );

  return (
    <header className="sticky top-0 z-40 border-b border-neutral-200/90 bg-white/95 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-10">
        <div className="flex items-center gap-6">
          <Link to="/" className="flex items-center gap-2.5" aria-label="HandyLink home">
            <HandyLinkLogo size={32} />
            <span className="font-display text-[17px] font-bold tracking-tight text-neutral-900">
              HandyLink
            </span>
          </Link>

          <nav className="hidden items-center gap-1 md:flex" aria-label="Main navigation">
            {roleLinks(navLinkClass)}
          </nav>
        </div>

        <div className="hidden items-center gap-2.5 md:flex">
          {isLoading ? (
            <div className="hl-shimmer h-9 w-36 rounded-full" />
          ) : user ? (
            <>
              <NotificationBell />
              <div className="flex items-center gap-2 rounded-full border border-neutral-200 bg-neutral-50 py-1 pr-2.5 pl-1">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-neutral-900 text-[11px] font-semibold text-white">
                  {initialsOf(user.fullName)}
                </span>
                <span className="max-w-32 truncate text-sm font-medium text-neutral-900">
                  {user.fullName}
                </span>
                <StatusBadge status={user.role} />
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="rounded-full px-3.5 py-2 text-sm font-medium text-neutral-600 transition hover:bg-neutral-100 hover:text-neutral-900"
              >
                Sign out
              </button>
            </>
          ) : (
            <>
              <Link
                to="/login"
                className="rounded-full px-4 py-2 text-sm font-medium text-neutral-700 transition hover:bg-neutral-100 hover:text-neutral-900"
              >
                Sign in
              </Link>
              <Link
                to="/register"
                className="rounded-full bg-neutral-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-neutral-800"
              >
                Get started
              </Link>
            </>
          )}
        </div>

        <div className="flex items-center gap-2 md:hidden">
          {user ? <NotificationBell /> : null}
          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label="Toggle navigation menu"
            aria-expanded={mobileOpen}
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50"
          >
            <svg
              className="h-5 w-5"
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.6}
              strokeLinecap="round"
              aria-hidden="true"
            >
              {mobileOpen ? <path d="M5 5l10 10M15 5 5 15" /> : <path d="M3 6h14M3 10h14M3 14h10" />}
            </svg>
          </button>
        </div>
      </div>

      {mobileOpen ? (
        <div className="border-t border-neutral-200 bg-white px-4 py-3 md:hidden">
          <nav className="flex flex-col gap-1" aria-label="Mobile navigation">
            {roleLinks(mobileNavLinkClass, () => setMobileOpen(false))}
          </nav>

          <div className="mt-3 border-t border-neutral-100 pt-3">
            {user ? (
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-neutral-900 text-[11px] font-semibold text-white">
                    {initialsOf(user.fullName)}
                  </span>
                  <span className="text-sm font-medium text-neutral-900">{user.fullName}</span>
                  <StatusBadge status={user.role} />
                </div>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="rounded-full border border-neutral-200 px-3.5 py-1.5 text-sm font-medium text-neutral-700 hover:bg-neutral-50"
                >
                  Sign out
                </button>
              </div>
            ) : (
              <div className="flex gap-2">
                <Link
                  to="/login"
                  onClick={() => setMobileOpen(false)}
                  className="flex-1 rounded-full border border-neutral-200 py-2 text-center text-sm font-medium text-neutral-800 hover:bg-neutral-50"
                >
                  Sign in
                </Link>
                <Link
                  to="/register"
                  onClick={() => setMobileOpen(false)}
                  className="flex-1 rounded-full bg-neutral-900 py-2 text-center text-sm font-semibold text-white hover:bg-neutral-800"
                >
                  Get started
                </Link>
              </div>
            )}
          </div>
        </div>
      ) : null}
    </header>
  );
}
