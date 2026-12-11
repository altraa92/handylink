import type { BookingStatus, CancellationPolicy, PaymentProviderName } from '@handylink/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { DateTime } from 'luxon';
import { apiFetch } from '../../api/client';
import type { ServiceDetailDto } from '../../api/types';

export const TOS_VERSION = '2026-01';

export const COMMON_TIMEZONES = [
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'Europe/London',
  'Europe/Paris',
  'Africa/Lagos',
  'Asia/Tokyo',
  'UTC',
] as const;

export function isValidIanaTimezone(zone: string | undefined | null): zone is string {
  if (!zone || zone.trim().length === 0) return false;
  return DateTime.local().setZone(zone).isValid;
}

export function resolveDefaultTimezone(userTimezone?: string | null): string {
  if (isValidIanaTimezone(userTimezone)) {
    return userTimezone;
  }
  try {
    const browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (isValidIanaTimezone(browserTz)) {
      return browserTz;
    }
  } catch {
    // Fallback to UTC when Intl timezone lookup is unavailable.
  }
  return 'UTC';
}

export function getTimezoneOptions(selectedTimezone: string): string[] {
  const seen = new Set<string>(COMMON_TIMEZONES);
  if (isValidIanaTimezone(selectedTimezone) && !seen.has(selectedTimezone)) {
    return [selectedTimezone, ...COMMON_TIMEZONES];
  }
  return [...COMMON_TIMEZONES];
}

export function getTodayIsoInZone(zone: string): string {
  const dt = DateTime.now().setZone(zone);
  return (dt.isValid ? dt : DateTime.utc()).toISODate() ?? '2026-01-01';
}

export function formatSlotTime(isoUtc: string, zone: string): string {
  const dt = DateTime.fromISO(isoUtc, { zone: 'utc' }).setZone(zone);
  if (!dt.isValid) return isoUtc;
  return dt.toFormat('h:mm a ZZZZ');
}

export function formatDateTimeLong(isoUtc: string, zone: string): string {
  const dt = DateTime.fromISO(isoUtc, { zone: 'utc' }).setZone(zone);
  if (!dt.isValid) return isoUtc;
  return dt.toFormat('ccc, LLL d, yyyy · h:mm a ZZZZ');
}

export interface SlotItemDto {
  startsAtUtc: string;
  endsAtUtc: string;
  customerLocalStart: string;
  providerLocalStart: string;
}

export interface AvailableSlotsResponse {
  providerId: string;
  serviceId: string;
  providerTimezone: string;
  customerTimezone: string;
  durationMinutes: number;
  slots: SlotItemDto[];
}

export interface BookingRecordDto {
  id: string;
  bookingCode: string;
  customerId: string;
  providerId: string;
  serviceId: string;
  startsAt: string;
  endsAt: string;
  status: BookingStatus;
  holdExpiresAt: string | null;
  autoReleaseAt: string | null;
  fundsReleasedAt: string | null;
  completedAt: string | null;
  paymentProvider: PaymentProviderName | null;
  externalPaymentId: string | null;
  manualProofS3Key: string | null;
  manualBankRef: string | null;
  manualRejectionReason: string | null;
  currency: string;
  priceMinor: number;
  platformFeeBps: number | null;
  cancellationPolicySnapshot: CancellationPolicy;
  customerTimezone: string;
  providerTimezone: string;
  createdAt: string;
  updatedAt: string;
}

export interface RedirectCheckoutDto {
  mode: 'redirect';
  externalPaymentId: string;
  checkoutUrl: string;
  expiresAt: string;
}

export interface ManualTransferBankInstructionsDto {
  bankName: string;
  accountName: string;
  accountNumber: string;
  routingNumber: string;
  reference: string;
  amountMinor: number;
  currency: string;
}

export interface ManualTransferCheckoutDto {
  mode: 'manual_transfer';
  externalPaymentId: string;
  bankInstructions: ManualTransferBankInstructionsDto;
}

export type CheckoutResultDto = RedirectCheckoutDto | ManualTransferCheckoutDto;

export interface CreateBookingPayload {
  serviceId: string;
  startsAtUtc: string;
  customerTimezone: string;
  tosVersion: string;
}

export interface BookingCheckoutResponse {
  booking: BookingRecordDto;
  checkout: CheckoutResultDto;
}

export function useBookingService(serviceId: string | undefined) {
  return useQuery({
    queryKey: ['services', 'detail', serviceId],
    enabled: Boolean(serviceId),
    queryFn: () => apiFetch<{ service: ServiceDetailDto }>(`/api/v1/services/${serviceId}`),
  });
}

export function useAvailableSlots(params: {
  providerId: string | undefined;
  serviceId: string | undefined;
  date: string;
  tz: string;
}) {
  return useQuery({
    queryKey: ['slots', params.providerId, params.serviceId, params.date, params.tz],
    enabled: Boolean(params.providerId && params.serviceId && params.date && params.tz),
    queryFn: () => {
      const search = new URLSearchParams({
        serviceId: params.serviceId!,
        date: params.date,
        tz: params.tz,
      });
      return apiFetch<AvailableSlotsResponse>(
        `/api/v1/providers/${params.providerId}/slots?${search.toString()}`,
      );
    },
  });
}

export function useBookingStatus(bookingId: string | undefined, pollWhileHeld = false) {
  return useQuery({
    queryKey: ['bookings', 'detail', bookingId],
    enabled: Boolean(bookingId),
    queryFn: () => apiFetch<{ booking: BookingRecordDto }>(`/api/v1/bookings/${bookingId}`),
    refetchInterval: (query) => {
      if (!pollWhileHeld) return false;
      return query.state.data?.booking.status === 'held' ? 2000 : false;
    },
  });
}

export function useCreateBookingMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateBookingPayload) =>
      apiFetch<BookingCheckoutResponse>('/api/v1/bookings', {
        method: 'POST',
        body: payload,
      }),
    onSuccess: (data) => {
      queryClient.setQueryData(['bookings', 'detail', data.booking.id], { booking: data.booking });
      void queryClient.invalidateQueries({ queryKey: ['bookings'] });
      void queryClient.invalidateQueries({ queryKey: ['slots'] });
    },
  });
}

export function useRetryPaymentMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (bookingId: string) =>
      apiFetch<BookingCheckoutResponse>(`/api/v1/bookings/${bookingId}/retry-payment`, {
        method: 'POST',
      }),
    onSuccess: (data) => {
      queryClient.setQueryData(['bookings', 'detail', data.booking.id], { booking: data.booking });
      void queryClient.invalidateQueries({ queryKey: ['bookings'] });
    },
  });
}

export function useSubmitManualProofMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ bookingId, manualBankRef, file }: { bookingId: string; manualBankRef: string; file: File }) => {
      const formData = new FormData();
      formData.append('manualBankRef', manualBankRef);
      formData.append('file', file);
      return apiFetch<{ booking: BookingRecordDto }>(`/api/v1/bookings/${bookingId}/manual-proof`, {
        method: 'POST',
        formData,
      });
    },
    onSuccess: (data) => {
      queryClient.setQueryData(['bookings', 'detail', data.booking.id], data);
      void queryClient.invalidateQueries({ queryKey: ['bookings'] });
    },
  });
}
