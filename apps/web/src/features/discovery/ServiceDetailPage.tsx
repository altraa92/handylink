import { formatMinorUsd, type ServiceCategory } from '@handylink/shared';
import { DateTime } from 'luxon';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../../api/auth-context';
import { useServiceDetail, useServiceReviews } from './api';
import { EmptyState, ErrorState, LoadingSkeleton, StatusBadge } from '../../components/States';

const CATEGORY_LABELS: Record<ServiceCategory, string> = {
  cleaning: 'Cleaning',
  plumbing: 'Plumbing',
  electrical: 'Electrical',
  tutoring: 'Tutoring',
};

function renderStars(rating: number): string {
  const clamped = Math.max(0, Math.min(5, Math.round(rating)));
  return '★'.repeat(clamped) + '☆'.repeat(5 - clamped);
}

export function ServiceDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const [selectedPhotoIdx, setSelectedPhotoIdx] = useState(0);

  const detailQuery = useServiceDetail(id);
  const reviewsQuery = useServiceReviews(id);

  if (detailQuery.isLoading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
        <LoadingSkeleton variant="detail" />
      </div>
    );
  }

  if (detailQuery.isError || !detailQuery.data?.service) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8">
        <ErrorState
          title="Service not available"
          message={
            detailQuery.error?.message ?? 'This service listing could not be found or is inactive.'
          }
          onRetry={() => void detailQuery.refetch()}
        />
        <div className="mt-6">
          <Link to="/" className="text-sm font-semibold text-indigo-600 hover:underline">
            ← Back to all services
          </Link>
        </div>
      </div>
    );
  }

  const service = detailQuery.data.service;
  const reviews = reviewsQuery.data?.reviews ?? [];
  const photos = service.photos;
  const activePhoto = photos[selectedPhotoIdx] ?? photos[0] ?? null;

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <nav aria-label="Breadcrumb" className="mb-6 flex items-center gap-2 text-sm text-slate-500">
        <Link to="/" className="hover:text-indigo-600">
          Services
        </Link>
        <span>/</span>
        <Link to={`/?category=${service.category}`} className="hover:text-indigo-600">
          {CATEGORY_LABELS[service.category]}
        </Link>
        <span>/</span>
        <span className="truncate font-medium text-slate-800">{service.title}</span>
      </nav>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
        {/* Main Content */}
        <div className="space-y-8 lg:col-span-2">
          {/* Photos */}
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
            <div className="relative aspect-[16/9] w-full bg-slate-100">
              {activePhoto ? (
                <img
                  src={activePhoto}
                  alt={service.title}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-indigo-50 to-slate-100 text-indigo-500">
                  <span className="text-sm font-semibold tracking-wider uppercase">
                    {CATEGORY_LABELS[service.category]} Service
                  </span>
                </div>
              )}
            </div>
            {photos.length > 1 ? (
              <div className="flex gap-2 overflow-x-auto border-t border-slate-100 p-3">
                {photos.map((photoUrl, idx) => (
                  <button
                    key={photoUrl + idx}
                    type="button"
                    onClick={() => setSelectedPhotoIdx(idx)}
                    className={`h-16 w-24 shrink-0 overflow-hidden rounded-lg border-2 transition ${
                      idx === selectedPhotoIdx ? 'border-indigo-600' : 'border-transparent opacity-75 hover:opacity-100'
                    }`}
                  >
                    <img
                      src={photoUrl}
                      alt={`${service.title} thumbnail ${idx + 1}`}
                      className="h-full w-full object-cover"
                    />
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          {/* Service Info */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
                {CATEGORY_LABELS[service.category]}
              </span>
              {service.provider.planTier === 'pro' ? (
                <span className="rounded-full bg-indigo-600 px-3 py-1 text-xs font-bold text-white">
                  Pro Provider
                </span>
              ) : null}
              <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700">
                {service.durationMinutes} minutes
              </span>
            </div>

            <h1 className="mt-4 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              {service.title}
            </h1>

            <p className="mt-4 whitespace-pre-line text-sm leading-relaxed text-slate-700 sm:text-base">
              {service.description ?? 'No detailed description provided.'}
            </p>

            {/* Cancellation Policy Summary */}
            <div className="mt-8 rounded-xl border border-slate-200 bg-slate-50 p-5">
              <h2 className="text-sm font-semibold text-slate-900">
                Escrow &amp; Cancellation Policy Summary
              </h2>
              <ul className="mt-2.5 space-y-1.5 text-xs text-slate-600 sm:text-sm">
                <li>
                  • <strong>100% Upfront Escrow:</strong> Your payment is held safely by HandyLink
                  until job completion (or 48h auto-release).
                </li>
                <li>
                  • <strong>Standard Cancellation Windows:</strong> Full refund when canceled at
                  least 48 hours before start; 50% refund between 24–48 hours; non-refundable
                  within 24 hours.
                </li>
                <li>
                  • Exact cancellation rules from the provider are snapshotted onto your booking at
                  checkout.
                </li>
              </ul>
            </div>
          </div>

          {/* Verified Customer Reviews */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">
                Verified Customer Reviews ({reviews.length})
              </h2>
              {service.provider.reviewCount > 0 ? (
                <div className="flex items-center gap-1.5 text-sm font-semibold text-amber-700">
                  <span>★</span>
                  <span>{service.provider.avgRating.toFixed(1)} average</span>
                </div>
              ) : null}
            </div>

            <div className="mt-5">
              {reviewsQuery.isLoading ? (
                <LoadingSkeleton rows={3} />
              ) : reviewsQuery.isError ? (
                <ErrorState
                  message="Unable to load customer reviews."
                  onRetry={() => void reviewsQuery.refetch()}
                />
              ) : reviews.length === 0 ? (
                <EmptyState
                  title="No reviews yet"
                  description="Be the first verified customer to book and review this service."
                />
              ) : (
                <div className="divide-y divide-slate-100">
                  {reviews.map((review) => (
                    <article key={review.id} className="py-4 first:pt-0 last:pb-0">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <span className="text-sm font-semibold text-slate-900">
                            {review.reviewerName}
                          </span>
                          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                            Verified Booking
                          </span>
                        </div>
                        <span className="text-xs text-slate-500">
                          {DateTime.fromISO(review.createdAt).toLocaleString(DateTime.DATE_MED)}
                        </span>
                      </div>
                      <p className="mt-1 text-sm tracking-wide text-amber-500" aria-label={`${review.rating} out of 5 stars`}>
                        {renderStars(review.rating)}
                      </p>
                      {review.comment ? (
                        <p className="mt-2 text-sm text-slate-700">{review.comment}</p>
                      ) : null}
                    </article>
                  ))}
                </div>
              )}
            </div>
          </section>
        </div>

        {/* Booking & Provider Sidebar */}
        <aside className="space-y-6">
          <div className="sticky top-24 space-y-6">
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="flex items-baseline justify-between">
                <div>
                  <span className="text-xs font-medium text-slate-500 uppercase">Total price</span>
                  <p className="text-3xl font-bold text-slate-900">
                    {formatMinorUsd(service.priceMinor)}
                  </p>
                </div>
                <span className="text-sm text-slate-600">{service.durationMinutes} min</span>
              </div>

              <div className="mt-6">
                <Link
                  to={`/services/${service.id}/book`}
                  className="flex w-full items-center justify-center rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700"
                >
                  Book Now
                </Link>
                {user && user.role !== 'customer' ? (
                  <p className="mt-2 text-center text-xs text-amber-700">
                    Signed in as {user.role}. Booking checkout requires a customer account.
                  </p>
                ) : (
                  <p className="mt-2 text-center text-xs text-slate-500">
                    10-minute slot hold · Instant or manual escrow checkout
                  </p>
                )}
              </div>
            </div>

            {/* Provider Card */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
              <h3 className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
                Service Provider
              </h3>
              <div className="mt-3 flex items-start justify-between gap-2">
                <div>
                  <p className="text-base font-bold text-slate-900">{service.provider.fullName}</p>
                  <p className="text-xs text-slate-500">
                    {service.provider.cityLabel ?? 'Verified local service area'}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-1">
                  {service.provider.planTier === 'pro' ? (
                    <StatusBadge status="pro" label="Pro" />
                  ) : (
                    <StatusBadge status="free" label="Standard" />
                  )}
                  <StatusBadge
                    status={service.provider.kycStatus}
                    label={
                      service.provider.kycStatus === 'approved'
                        ? 'KYC Verified'
                        : service.provider.kycStatus
                    }
                  />
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-4 text-sm">
                <span className="text-slate-600">Rating</span>
                <span className="font-semibold text-slate-900">
                  {service.provider.reviewCount > 0
                    ? `★ ${service.provider.avgRating.toFixed(1)} (${service.provider.reviewCount} reviews)`
                    : 'No reviews yet'}
                </span>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
