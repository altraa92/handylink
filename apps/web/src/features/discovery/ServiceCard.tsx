import { formatMinorUsd } from '@handylink/shared';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { ServiceSearchItemDto } from '../../api/types';
import { CategoryIllustration, IconStar } from '../../components/BrandSvg';
import { CATEGORY_LABELS, formatDuration, resolveServicePhoto } from './catalog';

export function ServiceCard({ item }: { item: ServiceSearchItemDto }) {
  const isPro = item.planTier === 'pro';
  const hasRating = item.reviewCount > 0;
  const photoUrl = resolveServicePhoto(item.photos, item.category, item.title);
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <Link to={`/services/${item.id}`} className="group flex flex-col focus:outline-none">
      {/* Crisp 4:3 photography container: clean, borderless Airbnb aesthetic */}
      <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl bg-neutral-100">
        {!imgFailed ? (
          <img
            src={photoUrl}
            alt={item.title}
            loading="lazy"
            decoding="async"
            width={800}
            height={600}
            onError={() => setImgFailed(true)}
            className="h-full w-full object-cover transition duration-500 ease-out group-hover:scale-[1.04]"
          />
        ) : (
          <CategoryIllustration category={item.category} />
        )}

        {isPro ? (
          <span className="absolute top-3 left-3 inline-flex items-center gap-1 rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-semibold tracking-tight text-neutral-900 shadow-sm backdrop-blur-xs">
            <span className="h-1.5 w-1.5 rounded-full bg-teal-600" aria-hidden="true" />
            Verified Pro
          </span>
        ) : null}

        {item.distanceKm !== null ? (
          <span className="hl-num absolute right-3 bottom-3 rounded-full bg-neutral-900/75 px-2.5 py-0.5 text-[11px] font-medium text-white backdrop-blur-xs">
            {item.distanceKm.toFixed(1)} km
          </span>
        ) : null}
      </div>

      {/* Minimal scannable 4-line typography block */}
      <div className="mt-3 flex flex-col gap-0.5">
        <div className="flex items-start justify-between gap-2">
          <h2 className="line-clamp-1 text-[15px] leading-snug font-semibold text-neutral-900 group-hover:underline">
            {item.title}
          </h2>
          {hasRating ? (
            <span
              className="flex shrink-0 items-center gap-1 pt-0.5 text-[13.5px] font-medium text-neutral-900"
              aria-label={`Rated ${item.avgRating.toFixed(1)} from ${item.reviewCount} reviews`}
            >
              <IconStar className="h-3.5 w-3.5 text-neutral-900" />
              <span className="tabular-nums">{item.avgRating.toFixed(1)}</span>
            </span>
          ) : (
            <span className="shrink-0 pt-0.5 text-[12px] font-medium text-teal-700">New</span>
          )}
        </div>

        <p className="truncate text-[13.5px] text-neutral-500">
          {item.providerName}
          {item.cityLabel ? ` · ${item.cityLabel}` : ''}
        </p>

        <p className="text-[13px] text-neutral-500">
          {CATEGORY_LABELS[item.category]} · {formatDuration(item.durationMinutes)}
        </p>

        <p className="pt-1 text-[15px] text-neutral-900">
          <span className="font-semibold tabular-nums">{formatMinorUsd(item.priceMinor)}</span>
          <span className="font-normal text-neutral-500"> fixed price</span>
        </p>
      </div>
    </Link>
  );
}
