import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../api/auth-context';
import { LoadingSkeleton } from '../../components/States';

export function AuthCallbackPage() {
  const { user, isLoading, refreshSession } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  useEffect(() => {
    if (isLoading) return;
    if (!user) {
      navigate('/login', { replace: true });
      return;
    }
    switch (user.role) {
      case 'provider':
        navigate('/provider', { replace: true });
        break;
      case 'admin':
        navigate('/admin', { replace: true });
        break;
      case 'customer':
      default:
        navigate('/customer', { replace: true });
        break;
    }
  }, [isLoading, user, navigate]);

  return (
    <div className="mx-auto max-w-md px-4 py-16">
      <div className="hl-card p-6 text-center">
        <p className="hl-eyebrow text-copper">Google Sign-In</p>
        <p className="mt-2 mb-5 text-sm font-medium text-ink-secondary">
          Completing Google sign-in...
        </p>
        <LoadingSkeleton rows={2} />
      </div>
    </div>
  );
}
