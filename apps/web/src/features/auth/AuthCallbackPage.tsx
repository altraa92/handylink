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
    <div className="mx-auto max-w-md px-4 py-16 text-center">
      <p className="mb-4 text-sm font-medium text-slate-600">Completing Google sign-in...</p>
      <LoadingSkeleton rows={2} />
    </div>
  );
}
