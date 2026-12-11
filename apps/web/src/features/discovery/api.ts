import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../../api/client';
import type {
  ServiceDetailDto,
  ServiceReviewDto,
  ServiceSearchParams,
  ServiceSearchResponse,
} from '../../api/types';

function buildServicesQueryString(params: ServiceSearchParams): string {
  const search = new URLSearchParams();
  if (params.category) search.set('category', params.category);
  if (params.q && params.q.trim().length > 0) search.set('q', params.q.trim());
  if (params.minPrice !== undefined) search.set('minPrice', String(params.minPrice));
  if (params.maxPrice !== undefined) search.set('maxPrice', String(params.maxPrice));
  if (params.lat !== undefined && params.lng !== undefined) {
    search.set('lat', String(params.lat));
    search.set('lng', String(params.lng));
    if (params.radiusKm !== undefined) {
      search.set('radiusKm', String(params.radiusKm));
    }
  }
  if (params.minRating !== undefined) search.set('minRating', String(params.minRating));
  if (params.sort) search.set('sort', params.sort);
  if (params.page !== undefined) search.set('page', String(params.page));
  if (params.limit !== undefined) search.set('limit', String(params.limit));
  const qs = search.toString();
  return qs ? `?${qs}` : '';
}

export function useServicesSearch(params: ServiceSearchParams) {
  return useQuery({
    queryKey: ['services', 'search', params],
    queryFn: () =>
      apiFetch<ServiceSearchResponse>(`/api/v1/services${buildServicesQueryString(params)}`),
  });
}

export function useServiceDetail(serviceId: string | undefined) {
  return useQuery({
    queryKey: ['services', 'detail', serviceId],
    enabled: Boolean(serviceId),
    queryFn: () => apiFetch<{ service: ServiceDetailDto }>(`/api/v1/services/${serviceId}`),
  });
}

export function useServiceReviews(serviceId: string | undefined) {
  return useQuery({
    queryKey: ['services', 'reviews', serviceId],
    enabled: Boolean(serviceId),
    queryFn: () =>
      apiFetch<{ reviews: ServiceReviewDto[] }>(`/api/v1/services/${serviceId}/reviews`),
  });
}
