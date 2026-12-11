import {
  formatMinorUsd,
  SERVICE_CATEGORIES,
  type ServiceCategory,
} from '@handylink/shared';
import { useMemo, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useServicesSearch } from './api';
import type { ServiceSearchParams, ServiceSortOption } from '../../api/types';
import { EmptyState, ErrorState, LoadingSkeleton } from '../../components/States';

interface LocationPreset {
  id: string;
  label: string;
  lat: number | null;
  lng: number | null;
}

const LOCATION_PRESETS: LocationPreset[] = [
  { id: 'anywhere', label: 'Anywhere (All locations)', lat: null, lng: null },
  { id: 'sf', label: 'San Francisco, CA', lat: 37.7749, lng: -122.4194 },
  { id: 'nyc', label: 'New York, NY', lat: 40.7128, lng: -74.006 },
  { id: 'austin', label: 'Austin, TX', lat: 30.2672, lng: -97.7431 },
  { id: 'chicago', label: 'Chicago, IL', lat: 41.8781, lng: -87.6298 },
  { id: 'seattle', label: 'Seattle, WA', lat: 47.6062, lng: -122.3321 },
];

const CATEGORY_LABELS: Record<ServiceCategory, string> = {
  cleaning: 'Cleaning',
  plumbing: 'Plumbing',
  electrical: 'Electrical',
  tutoring: 'Tutoring',
};

