import type {
  BookingStatus,
  CancellationPolicy,
  DisputeResolution,
  DisputeStatus,
  PaymentProviderName,
} from '@handylink/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { DateTime } from 'luxon';
import { apiFetch } from '../../api/client';
import type { ServiceDetailDto } from '../../api/types';

export interface CustomerBookingListItemDto {
  id: string;
  bookingCode: string;
  customerId: string;
  providerId: string;
  serviceId: string;
  startsAt: string;
  endsAt: string;
  status: BookingStatus;
  priceMinor: number;
  currency: string;
  customerTimezone: string;
  providerTimezone: string;
  createdAt: string;
}

export interface CustomerBookingDetailDto extends CustomerBookingListItemDto {
  holdExpiresAt: string | null;
  autoReleaseAt: string | null;
  fundsReleasedAt: string | null;
  completedAt: string | null;
  paymentProvider: PaymentProviderName | null;
  externalPaymentId: string | null;
  manualProofS3Key: string | null;
  manualBankRef: string | null;
  manualRejectionReason: string | null;
  platformFeeBps: number | null;
  cancellationPolicySnapshot: CancellationPolicy;
  updatedAt: string;
}

export interface SlotItemDto {
  startsAtUtc: string;
  endsAtUtc: string;
  customerLocalStart: string;
  providerLocalStart: string;
}

export interface AvailableSlotsResponseDto {
  providerId: string;
  serviceId: string;
  providerTimezone: string;
  customerTimezone: string;
  durationMinutes: number;
  slots: SlotItemDto[];
}

export type CheckoutResultDto =
  | {
      mode: 'redirect';
      externalPaymentId: string;
      checkoutUrl: string;
      expiresAt: string;
    }
  | {
      mode: 'manual_transfer';
      externalPaymentId: string;
      bankInstructions: {
        bankName: string;
        accountName: string;
        accountNumber: string;
        routingNumber: string;
        reference: string;
        amountMinor: number;
        currency: string;
      };
    };

export interface DisputeDto {
  id: string;
  bookingId: string;
  openedByUserId: string;
  openedAfterRelease: boolean;
  reason: string;
  status: DisputeStatus;
  resolution: DisputeResolution | null;
  refundAmountMinor: number | null;
  releaseAmountMinor: number | null;
  resolutionNotes: string | null;
  createdAt: string;
  resolvedAt: string | null;
}

export interface DisputeEvidenceDto {
  id: string;
  disputeId: string;
  uploadedByUserId: string;
  fileS3Key: string;
  mimeType: string;
  description: string | null;
  createdAt: string;
}

export interface DisputeDetailResponseDto {
  dispute: DisputeDto;
  evidence: DisputeEvidenceDto[];
  booking: CustomerBookingDetailDto;
}

export interface ReviewDto {
  id: string;
  bookingId: string;
  customerId: string;
  providerId: string;
  rating: number;
  comment: string | null;
  createdAt: string;
}

export function formatBookingDateTime(isoUtc: string, zone: string): string {
  const dt = DateTime.fromISO(isoUtc, { zone: 'utc' }).setZone(zone);
  if (!dt.isValid) return isoUtc;
  return dt.toFormat('ccc, LLL d, yyyy · h:mm a ZZZZ');
}

export function formatSlotLabel(isoUtc: string, zone: string): string {
  const dt = DateTime.fromISO(isoUtc, { zone: 'utc' }).setZone(zone);
  if (!dt.isValid) return isoUtc;
  return dt.toFormat('h:mm a ZZZZ');
}

export function useCustomerBookings() {
  return useQuery({
    queryKey: ['bookings', 'customer'],
    queryFn: () => apiFetch<{ bookings: CustomerBookingListItemDto[] }>('/api/v1/bookings'),
  });
}

export function useCustomerBookingDetail(bookingId: string | null) {
  return useQuery({
    queryKey: ['bookings', 'detail', bookingId],
    enabled: Boolean(bookingId),
    queryFn: () =>
      apiFetch<{ booking: CustomerBookingDetailDto }>(`/api/v1/bookings/${bookingId}`),
  });
}

export function useServiceSummary(serviceId: string) {
  return useQuery({
    queryKey: ['services', 'detail', serviceId],
    enabled: Boolean(serviceId),
    staleTime: 5 * 60_000,
    queryFn: () => apiFetch<{ service: ServiceDetailDto }>(`/api/v1/services/${serviceId}`),
  });
}

export function useRescheduleSlots(params: {
  providerId: string | undefined;
  serviceId: string | undefined;
  date: string;
  tz: string;
  enabled: boolean;
}) {
  return useQuery({
    queryKey: ['slots', params.providerId, params.serviceId, params.date, params.tz],
    enabled:
      params.enabled &&
      Boolean(params.providerId && params.serviceId && params.date && params.tz),
    queryFn: () => {
      const search = new URLSearchParams({
        serviceId: params.serviceId!,
        date: params.date,
        tz: params.tz,
      });
      return apiFetch<AvailableSlotsResponseDto>(
        `/api/v1/providers/${params.providerId}/slots?${search.toString()}`,
      );
    },
  });
}

