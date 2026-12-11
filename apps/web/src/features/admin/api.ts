import type { BookingStatus, DisputeStatus, UserRole } from '@handylink/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../../api/client';
import type {
  AdminBookingListResponse,
  AdminDisputeListResponse,
  AdminKpis,
  AdminLedgerResponse,
  AdminPayoutsResponse,
  AdminUserListResponse,
  AuditLogListResponse,
  DisbursePayoutPayload,
  DisputeWriteOffPayload,
  KycDocumentUrlResponse,
  PendingKycResponse,
  ResolveDisputePayload,
  WebhookEventListResponse,
} from './types';

const ADMIN_ROOT = 'admin';

export const adminKeys = {
  all: [ADMIN_ROOT] as const,
  kpis: [ADMIN_ROOT, 'kpis'] as const,
  kyc: [ADMIN_ROOT, 'kyc'] as const,
  bookings: [ADMIN_ROOT, 'bookings'] as const,
  disputes: [ADMIN_ROOT, 'disputes'] as const,
  payouts: [ADMIN_ROOT, 'payouts'] as const,
  ledger: [ADMIN_ROOT, 'ledger'] as const,
  webhooks: [ADMIN_ROOT, 'webhooks'] as const,
  users: [ADMIN_ROOT, 'users'] as const,
  auditLogs: [ADMIN_ROOT, 'audit-logs'] as const,
};

function toQueryString(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === '') continue;
    search.set(key, String(value));
  }
  const serialized = search.toString();
  return serialized.length > 0 ? `?${serialized}` : '';
}

export interface KycDecisionPayload {
  providerId: string;
  decision: 'approved' | 'rejected';
  rejectionReason?: string;
}

export interface AdminUserFilters {
  role?: UserRole;
  q?: string;
  page?: number;
  limit?: number;
}

export interface AdminWebhookFilters {
  status?: string;
  provider?: 'stripe' | 'manual';
  page?: number;
  limit?: number;
}

export function useAdminKpis() {
  return useQuery({
    queryKey: adminKeys.kpis,
    queryFn: () => apiFetch<AdminKpis>('/api/v1/admin/kpis'),
  });
}

export function usePendingKyc() {
  return useQuery({
    queryKey: adminKeys.kyc,
    queryFn: () => apiFetch<PendingKycResponse>('/api/v1/admin/kyc/pending'),
  });
}

export function useKycDocumentUrl() {
  return useMutation({
    mutationFn: (providerId: string) =>
      apiFetch<KycDocumentUrlResponse>(`/api/v1/admin/kyc/${providerId}/doc-url`),
  });
}

export function useKycDecision() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ providerId, decision, rejectionReason }: KycDecisionPayload) =>
      apiFetch<Record<string, unknown>>(`/api/v1/admin/kyc/${providerId}/decision`, {
        method: 'POST',
        body: {
          decision,
          ...(rejectionReason !== undefined ? { rejectionReason } : {}),
        },
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: adminKeys.kyc });
      void queryClient.invalidateQueries({ queryKey: adminKeys.kpis });
      void queryClient.invalidateQueries({ queryKey: adminKeys.auditLogs });
    },
  });
}

export function useAdminBookings(status?: BookingStatus) {
  return useQuery({
    queryKey: [...adminKeys.bookings, status ?? 'all'],
    queryFn: () =>
      apiFetch<AdminBookingListResponse>(
        `/api/v1/admin/bookings${toQueryString({ status, limit: 50 })}`,
      ),
  });
}

export function useApproveManualPayment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (bookingId: string) =>
      apiFetch<Record<string, unknown>>(
        `/api/v1/admin/bookings/${bookingId}/approve-manual-payment`,
        { method: 'POST' },
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: adminKeys.bookings });
      void queryClient.invalidateQueries({ queryKey: adminKeys.kpis });
      void queryClient.invalidateQueries({ queryKey: adminKeys.ledger });
      void queryClient.invalidateQueries({ queryKey: adminKeys.auditLogs });
    },
  });
}

export function useRejectManualPayment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ bookingId, reason }: { bookingId: string; reason: string }) =>
      apiFetch<Record<string, unknown>>(
        `/api/v1/admin/bookings/${bookingId}/reject-manual-payment`,
        { method: 'POST', body: { reason } },
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: adminKeys.bookings });
      void queryClient.invalidateQueries({ queryKey: adminKeys.kpis });
      void queryClient.invalidateQueries({ queryKey: adminKeys.auditLogs });
    },
  });
}

