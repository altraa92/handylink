import { useQuery } from '@tanstack/react-query';
import { ApiClientError, apiFetch } from '../../api/client';
import type {
  ProviderBookingDto,
  ProviderDashboardResponse,
  ProviderPayoutsResponse,
  ProviderServiceDto,
  ProviderSubscriptionResponse,
} from './types';

/** Shared query keys so mutations can invalidate every affected dashboard view. */
export const providerKeys = {
  dashboard: ['provider', 'dashboard'] as const,
  services: ['provider', 'services'] as const,
  bookings: ['bookings'] as const,
  payouts: ['provider', 'payouts'] as const,
  subscription: ['provider', 'subscription'] as const,
};

export function useProviderDashboard() {
  return useQuery({
    queryKey: providerKeys.dashboard,
    queryFn: () => apiFetch<ProviderDashboardResponse>('/api/v1/providers/dashboard'),
  });
}

export function useProviderServices() {
  return useQuery({
    queryKey: providerKeys.services,
    queryFn: () => apiFetch<{ services: ProviderServiceDto[] }>('/api/v1/provider/services'),
  });
}

export function useProviderBookings() {
  return useQuery({
    queryKey: providerKeys.bookings,
    queryFn: () => apiFetch<{ bookings: ProviderBookingDto[] }>('/api/v1/bookings'),
  });
}

export function useProviderPayouts() {
  return useQuery({
    queryKey: providerKeys.payouts,
    queryFn: () => apiFetch<ProviderPayoutsResponse>('/api/v1/provider/payouts'),
  });
}

export function useProviderSubscription() {
  return useQuery({
    queryKey: providerKeys.subscription,
    queryFn: () => apiFetch<ProviderSubscriptionResponse>('/api/v1/provider/subscription'),
  });
}

/** Human-readable message for action errors, including API error envelopes. */
export function describeError(error: unknown): string {
  if (error instanceof ApiClientError) {
    return error.message || `Request failed (${error.code})`;
  }
  if (error instanceof Error) {
    return error.message;
  }
  return 'Unexpected error. Please try again.';
}

/** Display helper for ISO timestamps from the API. */
export function formatUtcTimestamp(iso: string | null | undefined): string {
  if (!iso) return '-';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '-';
  return new Intl.DateTimeFormat('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'UTC',
  }).format(date);
}
