import { formatMinorUsd } from '@handylink/shared';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useServiceDetail, useServiceReviews } from './api';
import { CATEGORY_LABELS, formatDuration, Monogram, resolveServicePhoto } from './catalog';
import { useAuth } from '../../api/auth-context';
import {
  CategoryIcon,
  CategoryIllustration,
  EscrowShieldSvg,
  IconArrowLeft,
  IconArrowRight,
  IconCheck,
  IconClock,
  IconPin,
  IconStar,
} from '../../components/BrandSvg';
import { EmptyState, ErrorState, LoadingSkeleton } from '../../components/States';

function formatReviewDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function ServiceDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const detailQuery = useServiceDetail(id);
  const reviewsQuery = useServiceReviews(id);
  const [activePhotoIndex, setActivePhotoIndex] = useState(0);
  const [imgFailed, setImgFailed] = useState(false);

  if (detailQuery.isPending) {
    return (
      <div className="mx-auto max-w-[1200px] px-4 py-8 sm:px-6 lg:px-8">
        <LoadingSkeleton variant="detail" />
      </div>
    );
  }

  if (detailQuery.isError || !detailQuery.data?.service) {
    return (
      <div className="mx-auto max-w-[1200px] px-4 py-8 sm:px-6 lg:px-8">
        <ErrorState
          title="Service not found"
          message={detailQuery.error?.message ?? 'This service may have been removed or deactivated.'}
          onRetry={() => {
            void detailQuery.refetch();
          }}
        />
        <Link
          to="/"
          className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-neutral-600 hover:text-neutral-900"
        >
          <IconArrowLeft className="h-4 w-4" />
          Back to all services
        </Link>
      </div>
    );
  }

  const service = detailQuery.data.service;
  const reviews = reviewsQuery.data?.reviews ?? [];
  const isPro = service.provider.planTier === 'pro';
  const isCustomer = !user || user.role === 'customer';
  const photos =
    service.photos.length > 0
      ? service.photos
      : [resolveServicePhoto([], service.category, service.title)];
  const currentPhoto = photos[Math.min(activePhotoIndex, photos.length - 1)];

  return (
    <div className="mx-auto max-w-[1200px] px-4 py-6 sm:px-6 lg:px-8">
      {/* Breadcrumb & Title Header */}
      <div className="mb-5">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-neutral-500 transition hover:text-neutral-900"
        >
          <IconArrowLeft className="h-4 w-4" />
          All services
        </Link>

        <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-neutral-900 sm:text-3xl">
              {service.title}
            </h1>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-neutral-600">
              <span className="inline-flex items-center gap-1 font-medium text-neutral-900">
                <IconStar className="h-4 w-4 text-neutral-900" />
                {service.provider.reviewCount > 0
                  ? `${service.provider.avgRating.toFixed(1)} (${service.provider.reviewCount} ${service.provider.reviewCount === 1 ? 'review' : 'reviews'})`
                  : 'New listing'}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CategoryIcon category={service.category} className="h-4 w-4 text-neutral-500" />
                {CATEGORY_LABELS[service.category]}
              </span>
              {service.provider.cityLabel ? (
                <span className="inline-flex items-center gap-1">
                  <IconPin className="h-4 w-4 text-neutral-400" />
                  {service.provider.cityLabel}
                </span>
              ) : null}
              {isPro ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-semibold text-teal-800">
                  <span className="h-1.5 w-1.5 rounded-full bg-teal-600" />
                  Verified Pro
                </span>
              ) : null}
            </div>
          </div>
        </div>
      </div>

      {/* Hero Photo Showcase */}
      <div className="overflow-hidden rounded-2xl bg-neutral-100">
        {!imgFailed ? (
          <img
            src={currentPhoto}
            alt={service.title}
            onError={() => setImgFailed(true)}
            className="h-[280px] w-full object-cover sm:h-[400px]"
          />
        ) : (
          <div className="h-[280px] w-full sm:h-[400px]">
            <CategoryIllustration category={service.category} />
          </div>
        )}
      </div>

      {photos.length > 1 ? (
        <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
          {photos.map((photo, idx) => (
            <button
              key={photo}
              type="button"
              onClick={() => {
                setActivePhotoIndex(idx);
                setImgFailed(false);
              }}
              className={`h-16 w-24 shrink-0 overflow-hidden rounded-lg border-2 transition ${
                idx === activePhotoIndex
                  ? 'border-neutral-900'
                  : 'border-transparent opacity-70 hover:opacity-100'
              }`}
            >
              <img src={photo} alt="" className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      ) : null}

      {/* Main 2-Column Content + Sticky Reservation Card */}
      <div className="mt-8 grid grid-cols-1 gap-10 lg:grid-cols-12">
        <div className="space-y-8 lg:col-span-7">
          {/* Provider Summary */}
          <div className="flex items-center justify-between border-b border-neutral-200 pb-6">
            <div className="flex items-center gap-3.5">
              <Monogram name={service.provider.fullName} size="lg" />
              <div>
                <p className="text-base font-semibold text-neutral-900">
                  Provided by {service.provider.fullName}
                </p>
                <p className="text-sm text-neutral-500">
                  KYC Approved · {service.provider.cityLabel ?? 'Local service area'}
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
              <IconCheck className="h-3.5 w-3.5" />
              ID Verified
            </span>
          </div>

          {/* Description */}
          <div className="border-b border-neutral-200 pb-6">
            <h2 className="text-lg font-semibold text-neutral-900">About this service</h2>
            <p className="mt-3 text-[15px] leading-relaxed text-neutral-600">
              {service.description ??
                'Professional local service delivered by a vetted independent HandyLink provider with transparent upfront pricing and escrow protection.'}
            </p>
          </div>

          {/* Escrow Protection */}
          <div className="border-b border-neutral-200 pb-6">
            <div className="flex items-start gap-4">
              <EscrowShieldSvg className="h-10 w-10 shrink-0" />
              <div>
                <h2 className="text-base font-semibold text-neutral-900">
                  Protected by HandyLink Escrow
                </h2>
                <ul className="mt-2.5 space-y-2 text-sm text-neutral-600">
                  <li className="flex items-center gap-2">
                    <IconCheck className="h-4 w-4 shrink-0 text-emerald-600" />
                    100% of your payment stays locked in escrow until you confirm completion.
                  </li>
                  <li className="flex items-center gap-2">
                    <IconCheck className="h-4 w-4 shrink-0 text-emerald-600" />
                    10-minute checkout hold prevents double-booking while you pay.
                  </li>
                  <li className="flex items-center gap-2">
                    <IconCheck className="h-4 w-4 shrink-0 text-emerald-600" />
                    Full refund if the provider cancels, plus built-in dispute resolution.
                  </li>
                </ul>
              </div>
            </div>
          </div>

          {/* Verified Reviews */}
          <div>
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-neutral-900">
                Verified customer reviews
              </h2>
              <span className="text-sm text-neutral-500">
                {reviews.length} {reviews.length === 1 ? 'review' : 'reviews'}
              </span>
            </div>

            <div className="mt-4">
              {reviewsQuery.isPending ? (
                <LoadingSkeleton rows={2} />
              ) : reviewsQuery.isError ? (
                <ErrorState
                  message={reviewsQuery.error.message}
                  onRetry={() => {
                    void reviewsQuery.refetch();
                  }}
                />
              ) : reviews.length === 0 ? (
                <EmptyState
                  title="No reviews yet"
                  description="Reviews can only be submitted by customers with a completed booking."
                />
              ) : (
                <div className="divide-y divide-neutral-200">
                  {reviews.map((review) => (
                    <article key={review.id} className="py-5 first:pt-2">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5">
                          <Monogram name={review.reviewerName} size="sm" />
                          <div>
                            <p className="text-sm font-semibold text-neutral-900">
                              {review.reviewerName}
                            </p>
                            <p className="text-xs text-neutral-500">
                              {formatReviewDate(review.createdAt)}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-0.5 text-neutral-900">
                          {Array.from({ length: 5 }).map((_, i) => (
                            <IconStar
                              key={i}
                              filled={i < review.rating}
                              className={`h-3.5 w-3.5 ${i < review.rating ? 'text-neutral-900' : 'text-neutral-300'}`}
                            />
                          ))}
                        </div>
                      </div>
                      {review.comment ? (
                        <p className="mt-2.5 text-sm leading-relaxed text-neutral-600">
                          {review.comment}
                        </p>
                      ) : null}
                    </article>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Sticky Reservation Card */}
        <aside className="lg:col-span-5">
          <div className="sticky top-24 rounded-2xl border border-neutral-200 bg-white p-6 shadow-lg shadow-neutral-900/5">
            <div className="flex items-baseline justify-between">
              <div>
                <span className="font-display text-3xl font-bold tracking-tight text-neutral-900 tabular-nums">
                  {formatMinorUsd(service.priceMinor)}
                </span>
                <span className="ml-1.5 text-sm text-neutral-500">fixed price</span>
              </div>
              <span className="inline-flex items-center gap-1 rounded-full bg-neutral-100 px-3 py-1 text-xs font-medium text-neutral-700">
                <IconClock className="h-3.5 w-3.5" />
                {formatDuration(service.durationMinutes)}
              </span>
            </div>

            <div className="mt-5 space-y-2.5 rounded-xl bg-neutral-50 p-4 text-sm text-neutral-600">
              <div className="flex items-center justify-between">
                <span>Escrow protection</span>
                <span className="font-medium text-emerald-700">Included</span>
              </div>
              <div className="flex items-center justify-between">
                <span>Hidden customer fees</span>
                <span className="font-medium text-neutral-900">$0.00</span>
              </div>
              <div className="flex items-center justify-between border-t border-neutral-200 pt-2.5 font-semibold text-neutral-900">
                <span>Total due at checkout</span>
                <span className="hl-num">{formatMinorUsd(service.priceMinor)}</span>
              </div>
            </div>

            <div className="mt-5">
              {isCustomer ? (
                <Link
                  to={`/services/${service.id}/book`}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-neutral-900 px-5 py-3.5 text-sm font-semibold text-white transition hover:bg-neutral-800"
                >
                  Check availability &amp; book
                  <IconArrowRight className="h-4 w-4" />
                </Link>
              ) : (
                <p className="rounded-xl bg-neutral-100 px-4 py-3 text-center text-xs font-medium text-neutral-600">
                  Signed in as <span className="font-semibold">{user?.role}</span>. Switch to a
                  customer account to book this service.
                </p>
              )}
            </div>

            <p className="mt-3 text-center text-xs text-neutral-500">
              Funds are held in escrow until job completion or 48h auto-release.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
