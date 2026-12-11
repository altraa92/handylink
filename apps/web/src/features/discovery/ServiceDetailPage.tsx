import { formatMinorUsd } from '@handylink/shared';
import { DateTime } from 'luxon';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../../api/auth-context';
import {
  CategoryIcon,
  CategoryIllustration,
  EscrowShieldSvg,
  IconArrowLeft,
  IconArrowRight,
  IconCheck,
  IconClock,
  IconLock,
  IconPin,
  IconStar,
  VerifiedProSealSvg,
} from '../../components/BrandSvg';
import { EmptyState, ErrorState, LoadingSkeleton, StatusBadge } from '../../components/States';
import { useServiceDetail, useServiceReviews } from './api';
import { CATEGORY_LABELS, formatDuration, Monogram } from './catalog';

function StarRow({ rating }: { rating: number }) {
  const clamped = Math.max(0, Math.min(5, Math.round(rating)));
  return (
    <div
      className="flex items-center gap-0.5"
      aria-label={`${clamped} out of 5 stars`}
    >
      {[1, 2, 3, 4, 5].map((star) => (
        <IconStar
          key={star}
          filled={star <= clamped}
          className={`h-3.5 w-3.5 ${star <= clamped ? 'text-copper' : 'text-line-strong'}`}
        />
      ))}
    </div>
  );
}

