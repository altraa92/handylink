import type { ServiceCategory } from '@handylink/shared';

export const CATEGORY_LABELS: Record<ServiceCategory, string> = {
  cleaning: 'Cleaning',
  plumbing: 'Plumbing',
  electrical: 'Electrical',
  tutoring: 'Tutoring',
};

const CATEGORY_DEFAULT_PHOTOS: Record<ServiceCategory, string> = {
  cleaning: '/images/services/cleaning-deep.webp',
  plumbing: '/images/services/plumbing-pipe.webp',
  electrical: '/images/services/electrical-smart.webp',
  tutoring: '/images/services/tutoring-math.webp',
};

const TITLE_PHOTO_MATCHERS: Array<{ pattern: RegExp; src: string }> = [
  { pattern: /move[- ]?out|eco/i, src: '/images/services/cleaning-moveout.webp' },
  { pattern: /drain|sink|trap/i, src: '/images/services/plumbing-drain.webp' },
  { pattern: /diy|coaching|electrical basics/i, src: '/images/services/tutoring-diy.webp' },
  { pattern: /sat|calculus|math/i, src: '/images/services/tutoring-math.webp' },
];

/** Returns the uploaded photo URL if present, or a curated real photograph matching the service. */
export function resolveServicePhoto(
  photos: string[],
  category: ServiceCategory,
  title?: string,
): string {
  if (photos.length > 0 && photos[0].trim().length > 0) {
    return photos[0];
  }
  if (title) {
    const matched = TITLE_PHOTO_MATCHERS.find((m) => m.pattern.test(title));
    if (matched) return matched.src;
  }
  return CATEGORY_DEFAULT_PHOTOS[category];
}

export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const first = parts[0][0] ?? '';
  const last = parts.length > 1 ? (parts[parts.length - 1][0] ?? '') : '';
  return `${first}${last}`.toUpperCase();
}

const MONOGRAM_TONES = [
  'bg-neutral-900 text-white',
  'bg-teal-700 text-white',
  'bg-neutral-700 text-white',
  'bg-emerald-700 text-white',
];

export function monogramTone(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return MONOGRAM_TONES[Math.abs(hash) % MONOGRAM_TONES.length];
}

export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h} hr` : `${h}h ${m}m`;
}

export function Monogram({
  name,
  size = 'sm',
}: {
  name: string;
  size?: 'sm' | 'md' | 'lg';
}) {
  const dim =
    size === 'lg'
      ? 'h-12 w-12 text-sm'
      : size === 'md'
        ? 'h-9 w-9 text-xs'
        : 'h-7 w-7 text-[11px]';
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-semibold ${dim} ${monogramTone(name)}`}
      aria-hidden="true"
    >
      {initialsOf(name)}
    </span>
  );
}
