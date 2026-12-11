import type { UserRole } from '@handylink/shared';
import type { ReactNode } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../api/auth-context';
import { IconLock } from './BrandSvg';
import { LoadingSkeleton } from './States';

export interface ProtectedRouteProps {
  children: ReactNode;
  roles?: UserRole[];
}

function getRoleHome(role: UserRole): string {
  switch (role) {
    case 'customer':
      return '/customer';
    case 'provider':
      return '/provider';
    case 'admin':
      return '/admin';
  }
}

export function ProtectedRoute({ children, roles }: ProtectedRouteProps) {
  const { user, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12">
        <LoadingSkeleton rows={4} />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (roles && roles.length > 0 && !roles.includes(user.role)) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16">
        <div className="hl-card border-danger-line p-8 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-danger-soft text-danger">
            <IconLock className="h-6 w-6" />
          </div>
          <p className="hl-eyebrow text-danger">403 Forbidden</p>
          <h1 className="mt-1 text-xl font-bold text-ink">Access Restricted</h1>
          <p className="mt-2 text-sm text-ink-secondary">
            Your account is signed in as <span className="font-semibold text-ink">{user.role}</span>, which
            cannot access this page.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <Link to={getRoleHome(user.role)} className="hl-btn-primary">
              Go to my dashboard
            </Link>
            <Link to="/" className="hl-btn-secondary">
              Browse services
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
