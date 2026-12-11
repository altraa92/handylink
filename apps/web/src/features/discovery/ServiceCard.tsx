import { formatMinorUsd } from '@handylink/shared';
import { Link } from 'react-router-dom';
import type { ServiceSearchItemDto } from '../../api/types';
import {
  CategoryIcon,
  CategoryIllustration,
  IconArrowRight,
  IconClock,
  IconStar,
  VerifiedProSealSvg,
} from '../../components/BrandSvg';
import { CATEGORY_LABELS, formatDuration, Monogram } from './catalog';

export function ServiceCard({ item }: { item: ServiceSearchItemDto }) {
  const isPro = item.planTier === 'pro';
  const hasRating = item.reviewCount > 0;

  return (
    <Link
      to={`/services/${item.id}`}
      className="group flex flex-col overflow-hidden rounded-2xl border border-[#E6E2DA] bg-white shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:border-[#C85A32]/50 hover:shadow-md focus-visible:border-[#C85A32]"
    >
      {/* Cover */}
      <div className="relative h-44 w-full overflow-hidden bg-[#EFECE5]">
        {item.photos.length > 0 ? (
          <img
            src={item.photos[0]}
            alt={item.title}
            loading="lazy"
            className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="h-full w-full transition duration-500 group-hover:scale-[1.03]">
            <CategoryIllustration category={item.category} />
          </div>
        )}

        <div className="absolute top-3 left-3 flex items-center gap-1.5">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/90 py-1 pr-2.5 pl-2 text-[11px] font-semibold text-[#171614] shadow-sm ring-1 ring-black/5 backdrop-blur-sm">
            <CategoryIcon category={item.category} className="h-3.5 w-3.5 text-[#0F241D]" />
            {CATEGORY_LABELS[item.category]}
          </span>
          {isPro ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#0F241D]/90 py-1 pr-2.5 pl-1.5 text-[11px] font-bold tracking-wide text-[#F7F5F0] shadow-sm backdrop-blur-sm">
              <VerifiedProSealSvg className="h-3.5 w-3.5" />
              Pro
            </span>
          ) : null}
        </div>

        {item.distanceKm !== null ? (
          <span className="hl-num absolute right-3 bottom-3 rounded-full bg-[#0F241D]/80 px-2 py-0.5 text-[11px] font-medium text-[#F7F5F0] backdrop-blur-sm">
            {item.distanceKm.toFixed(1)} km
          </span>
        ) : null}
      </div>

      {/* Body */}
      <div className="flex flex-1 flex-col px-4 pt-3.5 pb-3">
        <h2 className="line-clamp-1 text-[15px] leading-snug font-bold text-[#171614] transition-colors group-hover:text-[#0F241D]">
          {item.title}
        </h2>
        <p className="mt-1 line-clamp-2 min-h-[2.5rem] text-[13px] leading-5 text-[#57534E]">
          {item.description ?? 'Professional local service backed by HandyLink escrow.'}
        </p>

        <div className="mt-3 flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2">
            <Monogram name={item.providerName} />
            <div className="min-w-0 leading-tight">
              <p className="truncate text-[13px] font-semibold text-[#171614]">{item.providerName}</p>
              <p className="truncate text-[11.5px] text-[#78716C]">
                {item.cityLabel ?? 'Local service area'}
              </p>
            </div>
          </div>
          {hasRating ? (
            <span
              className="flex shrink-0 items-center gap-1 text-[12px] text-[#57534E]"
              aria-label={`Rated ${item.avgRating.toFixed(1)} out of 5 from ${item.reviewCount} reviews`}
            >
              <IconStar className="h-3.5 w-3.5 text-[#C85A32]" />
              <span className="hl-num font-semibold text-[#171614]">{item.avgRating.toFixed(1)}</span>
              <span className="hl-num text-[#A8A29E]">({item.reviewCount})</span>
            </span>
          ) : (
            <span className="shrink-0 rounded-full bg-[#FDF1EC] px-2 py-0.5 text-[10.5px] font-bold tracking-wide text-[#AE4B27] uppercase">
              New
            </span>
          )}
        </div>
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between border-t border-[#EFECE5] px-4 py-2.5">
        <div className="flex items-center gap-2">
          <span className="hl-num text-[17px] font-semibold text-[#171614]">
            {formatMinorUsd(item.priceMinor)}
          </span>
          <span className="inline-flex items-center gap-1 rounded-md bg-[#EFECE5] px-1.5 py-0.5 text-[11px] text-[#57534E]">
            <IconClock className="h-3 w-3" />
            <span className="hl-num">{formatDuration(item.durationMinutes)}</span>
          </span>
        </div>
        <span className="inline-flex items-center gap-1 text-[13px] font-bold text-[#C85A32]">
          Book
          <IconArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
        </span>
      </div>
    </Link>
  );
}