const SORT_OPTIONS: Array<{ value: ServiceSortOption; label: string }> = [
  { value: 'recommended', label: 'Recommended (Pro boosted)' },
  { value: 'distance', label: 'Distance (Nearest first)' },
  { value: 'price_asc', label: 'Price: Low to High' },
  { value: 'price_desc', label: 'Price: High to Low' },
  { value: 'rating', label: 'Highest Rated' },
];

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
    if (resetPage) {
      next.delete('page');
    }
    setSearchParams(next);
  };

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    const minVal = minPriceDollars.trim()
      ? Math.max(0, Math.round(Number(minPriceDollars) * 100))
      : undefined;
    const maxVal = maxPriceDollars.trim()
      ? Math.max(0, Math.round(Number(maxPriceDollars) * 100))
      : undefined;

    updateParams({
      q: searchInput.trim() || undefined,
      minPrice: minVal !== undefined && Number.isFinite(minVal) ? String(minVal) : undefined,
      maxPrice: maxVal !== undefined && Number.isFinite(maxVal) ? String(maxVal) : undefined,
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
      (lat !== undefined && lng !== undefined),
  );

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Hero & Search Bar */}
      <section className="rounded-3xl bg-gradient-to-br from-indigo-700 via-indigo-600 to-slate-900 px-6 py-10 text-white shadow-md sm:px-10">
        <div className="max-w-3xl">
          <span className="inline-flex items-center rounded-full bg-white/15 px-3 py-1 text-xs font-semibold tracking-wide text-indigo-100 backdrop-blur-xs">
            Escrow-Protected Local Marketplace
          </span>
          <h1 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">
            Book verified local pros for home &amp; tutoring services
          </h1>
          <p className="mt-2 text-sm text-indigo-100 sm:text-base">
            Compare transparent upfront prices, verified customer reviews, and real-time
            availability with 100% escrow protection.
          </p>
        </div>

        <form onSubmit={handleSearchSubmit} className="mt-6 flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search services (e.g. deep cleaning, pipe repair, calculus tutor)..."
              aria-label="Search services"
              className="w-full rounded-xl border border-white/20 bg-white px-4 py-3 text-sm text-slate-900 placeholder-slate-400 shadow-sm outline-none focus:ring-2 focus:ring-emerald-400"
            />
          </div>
          <button
            type="submit"
            className="inline-flex items-center justify-center rounded-xl bg-emerald-500 px-6 py-3 text-sm font-semibold text-slate-950 shadow-sm transition hover:bg-emerald-400"
          >
            Search
          </button>
        </form>

        {/* Category Chips */}
        <div className="mt-5 flex flex-wrap items-center gap-2" role="group" aria-label="Service categories">
          <button
            type="button"
            onClick={() => updateParams({ category: undefined })}
            className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
              category === undefined
                ? 'bg-white text-indigo-700 shadow-xs'
                : 'bg-white/15 text-white hover:bg-white/25'
            }`}
          >
            All Categories
          </button>
          {SERVICE_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => updateParams({ category: category === cat ? undefined : cat })}
              className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                category === cat
                  ? 'bg-white text-indigo-700 shadow-xs'
                  : 'bg-white/15 text-white hover:bg-white/25'
              }`}
            >
              {CATEGORY_LABELS[cat]}
            </button>
          ))}
        </div>
      </section>

      {/* Filters Toolbar */}
      <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-5">
          {/* Price Range */}
          <form onSubmit={handleSearchSubmit} className="flex items-end gap-2 lg:col-span-1">
            <div className="flex-1">
              <label htmlFor="filter-min-price" className="block text-xs font-medium text-slate-600">
                Min Price ($)
              </label>
              <input
                id="filter-min-price"
                type="number"
                min={0}
                step={1}
                value={minPriceDollars}
                onChange={(e) => setMinPriceDollars(e.target.value)}
                onBlur={() => {
                  const val = minPriceDollars.trim()
                    ? Math.max(0, Math.round(Number(minPriceDollars) * 100))
                    : undefined;
                  updateParams({
                    minPrice: val !== undefined && Number.isFinite(val) ? String(val) : undefined,
                  });
                }}
                placeholder="0"
                className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm text-slate-900"
              />
            </div>
            <div className="flex-1">
              <label htmlFor="filter-max-price" className="block text-xs font-medium text-slate-600">
                Max Price ($)
              </label>
              <input
                id="filter-max-price"
                type="number"
                min={0}
                step={1}
                value={maxPriceDollars}
                onChange={(e) => setMaxPriceDollars(e.target.value)}
                onBlur={() => {
                  const val = maxPriceDollars.trim()
                    ? Math.max(0, Math.round(Number(maxPriceDollars) * 100))
                    : undefined;
                  updateParams({
                    maxPrice: val !== undefined && Number.isFinite(val) ? String(val) : undefined,
                  });
                }}
                placeholder="Any"
                className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm text-slate-900"
              />
            </div>
          </form>

          {/* Min Rating */}
          <div>
            <label htmlFor="filter-min-rating" className="block text-xs font-medium text-slate-600">
              Minimum Rating
            </label>
            <select
              id="filter-min-rating"
              value={minRating !== undefined ? String(minRating) : ''}
              onChange={(e) => updateParams({ minRating: e.target.value || undefined })}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900"
            >
              <option value="">Any rating</option>
              <option value="3">3.0+ stars</option>
              <option value="4">4.0+ stars</option>
              <option value="4.5">4.5+ stars</option>
            </select>
          </div>

          {/* Location Preset */}
          <div>
            <div className="flex items-center justify-between">
              <label htmlFor="filter-location" className="block text-xs font-medium text-slate-600">
                Location
              </label>
              <button
                type="button"
                onClick={handleUseMyLocation}
                className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-700"
              >
                Use GPS
              </button>
            </div>
            <select
              id="filter-location"
              value={selectedPresetId}
              onChange={(e) => handlePresetChange(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900"
            >
              {LOCATION_PRESETS.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.label}
                </option>
              ))}
              <option value="custom">Custom Coordinates</option>
            </select>
          </div>

          {/* Radius */}
          <div>
            <label htmlFor="filter-radius" className="block text-xs font-medium text-slate-600">
              Radius (km)
            </label>
            <select
              id="filter-radius"
              disabled={lat === undefined || lng === undefined}
              value={String(radiusKm)}
              onChange={(e) => updateParams({ radiusKm: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 disabled:bg-slate-100 disabled:text-slate-400"
            >
              <option value="5">Within 5 km</option>
              <option value="10">Within 10 km</option>
              <option value="25">Within 25 km</option>
              <option value="50">Within 50 km</option>
              <option value="100">Within 100 km</option>
            </select>
          </div>

          {/* Sort */}
          <div>
            <label htmlFor="filter-sort" className="block text-xs font-medium text-slate-600">
              Sort By
            </label>
            <select
              id="filter-sort"
              value={sort}
              onChange={(e) => updateParams({ sort: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900"
            >
              {SORT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Custom Coordinates Row when Location is active */}
        {lat !== undefined && lng !== undefined ? (
          <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-3 text-xs text-slate-600">
            <span className="font-medium text-slate-700">Coordinates:</span>
            <label className="flex items-center gap-1.5">
              <span>Lat</span>
              <input
                type="number"
                step="0.0001"
                min={-90}
                max={90}
                value={lat}
                onChange={(e) => updateParams({ lat: e.target.value })}
                className="w-24 rounded-md border border-slate-300 px-2 py-1 text-xs text-slate-900"
              />
            </label>
            <label className="flex items-center gap-1.5">
              <span>Lng</span>
              <input
                type="number"
                step="0.0001"
                min={-180}
                max={180}
                value={lng}
                onChange={(e) => updateParams({ lng: e.target.value })}
                className="w-24 rounded-md border border-slate-300 px-2 py-1 text-xs text-slate-900"
              />
            </label>
            <span>within {radiusKm} km</span>
          </div>
        ) : null}

        {geoError ? <p className="mt-2 text-xs text-rose-600">{geoError}</p> : null}

        {sort === 'distance' && (lat === undefined || lng === undefined) ? (
          <p className="mt-2 text-xs text-amber-700">
            Select a location preset or enable GPS to calculate distances for nearest-first sorting.
          </p>
        ) : null}
      </section>

      {/* Results Header */}
      <div className="mt-6 flex items-center justify-between">
        <p className="text-sm text-slate-600">
          {servicesQuery.isLoading
            ? 'Searching services...'
            : `${meta.total} ${meta.total === 1 ? 'service' : 'services'} found`}
        </p>
        {hasActiveFilters ? (
          <button
            type="button"
            onClick={handleClearFilters}
            className="text-xs font-semibold text-indigo-600 hover:text-indigo-700"
          >
            Clear all filters
          </button>
        ) : null}
      </div>

      {/* Results Grid / States */}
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
            description="Try broadening your search keywords, adjusting the price range, or removing location filters."
            actionLabel={hasActiveFilters ? 'Clear filters' : undefined}
            onAction={hasActiveFilters ? handleClearFilters : undefined}
          />
        ) : (
          <>
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {items.map((item) => (
                <Link
                  key={item.id}
                  to={`/services/${item.id}`}
                  className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs transition hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-md"
                >
                  <div className="relative h-44 w-full overflow-hidden bg-slate-100">
                    {item.photos.length > 0 ? (
                      <img
                        src={item.photos[0]}
                        alt={item.title}
                        className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                      />
                    ) : (
                      <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-slate-100 to-indigo-50 text-indigo-400">
                        <span className="text-xs font-semibold tracking-wider uppercase">
                          {CATEGORY_LABELS[item.category]}
                        </span>
                      </div>
                    )}

                    <div className="absolute top-3 left-3 flex items-center gap-1.5">
                      <span className="rounded-full bg-white/95 px-2.5 py-0.5 text-xs font-semibold text-slate-800 shadow-xs">
                        {CATEGORY_LABELS[item.category]}
                      </span>
                      {item.planTier === 'pro' ? (
                        <span className="rounded-full bg-indigo-600 px-2.5 py-0.5 text-xs font-bold text-white shadow-xs">
                          PRO
                        </span>
                      ) : null}
                    </div>

                    {item.distanceKm !== null ? (
                      <span className="absolute right-3 bottom-3 rounded-full bg-slate-900/80 px-2.5 py-0.5 text-xs font-medium text-white backdrop-blur-xs">
                        {item.distanceKm.toFixed(1)} km
                      </span>
                    ) : null}
                  </div>

                  <div className="flex flex-1 flex-col p-5">
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="line-clamp-1 text-base font-semibold text-slate-900 group-hover:text-indigo-600">
                        {item.title}
                      </h2>
                      <span className="shrink-0 text-base font-bold text-slate-900">
                        {formatMinorUsd(item.priceMinor)}
                      </span>
                    </div>

                    <p className="mt-1.5 line-clamp-2 flex-1 text-sm text-slate-600">
                      {item.description ?? 'Professional local service backed by HandyLink escrow.'}
                    </p>

                    <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-600">
                      <div className="min-w-0">
                        <p className="truncate font-medium text-slate-800">{item.providerName}</p>
                        <p className="truncate text-slate-500">
                          {item.cityLabel ?? 'Local service area'} · {item.durationMinutes} min
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-1 rounded-lg bg-amber-50 px-2 py-1 font-semibold text-amber-800">
                        <span>★</span>
                        <span>{item.reviewCount > 0 ? item.avgRating.toFixed(1) : 'New'}</span>
                        {item.reviewCount > 0 ? (
                          <span className="font-normal text-amber-700">({item.reviewCount})</span>
                        ) : null}
                      </div>
                    </div>
                  </div>
                </Link>
              ))}
            </div>

            {/* Pagination */}
            {totalPages > 1 ? (
              <nav
                aria-label="Search results pagination"
                className="mt-8 flex items-center justify-between rounded-2xl border border-slate-200 bg-white px-4 py-3"
              >
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => updateParams({ page: String(page - 1) }, false)}
                  className="rounded-lg border border-slate-300 px-3.5 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Previous
                </button>
                <span className="text-sm text-slate-600">
                  Page <strong className="text-slate-900">{page}</strong> of{' '}
                  <strong className="text-slate-900">{totalPages}</strong>
                </span>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => updateParams({ page: String(page + 1) }, false)}
                  className="rounded-lg border border-slate-300 px-3.5 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Next
                </button>
              </nav>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}