export function useAdminDisputes(status?: DisputeStatus) {
  return useQuery({
    queryKey: [...adminKeys.disputes, status ?? 'all'],
    queryFn: () =>
      apiFetch<AdminDisputeListResponse>(
        `/api/v1/admin/disputes${toQueryString({ status })}`,
      ),
  });
}

export function useResolveDispute() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ disputeId, payload }: { disputeId: string; payload: ResolveDisputePayload }) =>
      apiFetch<Record<string, unknown>>(`/api/v1/admin/disputes/${disputeId}/resolve`, {
        method: 'POST',
        body: payload,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: adminKeys.disputes });
      void queryClient.invalidateQueries({ queryKey: adminKeys.bookings });
      void queryClient.invalidateQueries({ queryKey: adminKeys.ledger });
      void queryClient.invalidateQueries({ queryKey: adminKeys.kpis });
      void queryClient.invalidateQueries({ queryKey: adminKeys.auditLogs });
    },
  });
}

export function useWriteOffDispute() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      disputeId,
      payload,
    }: {
      disputeId: string;
      payload: DisputeWriteOffPayload;
    }) =>
      apiFetch<Record<string, unknown>>(`/api/v1/admin/disputes/${disputeId}/write-off`, {
        method: 'POST',
        body: payload,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: adminKeys.disputes });
      void queryClient.invalidateQueries({ queryKey: adminKeys.ledger });
      void queryClient.invalidateQueries({ queryKey: adminKeys.kpis });
      void queryClient.invalidateQueries({ queryKey: adminKeys.auditLogs });
    },
  });
}

export function useAdminPayouts() {
  return useQuery({
    queryKey: adminKeys.payouts,
    queryFn: () => apiFetch<AdminPayoutsResponse>('/api/v1/admin/payouts'),
  });
}

export function useDisbursePayout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: DisbursePayoutPayload) =>
      apiFetch<Record<string, unknown>>('/api/v1/admin/payouts/disburse', {
        method: 'POST',
        body: payload,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: adminKeys.payouts });
      void queryClient.invalidateQueries({ queryKey: adminKeys.ledger });
      void queryClient.invalidateQueries({ queryKey: adminKeys.kpis });
      void queryClient.invalidateQueries({ queryKey: adminKeys.auditLogs });
    },
  });
}

export function useAdminLedger() {
  return useQuery({
    queryKey: adminKeys.ledger,
    queryFn: () => apiFetch<AdminLedgerResponse>('/api/v1/admin/ledger'),
  });
}

export function useAdminWebhooks(filters: AdminWebhookFilters) {
  return useQuery({
    queryKey: [
      ...adminKeys.webhooks,
      filters.status ?? 'all',
      filters.provider ?? 'all',
      filters.page ?? 1,
    ],
    queryFn: () =>
      apiFetch<WebhookEventListResponse>(
        `/api/v1/admin/webhooks${toQueryString({
          status: filters.status,
          provider: filters.provider,
          page: filters.page,
          limit: filters.limit ?? 20,
        })}`,
      ),
  });
}

export function useReplayWebhook() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (webhookEventId: string) =>
      apiFetch<Record<string, unknown>>(`/api/v1/admin/webhooks/${webhookEventId}/replay`, {
        method: 'POST',
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: adminKeys.webhooks });
      void queryClient.invalidateQueries({ queryKey: adminKeys.kpis });
      void queryClient.invalidateQueries({ queryKey: adminKeys.auditLogs });
    },
  });
}

export function useAdminUsers(filters: AdminUserFilters) {
  return useQuery({
    queryKey: [
      ...adminKeys.users,
      filters.role ?? 'all',
      filters.q ?? '',
      filters.page ?? 1,
    ],
    queryFn: () =>
      apiFetch<AdminUserListResponse>(
        `/api/v1/admin/users${toQueryString({
          role: filters.role,
          q: filters.q,
          page: filters.page,
          limit: filters.limit ?? 20,
        })}`,
      ),
  });
}

export function useEraseUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) =>
      apiFetch<{ erased: true }>(`/api/v1/admin/users/${userId}/erase`, { method: 'POST' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: adminKeys.users });
      void queryClient.invalidateQueries({ queryKey: adminKeys.auditLogs });
      void queryClient.invalidateQueries({ queryKey: adminKeys.payouts });
      void queryClient.invalidateQueries({ queryKey: adminKeys.kpis });
    },
  });
}

export function useAuditLogs(page: number, limit = 20) {
  return useQuery({
    queryKey: [...adminKeys.auditLogs, page, limit],
    queryFn: () =>
      apiFetch<AuditLogListResponse>(
        `/api/v1/admin/audit-logs${toQueryString({ page, limit })}`,
      ),
  });
}
