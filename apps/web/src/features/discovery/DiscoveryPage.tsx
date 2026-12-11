import { SERVICE_CATEGORIES, type ServiceCategory } from '@handylink/shared';
import { useMemo, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useServicesSearch } from './api';
import { CATEGORY_LABELS } from './catalog';
import { ServiceCard } from './ServiceCard';
import type { ServiceSearchParams, ServiceSortOption } from '../../api/types';
import {
  CategoryIcon,
  HeroCraftSceneSvg,
  IconCrosshair,
  IconPin,
  IconSearch,
} from '../../components/BrandSvg';
import { EmptyState, ErrorState, LoadingSkeleton } from '../../components/States';

interface LocationPreset {
  id: string;
  label: string;
  lat: number | null;
  lng: number | null;
}

const LOCATION_PRESETS: LocationPreset[] = [
  { id: 'anywhere', label: 'Anywhere', lat: null, lng: null },
  { id: 'sf', label: 'San Francisco, CA', lat: 37.7749, lng: -122.4194 },
  { id: 'nyc', label: 'New York, NY', lat: 40.7128, lng: -74.006 },
  { id: 'austin', label: 'Austin, TX', lat: 30.2672, lng: -97.7431 },
  { id: 'chicago', label: 'Chicago, IL', lat: 41.8781, lng: -87.6298 },
  { id: 'seattle', label: 'Seattle, WA', lat: 47.6062, lng: -122.3321 },
];

const SORT_OPTIONS: Array<{ value: ServiceSortOption; label: string }> = [
  { value: 'recommended', label: 'Recommended' },
  { value: 'distance', label: 'Nearest first' },
  { value: 'price_asc', label: 'Price: low → high' },
  { value: 'price_desc', label: 'Price: high → low' },
  { value: 'rating', label: 'Highest rated' },
];

const RADIUS_OPTIONS = [5, 10, 25, 50, 100];

const PAGE_LIMIT = 12;

function parseOptionalNumber(raw: string | null): number | undefined {
  if (!raw || raw.trim() === '') return undefined;
  const n = Number(raw);
  return Number.isFinite(n) ? n : undefined;
}

function isServiceCategory(val: string | null): val is ServiceCategory {
  return val !== null && (SERVICE_CATEGORIES as readonly string[]).includes(val);
}

function isSortOption(val: string | null): val is ServiceSortOption {
  return SORT_OPTIONS.some((opt) => opt.value === val);
}

const stripSelect =
  'hl-select h-8 rounded-lg border border-[#E6E2DA] bg-white pl-2.5 text-[12.5px] font-medium text-[#171614] outline-none transition hover:border-[#D6D0C4] focus:border-[#0F241D] focus:shadow-[0_0_0_3px_rgb(15_36_29_/_0.12)] disabled:opacity-50';

function categoryPillClass(active: boolean): string {
  return `inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-semibold transition ${
    active
      ? 'bg-[#0F241D] text-[#F7F5F0] shadow-sm'
      : 'bg-white text-[#57534E] ring-1 ring-[#E6E2DA] ring-inset hover:bg-[#EFECE5] hover:text-[#171614]'
  }`;
}

