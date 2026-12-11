import { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../api/auth-context';
import { HandyLinkLogo } from './BrandSvg';
import { NotificationBell } from './NotificationBell';
import { StatusBadge } from './States';

function navLinkClass({ isActive }: { isActive: boolean }): string {
  return `relative inline-flex h-14 items-center px-3 text-[13px] font-semibold transition-colors after:absolute after:inset-x-3 after:bottom-0 after:h-[2px] after:rounded-full after:transition-colors ${
    isActive
      ? 'text-[#0F241D] after:bg-[#C85A32]'
      : 'text-[#57534E] after:bg-transparent hover:text-[#171614]'
  }`;
}

function mobileNavLinkClass({ isActive }: { isActive: boolean }): string {
  return `rounded-lg px-3 py-2 text-sm font-semibold transition ${
    isActive ? 'bg-[#EFECE5] text-[#0F241D]' : 'text-[#57534E] hover:bg-[#EFECE5]'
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
        Find Services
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
    <header className="sticky top-0 z-40 border-b border-[#E6E2DA] bg-white/90 backdrop-blur-md supports-[backdrop-filter]:bg-white/80">
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <div className="flex h-full items-center gap-6">
          <Link to="/" className="flex items-center" aria-label="HandyLink home">
            <HandyLinkLogo size={30} withWordmark />
          </Link>

          <span className="hidden h-5 w-px bg-[#E6E2DA] md:block" aria-hidden="true" />

          <nav className="hidden h-full items-center md:flex" aria-label="Main navigation">
            {roleLinks(navLinkClass)}
          </nav>
        </div>

        <div className="hidden items-center gap-2 md:flex">
          {isLoading ? (
            <div className="hl-shimmer h-8 w-40 rounded-lg" />
          ) : user ? (
            <>
              <NotificationBell />
              <div className="flex items-center gap-2 rounded-full border border-[#E6E2DA] bg-[#F7F5F0] py-1 pr-2.5 pl-1">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#0F241D] text-[10px] font-bold text-[#F7F5F0]">
                  {initialsOf(user.fullName)}
                </span>
                <span className="max-w-32 truncate text-[13px] font-semibold text-[#171614]">
                  {user.fullName}
                </span>
                <StatusBadge status={user.role} />
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="rounded-lg px-2.5 py-1.5 text-[13px] font-semibold text-[#57534E] transition hover:bg-[#EFECE5] hover:text-[#171614]"
              >
                Sign out
              </button>
            </>
          ) : (
            <>
              <Link
                to="/login"
                className="rounded-lg px-3 py-1.5 text-[13px] font-semibold text-[#57534E] transition hover:bg-[#EFECE5] hover:text-[#171614]"
              >
                Sign in
              </Link>
              <Link to="/register" className="hl-btn-primary px-3.5 py-1.5 text-[13px]">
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
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#E6E2DA] bg-white text-[#57534E] hover:bg-[#EFECE5]"
          >
            <svg
              className="h-[18px] w-[18px]"
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.6}
              strokeLinecap="round"
              aria-hidden="true"
            >
              {mobileOpen ? <path d="M5 5l10 10M15 5 5 15" /> : <path d="M3 6h14M3 10h14M3 14h9" />}
            </svg>
          </button>
        </div>
      </div>

      {mobileOpen ? (
        <div className="border-t border-[#E6E2DA] bg-white px-4 py-3 md:hidden">
          <nav className="flex flex-col gap-1" aria-label="Mobile navigation">
            {roleLinks(mobileNavLinkClass, () => setMobileOpen(false))}
          </nav>

          <div className="mt-3 border-t border-[#EFECE5] pt-3">
            {user ? (
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#0F241D] text-[10px] font-bold text-[#F7F5F0]">
                    {initialsOf(user.fullName)}
                  </span>
                  <span className="text-sm font-semibold text-[#171614]">{user.fullName}</span>
                  <StatusBadge status={user.role} />
                </div>
                <button type="button" onClick={handleLogout} className="hl-btn-secondary px-3 py-1.5">
                  Sign out
                </button>
              </div>
            ) : (
              <div className="flex gap-2">
                <Link
                  to="/login"
                  onClick={() => setMobileOpen(false)}
                  className="hl-btn-secondary flex-1"
                >
                  Sign in
                </Link>
                <Link
                  to="/register"
                  onClick={() => setMobileOpen(false)}
                  className="hl-btn-primary flex-1"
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
