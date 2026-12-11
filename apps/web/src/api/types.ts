import type {
  KycStatus,
  ServiceCategory,
  SubscriptionPlan,
  UserRole,
} from '@handylink/shared';

export interface AuthUserDto {
  id: string;
  email: string;
  role: UserRole;
  fullName: string;
  phone: string | null;
  avatarUrl: string | null;
  timezone: string;
  emailVerifiedAt: string | null;
  isAdultConfirmed: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AuthSessionResponse {
  user: AuthUserDto;
  accessToken: string;
}

export type ServiceSortOption =
  | 'recommended'
  | 'distance'
  | 'price_asc'
  | 'price_desc'
  | 'rating';

export interface ServiceSearchParams {
  category?: ServiceCategory;
  q?: string;
  minPrice?: number;
  maxPrice?: number;
  lat?: number;
  lng?: number;
  radiusKm?: number;
  minRating?: number;
  sort?: ServiceSortOption;
  page?: number;
  limit?: number;
}

export interface ServiceSearchItemDto {
  id: string;
  providerId: string;
  providerName: string;
  planTier: SubscriptionPlan;
  avgRating: number;
  reviewCount: number;
  cityLabel: string | null;
  category: ServiceCategory;
  title: string;
  description: string | null;
  priceMinor: number;
  currency: string;
  durationMinutes: number;
  photos: string[];
  distanceKm: number | null;
}

export interface ServiceSearchResponse {
  data: ServiceSearchItemDto[];
  meta: {
    page: number;
    limit: number;
    total: number;
  };
}

export interface ServiceDetailDto {
  id: string;
  providerId: string;
  category: ServiceCategory;
  title: string;
  description: string | null;
  priceMinor: number;
  currency: string;
  durationMinutes: number;
  photos: string[];
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  provider: {
    id: string;
    fullName: string;
    planTier: SubscriptionPlan;
    kycStatus: KycStatus;
    avgRating: number;
    reviewCount: number;
    cityLabel: string | null;
  };
}

export interface ServiceReviewDto {
  id: string;
  bookingId: string;
  customerId: string;
  providerId: string;
  rating: number;
  comment: string | null;
  createdAt: string;
  reviewerName: string;
}

export interface NotificationDto {
  id: string;
  userId: string;
  type: string;
  title: string;
  body: string | null;
  metadataJson: Record<string, unknown>;
  readAt: string | null;
  createdAt: string;
}