export function DiscoveryPage() {
  const [searchParams, setSearchParams] = useSearchParams();

  const category = isServiceCategory(searchParams.get('category'))
    ? (searchParams.get('category') as ServiceCategory)
    : undefined;
  const qParam = searchParams.get('q') ?? '';
  const minPriceMinor = parseOptionalNumber(searchParams.get('minPrice'));
  const maxPriceMinor = parseOptionalNumber(searchParams.get('maxPrice'));
  const minRating = parseOptionalNumber(searchParams.get('minRating'));
  const lat = parseOptionalNumber(searchParams.get('lat'));
  const lng = parseOptionalNumber(searchParams.get('lng'));
  const radiusKm = parseOptionalNumber(searchParams.get('radiusKm')) ?? 25;
  const sort: ServiceSortOption = isSortOption(searchParams.get('sort'))
    ? (searchParams.get('sort') as ServiceSortOption)
    : 'recommended';
  const page = Math.max(1, Math.floor(parseOptionalNumber(searchParams.get('page')) ?? 1));

  const [searchInput, setSearchInput] = useState(qParam);
  const [minPriceDollars, setMinPriceDollars] = useState(
    minPriceMinor !== undefined ? String(Math.round(minPriceMinor / 100)) : '',
  );
  const [maxPriceDollars, setMaxPriceDollars] = useState(
    maxPriceMinor !== undefined ? String(Math.round(maxPriceMinor / 100)) : '',
  );
  const [geoError, setGeoError] = useState<string | null>(null);

  const hasLocation = lat !== undefined && lng !== undefined;

  const selectedPresetId = useMemo(() => {
    if (lat === undefined || lng === undefined) return 'anywhere';
    const match = LOCATION_PRESETS.find(
      (p) =>
        p.lat !== null &&
        p.lng !== null &&
        Math.abs(p.lat - lat) < 0.001 &&
        Math.abs(p.lng - lng) < 0.001,
    );
    return match ? match.id : 'custom';
  }, [lat, lng]);

  const selectedPresetLabel =
    selectedPresetId === 'custom'
      ? 'your coordinates'
      : (LOCATION_PRESETS.find((p) => p.id === selectedPresetId)?.label ?? 'Anywhere');

  const queryParams: ServiceSearchParams = useMemo(
    () => ({
      category,
      q: qParam || undefined,
      minPrice: minPriceMinor,
      maxPrice: maxPriceMinor,
      minRating,
      lat,
      lng,
      radiusKm: lat !== undefined && lng !== undefined ? radiusKm : undefined,
      sort,
      page,
      limit: PAGE_LIMIT,
    }),
    [category, qParam, minPriceMinor, maxPriceMinor, minRating, lat, lng, radiusKm, sort, page],
  );

  const servicesQuery = useServicesSearch(queryParams);
  const items = servicesQuery.data?.data ?? [];
  const meta = servicesQuery.data?.meta ?? { page, limit: PAGE_LIMIT, total: 0 };
  const totalPages = Math.max(1, Math.ceil(meta.total / meta.limit));

  const updateParams = (updates: Record<string, string | undefined>, resetPage = true) => {
    const next = new URLSearchParams(searchParams);
    for (const [key, val] of Object.entries(updates)) {
      if (val === undefined || val === '') {
        next.delete(key);
      } else {
        next.set(key, val);
      }
    }
    if (resetPage) {
      next.delete('page');
    }
    setSearchParams(next);
  };

  const dollarsToMinor = (raw: string): string | undefined => {
    if (!raw.trim()) return undefined;
    const val = Math.max(0, Math.round(Number(raw) * 100));
    return Number.isFinite(val) ? String(val) : undefined;
  };

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    updateParams({
      q: searchInput.trim() || undefined,
      minPrice: dollarsToMinor(minPriceDollars),
      maxPrice: dollarsToMinor(maxPriceDollars),
    });
  };

  const handlePresetChange = (presetId: string) => {
    setGeoError(null);
    if (presetId === 'anywhere') {
      updateParams({ lat: undefined, lng: undefined, radiusKm: undefined });
      return;
    }
    if (presetId === 'custom') {
      updateParams({
        lat: String(lat ?? 37.7749),
        lng: String(lng ?? -122.4194),
        radiusKm: String(radiusKm),
      });
      return;
    }
    const preset = LOCATION_PRESETS.find((p) => p.id === presetId);
    if (preset && preset.lat !== null && preset.lng !== null) {
      updateParams({
        lat: String(preset.lat),
        lng: String(preset.lng),
        radiusKm: String(radiusKm),
      });
    }
  };

  const handleUseMyLocation = () => {
    setGeoError(null);
    if (!navigator.geolocation) {
      setGeoError('Browser geolocation is not available.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        updateParams({
          lat: pos.coords.latitude.toFixed(4),
          lng: pos.coords.longitude.toFixed(4),
          radiusKm: String(radiusKm),
        });
      },
      () => {
        setGeoError('Could not access your location. Pick a city preset or enter coordinates.');
      },
    );
  };

  const handleClearFilters = () => {
    setSearchInput('');
    setMinPriceDollars('');
    setMaxPriceDollars('');
    setGeoError(null);
    setSearchParams(new URLSearchParams());
  };

  const hasActiveFilters = Boolean(
    category ||
      qParam ||
      minPriceMinor !== undefined ||
      maxPriceMinor !== undefined ||
      minRating !== undefined ||
      hasLocation,
  );

  return (
    <div>
      {/* ── Compact editorial split header ─────────────────────────────── */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 items-center gap-8 py-5 lg:grid-cols-[minmax(0,1fr)_300px] lg:py-6">
          <div className="min-w-0">
            <p className="hl-eyebrow flex items-center gap-2 text-[#AE4B27]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#C85A32]" aria-hidden="true" />
              Escrow-Protected Local Trades
            </p>
            <h1 className="mt-1.5 text-[26px] leading-[1.15] font-extrabold tracking-[-0.03em] text-[#171614] sm:text-[32px]">
              Book vetted local{' '}
              <span className="relative inline-block font-serif text-[1.18em] font-normal tracking-[-0.01em] text-[#0F241D] italic">
                pros
                <svg
                  className="absolute -bottom-1 left-0 h-2 w-full text-[#C85A32]"
                  viewBox="0 0 100 8"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                >
                  <path
                    d="M2 5.5C22 2.5 48 2 98 4.5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                  />
                </svg>
              </span>{' '}
              with upfront escrow
            </h1>

            {/* Unified pill search bar */}
            <form
              onSubmit={handleSearchSubmit}
              role="search"
              className="mt-4 flex flex-col gap-2 rounded-2xl border border-[#E6E2DA] bg-white p-1.5 shadow-card transition focus-within:border-[#0F241D]/40 focus-within:shadow-lift sm:h-[52px] sm:flex-row sm:items-center sm:gap-0 sm:rounded-full"
            >
              <label className="flex h-10 min-w-0 flex-1 items-center gap-2.5 pr-3 pl-3.5">
                <IconSearch className="h-4 w-4 shrink-0 text-[#78716C]" />
                <span className="sr-only">Search services</span>
                <input
                  type="search"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search service — deep clean, leak repair, calculus…"
                  aria-label="Search services"
                  className="w-full min-w-0 bg-transparent text-sm text-[#171614] placeholder:text-[#A8A29E] focus:outline-none"
                />
              </label>

              <span className="hidden h-6 w-px bg-[#E6E2DA] sm:block" aria-hidden="true" />

              <div className="flex h-10 items-center gap-1 pr-1 pl-3 sm:w-[230px]">
                <IconPin className="h-4 w-4 shrink-0 text-[#78716C]" />
                <label htmlFor="filter-location" className="sr-only">
                  Location
                </label>
                <select
                  id="filter-location"
                  value={selectedPresetId}
                  onChange={(e) => handlePresetChange(e.target.value)}
                  className="hl-select h-full min-w-0 flex-1 bg-transparent pl-1.5 text-sm font-medium text-[#171614] focus:outline-none"
                >
                  {LOCATION_PRESETS.map((preset) => (
                    <option key={preset.id} value={preset.id}>
                      {preset.label}
                    </option>
                  ))}
                  <option value="custom">Custom / GPS coordinates</option>
                </select>
                <button
                  type="button"
                  onClick={handleUseMyLocation}
                  title="Use my current location"
                  aria-label="Use my current location"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#57534E] transition hover:bg-[#EFECE5] hover:text-[#0F241D]"
                >
                  <IconCrosshair className="h-4 w-4" />
                </button>
              </div>

              <button type="submit" className="hl-btn-primary h-10 rounded-full px-5 sm:ml-1">
                <IconSearch className="h-4 w-4" />
                Search
              </button>
            </form>
          </div>

          <div className="hidden lg:block">
            <HeroCraftSceneSvg className="h-auto w-full drop-shadow-[0_10px_24px_rgba(15,36,29,0.08)]" />
          </div>
        </div>
      </section>

      {/* ── Sticky single-row filter strip ─────────────────────────────── */}
      <div className="sticky top-14 z-30 border-y border-[#E6E2DA] bg-white/95 py-2.5 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-col gap-2 px-4 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:gap-4 lg:px-8">
          <div
            className="hl-no-scrollbar -mx-1 flex min-w-0 items-center gap-1.5 overflow-x-auto px-1"
            role="group"
            aria-label="Service categories"
          >
            <button
              type="button"
              onClick={() => updateParams({ category: undefined })}
              aria-pressed={category === undefined}
              className={categoryPillClass(category === undefined)}
            >
              <svg
                className="h-3.5 w-3.5"
                viewBox="0 0 20 20"
                fill="none"
                stroke="currentColor"
                strokeWidth={1.6}
                aria-hidden="true"
              >
                <rect x="3" y="3" width="5.5" height="5.5" rx="1.5" />
                <rect x="11.5" y="3" width="5.5" height="5.5" rx="1.5" />
                <rect x="3" y="11.5" width="5.5" height="5.5" rx="1.5" />
                <rect x="11.5" y="11.5" width="5.5" height="5.5" rx="2.75" />
              </svg>
              All
            </button>
            {SERVICE_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => updateParams({ category: category === cat ? undefined : cat })}
                aria-pressed={category === cat}
                className={categoryPillClass(category === cat)}
              >
                <CategoryIcon
                  category={cat}
                  className={`h-4 w-4 ${category === cat ? 'text-[#E58A63]' : 'text-[#0F241D]'}`}
                />
                {CATEGORY_LABELS[cat]}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <form
              onSubmit={handleSearchSubmit}
              className="flex h-8 items-center rounded-lg border border-[#E6E2DA] bg-white text-[12.5px] transition focus-within:border-[#0F241D]"
            >
              <label htmlFor="filter-min-price" className="sr-only">
                Min price ($)
              </label>
              <span className="pl-2.5 text-[#A8A29E]" aria-hidden="true">
                $
              </span>
              <input
                id="filter-min-price"
                type="number"
                inputMode="numeric"
                min={0}
                step={1}
                value={minPriceDollars}
                onChange={(e) => setMinPriceDollars(e.target.value)}
                onBlur={() => updateParams({ minPrice: dollarsToMinor(minPriceDollars) })}
                placeholder="Min"
                className="hl-num w-12 bg-transparent px-1 text-[#171614] placeholder:font-sans placeholder:text-[#A8A29E] focus:outline-none"
              />
              <span className="text-[#D6D0C4]" aria-hidden="true">
                –
              </span>
              <label htmlFor="filter-max-price" className="sr-only">
                Max price ($)
              </label>
              <span className="pl-1.5 text-[#A8A29E]" aria-hidden="true">
                $
              </span>
              <input
                id="filter-max-price"
                type="number"
                inputMode="numeric"
                min={0}
                step={1}
                value={maxPriceDollars}
                onChange={(e) => setMaxPriceDollars(e.target.value)}
                onBlur={() => updateParams({ maxPrice: dollarsToMinor(maxPriceDollars) })}
                placeholder="Max"
                className="hl-num w-12 bg-transparent px-1 pr-2 text-[#171614] placeholder:font-sans placeholder:text-[#A8A29E] focus:outline-none"
              />
              <button type="submit" className="sr-only">
                Apply price
              </button>
            </form>

            <label htmlFor="filter-min-rating" className="sr-only">
              Minimum rating
            </label>
            <select
              id="filter-min-rating"
              value={minRating !== undefined ? String(minRating) : ''}
              onChange={(e) => updateParams({ minRating: e.target.value || undefined })}
              className={stripSelect}
            >
              <option value="">Any rating</option>
              <option value="3">★ 3.0+</option>
              <option value="4">★ 4.0+</option>
              <option value="4.5">★ 4.5+</option>
            </select>

            {hasLocation ? (
              <>
                <label htmlFor="filter-radius" className="sr-only">
                  Radius (km)
                </label>
                <select
                  id="filter-radius"
                  value={String(radiusKm)}
                  onChange={(e) => updateParams({ radiusKm: e.target.value })}
                  className={stripSelect}
                >
                  {RADIUS_OPTIONS.map((r) => (
                    <option key={r} value={String(r)}>
                      Within {r} km
                    </option>
                  ))}
                </select>
              </>
            ) : null}

            <label htmlFor="filter-sort" className="sr-only">
              Sort by
            </label>
            <select
              id="filter-sort"
              value={sort}
              onChange={(e) => updateParams({ sort: e.target.value })}
              className={stripSelect}
            >
              {SORT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            {hasActiveFilters ? (
              <button
                type="button"
                onClick={handleClearFilters}
                className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-[12.5px] font-semibold text-[#AE4B27] transition hover:bg-[#FDF1EC]"
              >
                <svg
                  className="h-3 w-3"
                  viewBox="0 0 12 12"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={1.6}
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <path d="M3 3l6 6M9 3 3 9" />
                </svg>
                Clear
              </button>
            ) : null}
          </div>
        </div>
      </div>

      {/* ── Results ────────────────────────────────────────────────────── */}
      <section className="mx-auto max-w-7xl px-4 pt-4 pb-12 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <p className="text-[13px] text-[#57534E]">
            {servicesQuery.isLoading ? (
              'Searching services…'
            ) : (
              <>
                <span className="hl-num font-semibold text-[#171614]">{meta.total}</span>{' '}
                {meta.total === 1 ? 'service' : 'services'}
                {category ? (
                  <>
                    {' '}
                    in <span className="font-semibold text-[#171614]">{CATEGORY_LABELS[category]}</span>
                  </>
                ) : null}
                {qParam ? (
                  <>
                    {' '}
                    matching <span className="font-semibold text-[#171614]">“{qParam}”</span>
                  </>
                ) : null}
                {hasLocation ? (
                  <>
                    {' '}
                    within <span className="hl-num font-semibold text-[#171614]">{radiusKm} km</span>{' '}
                    of {selectedPresetLabel}
                  </>
                ) : null}
              </>
            )}
          </p>
          {sort === 'recommended' ? (
            <p className="flex items-center gap-1.5 text-[11.5px] text-[#78716C]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#C85A32]" aria-hidden="true" />
              Recommended order · Pro providers boosted
            </p>
          ) : null}
        </div>

        {selectedPresetId === 'custom' && hasLocation ? (
          <div className="mt-2 flex flex-wrap items-center gap-2 text-[12px] text-[#57534E]">
            <span className="font-semibold text-[#171614]">Coordinates</span>
            <label className="flex items-center gap-1.5">
              <span className="text-[#78716C]">Lat</span>
              <input
                type="number"
                step="0.0001"
                min={-90}
                max={90}
                value={lat}
                onChange={(e) => updateParams({ lat: e.target.value })}
                className="hl-num h-7 w-24 rounded-md border border-[#E6E2DA] bg-white px-2 text-[12px] text-[#171614] focus:border-[#0F241D] focus:outline-none"
              />
            </label>
            <label className="flex items-center gap-1.5">
              <span className="text-[#78716C]">Lng</span>
              <input
                type="number"
                step="0.0001"
                min={-180}
                max={180}
                value={lng}
                onChange={(e) => updateParams({ lng: e.target.value })}
                className="hl-num h-7 w-24 rounded-md border border-[#E6E2DA] bg-white px-2 text-[12px] text-[#171614] focus:border-[#0F241D] focus:outline-none"
              />
            </label>
          </div>
        ) : null}

        {geoError ? <p className="mt-2 text-[12px] font-medium text-[#B4372B]">{geoError}</p> : null}
        {sort === 'distance' && !hasLocation ? (
          <p className="mt-2 text-[12px] font-medium text-[#8A5A12]">
            Select a location or use GPS to calculate distances for nearest-first sorting.
          </p>
        ) : null}

        <div className="mt-4">
          {servicesQuery.isLoading ? (
            <LoadingSkeleton variant="card" rows={6} />
          ) : servicesQuery.isError ? (
            <ErrorState
              title="Could not load services"
              message={servicesQuery.error.message}
              onRetry={() => void servicesQuery.refetch()}
            />
          ) : items.length === 0 ? (
            <EmptyState
              title="No matching services found"
              description="Try broadening your keywords, adjusting the price range, or removing the location filter."
              actionLabel={hasActiveFilters ? 'Clear filters' : undefined}
              onAction={hasActiveFilters ? handleClearFilters : undefined}
            />
          ) : (
            <>
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {items.map((item) => (
                  <ServiceCard key={item.id} item={item} />
                ))}
              </div>

              {totalPages > 1 ? (
                <nav
                  aria-label="Search results pagination"
                  className="mt-8 flex items-center justify-between gap-3"
                >
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => updateParams({ page: String(page - 1) }, false)}
                    className="hl-btn-secondary px-3.5 py-1.5"
                  >
                    ← Previous
                  </button>
                  <span className="text-[13px] text-[#57534E]">
                    Page <span className="hl-num font-semibold text-[#171614]">{page}</span> of{' '}
                    <span className="hl-num font-semibold text-[#171614]">{totalPages}</span>
                  </span>
                  <button
                    type="button"
                    disabled={page >= totalPages}
                    onClick={() => updateParams({ page: String(page + 1) }, false)}
                    className="hl-btn-secondary px-3.5 py-1.5"
                  >
                    Next →
                  </button>
                </nav>
              ) : null}
            </>
          )}
        </div>
      </section>
    </div>
  );
}