export function useRescheduleBookingMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ bookingId, startsAtUtc }: { bookingId: string; startsAtUtc: string }) =>
      apiFetch<{ booking: CustomerBookingDetailDto }>(`/api/v1/bookings/${bookingId}/reschedule`, {
        method: 'POST',
        body: { startsAtUtc },
      }),
    onSuccess: (data) => {
      queryClient.setQueryData(['bookings', 'detail', data.booking.id], data);
      void queryClient.invalidateQueries({ queryKey: ['bookings'] });
      void queryClient.invalidateQueries({ queryKey: ['slots'] });
    },
  });
}

export function useCancelBookingMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (bookingId: string) =>
      apiFetch<{ booking: CustomerBookingDetailDto; refundMinor: number }>(
        `/api/v1/bookings/${bookingId}/cancel`,
        {
          method: 'POST',
          body: {},
        },
      ),
    onSuccess: (data) => {
      queryClient.setQueryData(['bookings', 'detail', data.booking.id], { booking: data.booking });
      void queryClient.invalidateQueries({ queryKey: ['bookings'] });
      void queryClient.invalidateQueries({ queryKey: ['slots'] });
    },
  });
}

export function useConfirmCompletionMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (bookingId: string) =>
      apiFetch<{ booking: CustomerBookingDetailDto; alreadyReleased: boolean }>(
        `/api/v1/bookings/${bookingId}/confirm-completion`,
        {
          method: 'POST',
          body: {},
        },
      ),
    onSuccess: (data) => {
      queryClient.setQueryData(['bookings', 'detail', data.booking.id], { booking: data.booking });
      void queryClient.invalidateQueries({ queryKey: ['bookings'] });
    },
  });
}

export function useRetryBookingPaymentMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (bookingId: string) =>
      apiFetch<{ booking: CustomerBookingDetailDto; checkout: CheckoutResultDto }>(
        `/api/v1/bookings/${bookingId}/retry-payment`,
        {
          method: 'POST',
        },
      ),
    onSuccess: (data) => {
      queryClient.setQueryData(['bookings', 'detail', data.booking.id], { booking: data.booking });
      void queryClient.invalidateQueries({ queryKey: ['bookings'] });
    },
  });
}

export function useUploadManualProofMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      bookingId,
      manualBankRef,
      file,
    }: {
      bookingId: string;
      manualBankRef: string;
      file: File;
    }) => {
      const formData = new FormData();
      formData.append('manualBankRef', manualBankRef);
      formData.append('file', file);
      return apiFetch<{ booking: CustomerBookingDetailDto }>(
        `/api/v1/bookings/${bookingId}/manual-proof`,
        {
          method: 'POST',
          formData,
        },
      );
    },
    onSuccess: (data) => {
      queryClient.setQueryData(['bookings', 'detail', data.booking.id], data);
      void queryClient.invalidateQueries({ queryKey: ['bookings'] });
    },
  });
}

export function useOpenDisputeMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ bookingId, reason }: { bookingId: string; reason: string }) =>
      apiFetch<{ dispute: DisputeDto }>(`/api/v1/bookings/${bookingId}/disputes`, {
        method: 'POST',
        body: { reason },
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['bookings'] });
    },
  });
}

export function useUploadDisputeEvidenceMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      disputeId,
      file,
      description,
    }: {
      disputeId: string;
      file: File;
      description?: string;
    }) => {
      const formData = new FormData();
      formData.append('file', file);
      if (description && description.trim().length > 0) {
        formData.append('description', description.trim());
      }
      return apiFetch<{ evidence: DisputeEvidenceDto }>(`/api/v1/disputes/${disputeId}/evidence`, {
        method: 'POST',
        formData,
      });
    },
    onSuccess: (_data, vars) => {
      void queryClient.invalidateQueries({ queryKey: ['disputes', vars.disputeId] });
    },
  });
}

export function useDisputeDetail(disputeId: string | null) {
  return useQuery({
    queryKey: ['disputes', disputeId],
    enabled: Boolean(disputeId),
    queryFn: () => apiFetch<DisputeDetailResponseDto>(`/api/v1/disputes/${disputeId}`),
  });
}

export function useCreateReviewMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      bookingId,
      rating,
      comment,
    }: {
      bookingId: string;
      rating: number;
      comment?: string;
    }) =>
      apiFetch<{ review: ReviewDto }>(`/api/v1/bookings/${bookingId}/reviews`, {
        method: 'POST',
        body: comment && comment.trim().length > 0 ? { rating, comment: comment.trim() } : { rating },
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['services'] });
      void queryClient.invalidateQueries({ queryKey: ['bookings'] });
    },
  });
}

export function useEraseAccountMutation() {
  return useMutation({
    mutationFn: () =>
      apiFetch<{ erased: true }>('/api/v1/users/me', {
        method: 'DELETE',
      }),
  });
}
