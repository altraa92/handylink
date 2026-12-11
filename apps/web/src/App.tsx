import { Route, Routes } from 'react-router-dom';
import { AuthProvider } from './api/auth-context';
import { Layout } from './components/Layout';
import { ProtectedRoute } from './components/ProtectedRoute';
import { EmptyState } from './components/States';
import { AdminPanelPage } from './features/admin';
import {
  AuthCallbackPage,
  ForgotPasswordPage,
  LoginPage,
  RegisterPage,
  ResetPasswordPage,
  VerifyEmailPage,
} from './features/auth';
import { BookingFlowPage, CheckoutReturnPage } from './features/booking';
import { CustomerDashboardPage } from './features/customer';
import { DiscoveryPage, ServiceDetailPage } from './features/discovery';
import { ContractorTermsPage, PrivacyPage, TermsPage } from './features/legal';
import { ProviderDashboardPage } from './features/provider';

function NotFoundPage() {
  return (
    <div className="mx-auto max-w-xl px-4 py-16">
      <EmptyState
        title="Page not found"
        description="The page you are looking for does not exist or may have moved."
        actionLabel="Back to Discovery"
        actionTo="/"
      />
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <Layout>
        <Routes>
          <Route path="/" element={<DiscoveryPage />} />
          <Route path="/services/:id" element={<ServiceDetailPage />} />

          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/verify-email" element={<VerifyEmailPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/auth/callback" element={<AuthCallbackPage />} />

          <Route path="/legal/terms" element={<TermsPage />} />
          <Route path="/legal/privacy" element={<PrivacyPage />} />
          <Route path="/legal/contractor-terms" element={<ContractorTermsPage />} />

          <Route
            path="/services/:id/book"
            element={
              <ProtectedRoute roles={['customer']}>
                <BookingFlowPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/bookings/:id/checkout-return"
            element={
              <ProtectedRoute roles={['customer']}>
                <CheckoutReturnPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/customer"
            element={
              <ProtectedRoute roles={['customer']}>
                <CustomerDashboardPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/provider"
            element={
              <ProtectedRoute roles={['provider']}>
                <ProviderDashboardPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin"
            element={
              <ProtectedRoute roles={['admin']}>
                <AdminPanelPage />
              </ProtectedRoute>
            }
          />

          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </Layout>
    </AuthProvider>
  );
}
