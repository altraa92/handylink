import { SERVICE_CATEGORIES, type ServiceCategory } from '@handylink/shared';
import { useMemo, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useServicesSearch } from './api';
import { CATEGORY_LABELS } from './catalog';
import { ServiceCard } from './ServiceCard';
import type { ServiceSearchParams, ServiceSortOption } from '../../api/types';
import {
  CategoryIcon,
  EscrowShieldSvg,
  IconCheck,
  IconCrosshair,
  IconPin,
  IconSearch,
  IconSliders,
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
  { id: 'nyc', label: 'New York, NY', lat: 40.7128, lng: -74.006 },
  { id: 'sf', label: 'San Francisco, CA', lat: 37.7749, lng: -122.4194 },
  { id: 'austin', label: 'Austin, TX', lat: 30.2672, lng: -97.7431 },
  { id: 'chicago', label: 'Chicago, IL', lat: 41.8781, lng: -87.6298 },
  { id: 'seattle', label: 'Seattle, WA', lat: 47.6062, lng: -122.3321 },
];

const SORT_OPTIONS: Array<{ value: ServiceSortOption; label: string }> = [
  { value: 'recommended', label: 'Recommended' },
  { value: 'distance', label: 'Nearest first' },
  { value: 'price_asc', label: 'Price: Low to high' },
  { value: 'price_desc', label: 'Price: High to low' },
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
  const [filtersOpen, setFiltersOpen] = useState(
    Boolean(minPriceMinor !== undefined || maxPriceMinor !== undefined || minRating !== undefined),
  );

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
    if (resetPage) next.delete('page');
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
        lat: String(lat ?? 40.7128),
        lng: String(lng ?? -74.006),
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
      setGeoError('Browser geolocation is unavailable.');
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
        setGeoError('Could not access location. Select a city instead.');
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

  const advancedFilterCount =
    (minPriceMinor !== undefined ? 1 : 0) +
    (maxPriceMinor !== undefined ? 1 : 0) +
    (minRating !== undefined ? 1 : 0) +
    (hasLocation ? 1 : 0);

  const hasActiveFilters = Boolean(category || qParam || advancedFilterCount > 0);

  return (
    <div className="bg-white">
      {/* Compact single-row search bar header — zero wasted viewport */}
      <section className="mx-auto max-w-[1440px] px-4 pt-5 pb-4 sm:px-6 lg:px-10">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-neutral-900 sm:text-[28px]">
              Book trusted local professionals
            </h1>
            <p className="mt-0.5 text-sm text-neutral-500">
              Upfront fixed pricing, verified identities, and 100% escrow protection.
            </p>
          </div>

          <form
            onSubmit={handleSearchSubmit}
            role="search"
            className="flex w-full flex-col gap-2 rounded-2xl border border-neutral-200 bg-white p-1.5 shadow-sm transition hover:shadow-md focus-within:border-neutral-400 sm:h-[52px] sm:flex-row sm:items-center sm:gap-0 sm:rounded-full lg:max-w-xl"
          >
            <label className="flex h-10 min-w-0 flex-1 items-center gap-2.5 pr-3 pl-4">
              <IconSearch className="h-4 w-4 shrink-0 text-neutral-400" />
              <span className="sr-only">Search services</span>
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Deep clean, pipe repair, calculus tutor..."
                aria-label="Search services"
                className="w-full min-w-0 bg-transparent text-sm text-neutral-900 placeholder:text-neutral-400 focus:outline-none"
              />
            </label>

            <span className="hidden h-6 w-px bg-neutral-200 sm:block" aria-hidden="true" />

            <div className="flex h-10 items-center gap-1 pr-1 pl-3 sm:w-[205px]">
              <IconPin className="h-4 w-4 shrink-0 text-neutral-400" />
              <label htmlFor="filter-location" className="sr-only">
                Location
              </label>
              <select
                id="filter-location"
                value={selectedPresetId}
                onChange={(e) => handlePresetChange(e.target.value)}
                className="hl-select h-full min-w-0 flex-1 bg-transparent pl-1 text-sm font-medium text-neutral-800 focus:outline-none"
              >
                {LOCATION_PRESETS.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {preset.label}
                  </option>
                ))}
                <option value="custom">Custom / GPS</option>
              </select>
              <button
                type="button"
                onClick={handleUseMyLocation}
                title="Use my current location"
                aria-label="Use my current location"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-neutral-500 transition hover:bg-neutral-100 hover:text-neutral-900"
              >
                <IconCrosshair className="h-4 w-4" />
              </button>
            </div>

            <button
              type="submit"
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full bg-neutral-900 px-5 text-sm font-semibold text-white transition hover:bg-neutral-800 sm:ml-1"
            >
              <IconSearch className="h-3.5 w-3.5" />
              Search
            </button>
          </form>
        </div>
      </section>

      {/* Airbnb-style category icon strip + compact Filters toggle */}
      <div className="sticky top-16 z-30 border-y border-neutral-200 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-10">
          <div
            className="hl-no-scrollbar -mb-px flex items-center gap-6 overflow-x-auto"
            role="group"
            aria-label="Service categories"
          >
            <button
              type="button"
              onClick={() => updateParams({ category: undefined })}
              aria-pressed={category === undefined}
              className={`inline-flex shrink-0 items-center gap-2 border-b-2 py-3.5 text-sm font-medium transition ${
                category === undefined
                  ? 'border-neutral-900 text-neutral-900'
                  : 'border-transparent text-neutral-500 hover:border-neutral-300 hover:text-neutral-900'
              }`}
            >
              <svg
                className="h-4 w-4"
                viewBox="0 0 20 20"
                fill="none"
                stroke="currentColor"
                strokeWidth={1.6}
                aria-hidden="true"
              >
                <rect x="3" y="3" width="5.5" height="5.5" rx="1.5" />
                <rect x="11.5" y="3" width="5.5" height="5.5" rx="1.5" />
                <rect x="3" y="11.5" width="5.5" height="5.5" rx="1.5" />
                <rect x="11.5" y="11.5" width="5.5" height="5.5" rx="1.5" />
              </svg>
              All services
            </button>

            {SERVICE_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => updateParams({ category: category === cat ? undefined : cat })}
                aria-pressed={category === cat}
                className={`inline-flex shrink-0 items-center gap-2 border-b-2 py-3.5 text-sm font-medium transition ${
                  category === cat
                    ? 'border-neutral-900 text-neutral-900'
                    : 'border-transparent text-neutral-500 hover:border-neutral-300 hover:text-neutral-900'
                }`}
              >
                <CategoryIcon category={cat} className="h-4 w-4" />
                {CATEGORY_LABELS[cat]}
              </button>
            ))}
          </div>

          <div className="flex shrink-0 items-center gap-2 py-2">
            <label htmlFor="filter-sort" className="sr-only">
              Sort by
            </label>
            <select
              id="filter-sort"
              value={sort}
              onChange={(e) => updateParams({ sort: e.target.value })}
              className="hl-select hidden h-9 rounded-full border border-neutral-200 bg-white pl-3.5 text-xs font-medium text-neutral-700 transition hover:border-neutral-300 focus:border-neutral-900 focus:outline-none sm:inline-block"
            >
              {SORT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setFiltersOpen((prev) => !prev)}
              aria-expanded={filtersOpen}
              className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition ${
                filtersOpen || advancedFilterCount > 0
                  ? 'border-neutral-900 bg-neutral-900 text-white'
                  : 'border-neutral-200 bg-white text-neutral-800 hover:border-neutral-300 hover:bg-neutral-50'
              }`}
            >
              <IconSliders className="h-3.5 w-3.5" />
              Filters
              {advancedFilterCount > 0 ? (
                <span className="ml-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-white px-1 text-[10px] font-bold text-neutral-900">
                  {advancedFilterCount}
                </span>
              ) : null}
            </button>
          </div>
        </div>

        {/* Collapsible clean inline filters bar */}
        {filtersOpen ? (
          <div className="border-t border-neutral-100 bg-neutral-50/90 py-3">
            <div className="mx-auto flex max-w-[1440px] flex-wrap items-center gap-3 px-4 sm:px-6 lg:px-10">
              <form
                onSubmit={handleSearchSubmit}
                className="flex h-9 items-center rounded-lg border border-neutral-200 bg-white px-2.5 text-xs"
              >
                <span className="mr-1.5 font-medium text-neutral-500">Price</span>
                <label htmlFor="filter-min-price" className="sr-only">
                  Min price ($)
                </label>
                <span className="text-neutral-400">$</span>
                <input
                  id="filter-min-price"
                  type="number"
                  min={0}
                  step={1}
                  value={minPriceDollars}
                  onChange={(e) => setMinPriceDollars(e.target.value)}
                  onBlur={() => updateParams({ minPrice: dollarsToMinor(minPriceDollars) })}
                  placeholder="Min"
                  className="hl-num w-14 bg-transparent px-1 text-neutral-900 placeholder:font-sans placeholder:text-neutral-400 focus:outline-none"
                />
                <span className="text-neutral-300">–</span>
                <label htmlFor="filter-max-price" className="sr-only">
                  Max price ($)
                </label>
                <span className="pl-1.5 text-neutral-400">$</span>
                <input
                  id="filter-max-price"
                  type="number"
                  min={0}
                  step={1}
                  value={maxPriceDollars}
                  onChange={(e) => setMaxPriceDollars(e.target.value)}
                  onBlur={() => updateParams({ maxPrice: dollarsToMinor(maxPriceDollars) })}
                  placeholder="Max"
                  className="hl-num w-14 bg-transparent px-1 text-neutral-900 placeholder:font-sans placeholder:text-neutral-400 focus:outline-none"
                />
                <button type="submit" className="sr-only">
                  Apply
                </button>
              </form>

              <label htmlFor="filter-min-rating" className="sr-only">
                Minimum rating
              </label>
              <select
                id="filter-min-rating"
                value={minRating !== undefined ? String(minRating) : ''}
                onChange={(e) => updateParams({ minRating: e.target.value || undefined })}
                className="hl-select h-9 rounded-lg border border-neutral-200 bg-white pl-3 text-xs font-medium text-neutral-800 focus:border-neutral-900 focus:outline-none"
              >
                <option value="">Any rating</option>
                <option value="3">3.0+ stars</option>
                <option value="4">4.0+ stars</option>
                <option value="4.5">4.5+ stars</option>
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
                    className="hl-select h-9 rounded-lg border border-neutral-200 bg-white pl-3 text-xs font-medium text-neutral-800 focus:border-neutral-900 focus:outline-none"
                  >
                    {RADIUS_OPTIONS.map((r) => (
                      <option key={r} value={String(r)}>
                        Within {r} km
                      </option>
                    ))}
                  </select>
                </>
              ) : null}

              <select
                value={sort}
                onChange={(e) => updateParams({ sort: e.target.value })}
                aria-label="Sort results"
                className="hl-select h-9 rounded-lg border border-neutral-200 bg-white pl-3 text-xs font-medium text-neutral-800 sm:hidden"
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
                  className="ml-auto text-xs font-semibold text-neutral-600 underline underline-offset-2 hover:text-neutral-900"
                >
                  Clear all
                </button>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>

      {/* Main 4-Column Photographic Listings Grid — immediately above the fold */}
      <section className="mx-auto max-w-[1440px] px-4 pt-6 pb-12 sm:px-6 lg:px-10">
        {geoError ? (
          <p className="mb-4 text-xs font-medium text-red-600" role="alert">
            {geoError}
          </p>
        ) : null}

        <div className="mb-5 flex items-center justify-between gap-4">
          <p className="text-sm text-neutral-600">
            {servicesQuery.isPending ? (
              'Loading services...'
            ) : (
              <>
                <span className="font-semibold text-neutral-900">{meta.total}</span> verified{' '}
                {meta.total === 1 ? 'service' : 'services'}
                {category ? ` in ${CATEGORY_LABELS[category]}` : ''}
                {qParam ? ` matching "${qParam}"` : ''}
              </>
            )}
          </p>

          {hasActiveFilters ? (
            <button
              type="button"
              onClick={handleClearFilters}
              className="text-xs font-medium text-neutral-500 underline underline-offset-2 hover:text-neutral-900"
            >
              Reset filters
            </button>
          ) : null}
        </div>

        {servicesQuery.isPending ? (
          <LoadingSkeleton rows={8} variant="card" />
        ) : servicesQuery.isError ? (
          <ErrorState
            title="Unable to load services"
            message={servicesQuery.error.message}
            onRetry={() => {
              void servicesQuery.refetch();
            }}
          />
        ) : items.length === 0 ? (
          <EmptyState
            title="No matching services"
            description="Try broadening your price range, clearing the search term, or expanding your location."
            actionLabel={hasActiveFilters ? 'Reset all filters' : undefined}
            onAction={hasActiveFilters ? handleClearFilters : undefined}
          />
        ) : (
          <>
            <div className="grid grid-cols-1 gap-x-6 gap-y-9 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {items.map((item) => (
                <ServiceCard key={item.id} item={item} />
              ))}
            </div>

            {totalPages > 1 ? (
              <nav
                aria-label="Pagination"
                className="mt-10 flex items-center justify-center gap-3 border-t border-neutral-100 pt-6"
              >
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => updateParams({ page: String(page - 1) }, false)}
                  className="rounded-full border border-neutral-200 px-4 py-2 text-sm font-medium text-neutral-700 transition hover:bg-neutral-50 disabled:opacity-40"
                >
                  Previous
                </button>
                <span className="text-sm text-neutral-500">
                  Page <span className="font-semibold text-neutral-900">{page}</span> of{' '}
                  <span className="font-semibold text-neutral-900">{totalPages}</span>
                </span>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => updateParams({ page: String(page + 1) }, false)}
                  className="rounded-full border border-neutral-200 px-4 py-2 text-sm font-medium text-neutral-700 transition hover:bg-neutral-50 disabled:opacity-40"
                >
                  Next
                </button>
              </nav>
            ) : null}
          </>
        )}

        {/* Clean, understated 3-pillar trust strip below the listings */}
        <div className="mt-16 grid grid-cols-1 gap-8 border-t border-neutral-200 pt-10 md:grid-cols-3">
          <div className="flex items-start gap-3.5">
            <EscrowShieldSvg className="h-9 w-9 shrink-0" />
            <div>
              <h3 className="text-sm font-semibold text-neutral-900">100% Upfront Escrow</h3>
              <p className="mt-1 text-sm leading-relaxed text-neutral-500">
                Your payment is held securely and only released once you confirm job completion or
                after the 48-hour protection window.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-teal-50 text-teal-700">
              <IconCheck className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-neutral-900">Identity-Verified Pros</h3>
              <p className="mt-1 text-sm leading-relaxed text-neutral-500">
                Every provider completes KYC verification and manual admin approval before appearing
                in public search.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-neutral-100 text-neutral-900">
              <svg
                className="h-4 w-4"
                viewBox="0 0 20 20"
                fill="none"
                stroke="currentColor"
                strokeWidth={1.6}
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <rect x="3" y="4" width="14" height="13" rx="2" />
                <path d="M7 2.5v3M13 2.5v3M3 8.5h14" />
              </svg>
            </div>
            <div>
              <h3 className="text-sm font-semibold text-neutral-900">Zero Double-Bookings</h3>
              <p className="mt-1 text-sm leading-relaxed text-neutral-500">
                Real-time timezone-aware slots with a 10-minute checkout hold guaranteed at the
                database level.
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