export function ServiceDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const [selectedPhotoIdx, setSelectedPhotoIdx] = useState(0);

  const detailQuery = useServiceDetail(id);
  const reviewsQuery = useServiceReviews(id);

  if (detailQuery.isLoading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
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
          <Link to="/" className="hl-btn-secondary">
            <IconArrowLeft className="h-4 w-4" />
            All Services
          </Link>
        </div>
      </div>
    );
  }

  const service = detailQuery.data.service;
  const reviews = reviewsQuery.data?.reviews ?? [];
  const photos = service.photos;
  const safePhotoIdx = selectedPhotoIdx < photos.length ? selectedPhotoIdx : 0;
  const activePhoto = photos[safePhotoIdx] ?? null;
  const isPro = service.provider.planTier === 'pro';
  const isKycVerified = service.provider.kycStatus === 'approved';
  const hasReviews = service.provider.reviewCount > 0;

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      {/* Architectural Breadcrumb */}
      <nav
        aria-label="Breadcrumb"
        className="mb-6 flex flex-wrap items-center gap-2 text-xs font-semibold text-ink-muted"
      >
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-ink-secondary transition hover:bg-linen hover:text-pine"
        >
          <IconArrowLeft className="h-3.5 w-3.5" />
          All Services
        </Link>
        <span className="text-line-strong" aria-hidden="true">
          /
        </span>
        <Link
          to={`/?category=${service.category}`}
          className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-ink-secondary transition hover:bg-linen hover:text-pine"
        >
          <CategoryIcon category={service.category} className="h-3.5 w-3.5 text-pine" />
          {CATEGORY_LABELS[service.category]}
        </Link>
        <span className="hidden text-line-strong sm:inline" aria-hidden="true">
          /
        </span>
        <span className="hidden truncate text-ink sm:inline">{service.title}</span>
      </nav>

      {/* Asymmetric 12-Col Layout: 7 cols content + 5 cols sticky booking/escrow sidebar */}
      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
        {/* Main Content (7 cols) */}
        <div className="space-y-6 lg:col-span-7">
          {/* Cover Banner / Photo Gallery */}
          <div className="overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
            <div className="relative aspect-[16/9] w-full overflow-hidden bg-linen">
              {activePhoto ? (
                <img
                  src={activePhoto}
                  alt={service.title}
                  className="h-full w-full object-cover"
                />
              ) : (
                <CategoryIllustration category={service.category} />
              )}

              {/* Floating Category Pill & Pro Ribbon */}
              <div className="absolute top-3.5 left-3.5 flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-surface/92 py-1 pr-3 pl-2.5 text-xs font-semibold text-ink shadow-sm ring-1 ring-black/5 backdrop-blur-sm">
                  <CategoryIcon category={service.category} className="h-3.5 w-3.5 text-pine" />
                  {CATEGORY_LABELS[service.category]}
                </span>
                {isPro ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-pine/92 py-1 pr-3 pl-2 text-xs font-bold tracking-wide text-canvas shadow-sm backdrop-blur-sm">
                    <VerifiedProSealSvg className="h-4 w-4" />
                    Pro Provider
                  </span>
                ) : null}
              </div>

              {photos.length > 1 ? (
                <span className="hl-num absolute right-3.5 bottom-3.5 rounded-full bg-pine/85 px-2.5 py-0.5 text-[11px] font-semibold text-canvas backdrop-blur-sm">
                  {safePhotoIdx + 1} / {photos.length}
                </span>
              ) : null}
            </div>

            {photos.length > 1 ? (
              <div className="flex gap-2.5 overflow-x-auto border-t border-line bg-canvas/50 p-3">
                {photos.map((photoUrl, idx) => (
                  <button
                    key={`${photoUrl}-${idx}`}
                    type="button"
                    onClick={() => setSelectedPhotoIdx(idx)}
                    aria-label={`View photo ${idx + 1} of ${photos.length}`}
                    aria-pressed={idx === safePhotoIdx}
                    className={`h-16 w-24 shrink-0 overflow-hidden rounded-xl border-2 transition ${
                      idx === safePhotoIdx
                        ? 'border-copper shadow-sm'
                        : 'border-transparent opacity-70 hover:border-line-strong hover:opacity-100'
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

          {/* Service Editorial Overview */}
          <div className="hl-card p-6 sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="hl-eyebrow flex items-center gap-2 text-copper">
                <span className="h-1.5 w-1.5 rounded-full bg-copper" aria-hidden="true" />
                {CATEGORY_LABELS[service.category]} Service
              </p>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-linen px-3 py-1 text-xs font-semibold text-ink-secondary">
                <IconClock className="h-3.5 w-3.5 text-pine" />
                <span className="hl-num">{formatDuration(service.durationMinutes)}</span>
              </span>
            </div>

            <h1 className="mt-3 text-2xl leading-tight font-extrabold tracking-[-0.025em] text-ink sm:text-3xl">
              {service.title}
            </h1>

            <p className="mt-4 whitespace-pre-line text-sm leading-7 text-ink-secondary sm:text-[15px]">
              {service.description ?? 'No detailed description provided.'}
            </p>

            {/* Escrow & Cancellation Policy Summary */}
            <div className="mt-8 rounded-xl border border-line bg-canvas p-5">
              <div className="flex items-center gap-2">
                <IconLock className="h-4 w-4 text-trust" />
                <h2 className="hl-eyebrow text-pine">Escrow &amp; Cancellation Policy Summary</h2>
              </div>
              <ul className="mt-3.5 space-y-2.5 text-xs leading-relaxed text-ink-secondary sm:text-sm">
                <li className="flex items-start gap-2.5">
                  <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-trust-soft text-trust">
                    <IconCheck className="h-3 w-3" />
                  </span>
                  <span>
                    <strong className="font-semibold text-ink">100% Upfront Escrow:</strong> Your
                    payment is held safely by HandyLink until job completion (or 48h auto-release).
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-trust-soft text-trust">
                    <IconCheck className="h-3 w-3" />
                  </span>
                  <span>
                    <strong className="font-semibold text-ink">
                      Standard Cancellation Windows:
                    </strong>{' '}
                    Full refund when canceled at least 48 hours before start; 50% refund between
                    24–48 hours; non-refundable within 24 hours.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-trust-soft text-trust">
                    <IconCheck className="h-3 w-3" />
                  </span>
                  <span>
                    Exact cancellation rules from the provider are snapshotted onto your booking at
                    checkout.
                  </span>
                </li>
              </ul>
            </div>
          </div>

          {/* Verified Customer Reviews */}
          <section className="hl-card p-6 sm:p-8" aria-labelledby="reviews-heading">
            <div className="flex flex-wrap items-end justify-between gap-3 border-b border-line pb-5">
              <div>
                <p className="hl-eyebrow text-ink-muted">Verified Feedback</p>
                <h2
                  id="reviews-heading"
                  className="mt-1 flex items-center gap-2 text-lg font-extrabold text-ink sm:text-xl"
                >
                  Verified Customer Reviews
                  <span className="hl-num rounded-full border border-line bg-linen px-2.5 py-0.5 text-xs font-semibold text-ink-secondary">
                    {reviews.length}
                  </span>
                </h2>
              </div>
              {hasReviews ? (
                <div className="inline-flex items-center gap-1.5 rounded-full border border-copper-line bg-copper-soft px-3 py-1 text-xs font-semibold text-copper-hover">
                  <IconStar className="h-3.5 w-3.5 text-copper" />
                  <span className="hl-num font-bold text-ink">
                    {service.provider.avgRating.toFixed(1)}
                  </span>
                  <span>average</span>
                </div>
              ) : null}
            </div>

            <div className="mt-6">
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
                <div className="divide-y divide-line">
                  {reviews.map((review) => (
                    <article key={review.id} className="py-5 first:pt-0 last:pb-0">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-3">
                          <Monogram name={review.reviewerName} size="md" />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="truncate text-sm font-bold text-ink">
                                {review.reviewerName}
                              </span>
                              <span className="inline-flex items-center gap-1 rounded-full border border-trust-line bg-trust-soft px-2 py-0.5 text-[11px] font-semibold text-trust">
                                <IconCheck className="h-3 w-3" />
                                Verified Booking
                              </span>
                            </div>
                            <div className="mt-1">
                              <StarRow rating={review.rating} />
                            </div>
                          </div>
                        </div>
                        <time
                          dateTime={review.createdAt}
                          className="hl-num shrink-0 text-xs text-ink-muted"
                        >
                          {DateTime.fromISO(review.createdAt).toLocaleString(DateTime.DATE_MED)}
                        </time>
                      </div>
                      {review.comment ? (
                        <p className="mt-3 pl-12 text-sm leading-relaxed text-ink-secondary">
                          {review.comment}
                        </p>
                      ) : null}
                    </article>
                  ))}
                </div>
              )}
            </div>
          </section>
        </div>

        {/* Sticky Booking & Escrow Sidebar (5 cols) */}
        <aside className="lg:col-span-5">
          <div className="space-y-5 lg:sticky lg:top-20">
            {/* Booking & Escrow Card */}
            <div className="hl-card overflow-hidden">
              <div className="p-6">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="hl-eyebrow text-ink-muted">Fixed Service Total</p>
                    <p className="hl-num mt-1 text-3xl font-bold text-ink">
                      {formatMinorUsd(service.priceMinor)}
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-linen px-2.5 py-1.5 text-xs font-semibold text-ink-secondary">
                    <IconClock className="h-3.5 w-3.5 text-pine" />
                    <span className="hl-num">{formatDuration(service.durationMinutes)}</span>
                  </span>
                </div>

                {/* Escrow Breakdown */}
                <div className="mt-5 flex items-start gap-3.5 rounded-xl border border-trust-line bg-trust-soft/70 p-4">
                  <EscrowShieldSvg className="h-11 w-11 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-pine">HandyLink Escrow Protection</p>
                    <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                      100% held in escrow until job completion or 48h auto-release.
                    </p>
                    <div className="mt-2.5 flex flex-wrap gap-x-3 gap-y-1 text-[11px] font-semibold text-trust">
                      <span className="inline-flex items-center gap-1">
                        <IconCheck className="h-3 w-3" />
                        Atomic slot hold
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <IconCheck className="h-3 w-3" />
                        Double-entry ledger
                      </span>
                    </div>
                  </div>
                </div>

                {/* Primary Booking CTA */}
                <div className="mt-5">
                  <Link
                    to={`/services/${service.id}/book`}
                    className="hl-btn-primary w-full py-3 text-sm"
                  >
                    Check Availability &amp; Book
                    <IconArrowRight className="h-4 w-4" />
                  </Link>

                  {user && user.role !== 'customer' ? (
                    <p className="mt-3 rounded-xl border border-amber-line bg-amber-soft px-3 py-2 text-center text-xs font-medium text-amber-warm">
                      Signed in as {user.role}. Booking checkout requires a customer account.
                    </p>
                  ) : (
                    <p className="mt-3 flex items-center justify-center gap-1.5 text-xs text-ink-muted">
                      <IconLock className="h-3.5 w-3.5 text-trust" />
                      10-minute slot hold · Instant or manual escrow checkout
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* Provider Trust Card */}
            <div className="hl-card p-6">
              <div className="flex items-center justify-between gap-2">
                <p className="hl-eyebrow text-ink-muted">Service Provider</p>
                {isPro ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-pine py-0.5 pr-2.5 pl-1.5 text-[11px] font-bold text-canvas">
                    <VerifiedProSealSvg className="h-3.5 w-3.5" />
                    Pro
                  </span>
                ) : (
                  <StatusBadge status="free" label="Standard" />
                )}
              </div>

              <div className="mt-4 flex items-start gap-3.5">
                <Monogram name={service.provider.fullName} size="lg" />
                <div className="min-w-0 flex-1">
                  <h3 className="truncate text-base font-extrabold text-ink">
                    {service.provider.fullName}
                  </h3>
                  <p className="mt-0.5 flex items-center gap-1.5 text-xs text-ink-muted">
                    <IconPin className="h-3.5 w-3.5 shrink-0 text-copper" />
                    <span className="truncate">
                      {service.provider.cityLabel ?? 'Verified local service area'}
                    </span>
                  </p>
                  <div className="mt-2.5 flex flex-wrap items-center gap-2">
                    {isKycVerified ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-trust-line bg-trust-soft px-2.5 py-0.5 text-[11px] font-semibold text-trust">
                        <IconCheck className="h-3 w-3" />
                        KYC Verified
                      </span>
                    ) : (
                      <StatusBadge status={service.provider.kycStatus} />
                    )}
                  </div>
                </div>
              </div>

              {/* Provider Key Metrics */}
              <div className="mt-5 grid grid-cols-2 gap-3 border-t border-line pt-4">
                <div className="rounded-xl border border-line bg-canvas px-3.5 py-2.5">
                  <p className="text-[11px] font-semibold text-ink-muted">Rating</p>
                  {hasReviews ? (
                    <div className="mt-1 flex items-center gap-1 text-sm">
                      <IconStar className="h-3.5 w-3.5 text-copper" />
                      <span className="hl-num font-bold text-ink">
                        {service.provider.avgRating.toFixed(1)}
                      </span>
                      <span className="hl-num text-xs text-ink-muted">
                        ({service.provider.reviewCount})
                      </span>
                    </div>
                  ) : (
                    <p className="mt-1 text-xs font-semibold text-copper-hover">New provider</p>
                  )}
                </div>

                <div className="rounded-xl border border-line bg-canvas px-3.5 py-2.5">
                  <p className="text-[11px] font-semibold text-ink-muted">Session length</p>
                  <div className="mt-1 flex items-center gap-1.5 text-sm">
                    <IconClock className="h-3.5 w-3.5 text-pine" />
                    <span className="hl-num font-bold text-ink">
                      {formatDuration(service.durationMinutes)}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
