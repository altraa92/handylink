import { DateTime, IANAZone } from 'luxon';
import { AppError } from './errors.js';

export interface UtcInterval {
  startMs: number;
  endMs: number;
}

/** 0 = Sunday .. 6 = Saturday (matches weekly availability rows). */
export interface WeeklyRule {
  dayOfWeek: number;
  startMinute: number;
  endMinute: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Rejects invalid IANA identifiers before any Luxon zone arithmetic. */
export function assertValidTimezone(tz: string): void {
  if (!IANAZone.isValidZone(tz)) {
    throw new AppError(400, 'VALIDATION_ERROR', `Invalid IANA timezone: ${tz}`);
  }
}

function localMidnight(day: DateTime): DateTime {
  return DateTime.fromObject(
    { year: day.year, month: day.month, day: day.day },
    { zone: day.zone },
  );
}

function mergeIntervals(intervals: UtcInterval[]): UtcInterval[] {
  const sorted = [...intervals].sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);
  const merged: UtcInterval[] = [];
  for (const current of sorted) {
    const last = merged[merged.length - 1];
    if (last && current.startMs <= last.endMs) {
      last.endMs = Math.max(last.endMs, current.endMs);
    } else {
      merged.push({ ...current });
    }
  }
  return merged;
}

/**
 * Expands weekly wall-clock rules into concrete UTC intervals. Local days are
 * built in the provider's IANA zone so midnight crossings and DST shifts are
 * resolved by Luxon, then clipped to the requested UTC window and merged.
 */
export function expandWeeklyAvailabilityToUtcIntervals(
  rules: WeeklyRule[],
  providerTimezone: string,
  fromUtc: Date,
  toUtc: Date,
): UtcInterval[] {
  assertValidTimezone(providerTimezone);

  const fromMs = fromUtc.getTime();
  const toMs = toUtc.getTime();
  if (!Number.isFinite(fromMs) || !Number.isFinite(toMs) || toMs < fromMs) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid UTC query interval');
  }
  if (rules.length === 0 || toMs === fromMs) return [];

  const scanStart = localMidnight(
    DateTime.fromJSDate(new Date(fromMs - DAY_MS), { zone: providerTimezone }),
  );
  const scanEnd = localMidnight(
    DateTime.fromJSDate(new Date(toMs + DAY_MS), { zone: providerTimezone }),
  );

  const intervals: UtcInterval[] = [];
  let day = scanStart;

  while (day.toMillis() <= scanEnd.toMillis()) {
    // Luxon weekday: 1=Mon..7=Sun; 7 % 7 = 0 = Sunday.
    const dayOfWeek = day.weekday % 7;
    for (const rule of rules) {
      if (rule.dayOfWeek !== dayOfWeek) continue;

      const start = DateTime.fromObject(
        {
          year: day.year,
          month: day.month,
          day: day.day,
          hour: Math.floor(rule.startMinute / 60),
          minute: rule.startMinute % 60,
        },
        { zone: providerTimezone },
      );
      // endMinute may be 1440; Luxon normalizes hour 24 to local midnight of
      // the next day (correct across DST boundaries as well).
      const end = DateTime.fromObject(
        {
          year: day.year,
          month: day.month,
          day: day.day,
          hour: Math.floor(rule.endMinute / 60),
          minute: rule.endMinute % 60,
        },
        { zone: providerTimezone },
      );
      if (!start.isValid || !end.isValid || end.toMillis() <= start.toMillis()) continue;

      const clippedStart = Math.max(start.toMillis(), fromMs);
      const clippedEnd = Math.min(end.toMillis(), toMs);
      if (clippedEnd > clippedStart) {
        intervals.push({ startMs: clippedStart, endMs: clippedEnd });
      }
    }
    day = day.plus({ days: 1 });
  }

  return mergeIntervals(intervals);
}

/** Removes blackout windows from available intervals, preserving sorted order. */
export function subtractBlockedIntervals(
  available: UtcInterval[],
  blocked: UtcInterval[],
): UtcInterval[] {
  const blockers = blocked
    .filter((b) => b.endMs > b.startMs)
    .sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);
  const result: UtcInterval[] = [];

  for (const window of [...available].sort((a, b) => a.startMs - b.startMs)) {
    let cursor = window.startMs;
    for (const block of blockers) {
      if (block.endMs <= cursor) continue;
      if (block.startMs >= window.endMs) break;
      if (block.startMs > cursor) {
        result.push({ startMs: cursor, endMs: Math.min(block.startMs, window.endMs) });
      }
      cursor = Math.max(cursor, block.endMs);
      if (cursor >= window.endMs) break;
    }
    if (cursor < window.endMs) {
      result.push({ startMs: cursor, endMs: window.endMs });
    }
  }

  return mergeIntervals(result);
}

/** Generates bookable start/end pairs that fit wholly inside an available window. */
export function generateBookableSlots(
  available: UtcInterval[],
  durationMinutes: number,
  stepMinutes = 30,
): Array<{ startsAtUtc: string; endsAtUtc: string }> {
  const durationMs = durationMinutes * 60 * 1000;
  const stepMs = stepMinutes * 60 * 1000;
  if (!Number.isFinite(durationMs) || durationMs <= 0 || !Number.isFinite(stepMs) || stepMs <= 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'durationMinutes and stepMinutes must be positive');
  }

  const slots: Array<{ startsAtUtc: string; endsAtUtc: string }> = [];
  for (const interval of mergeIntervals(available)) {
    for (let startMs = interval.startMs; startMs + durationMs <= interval.endMs; startMs += stepMs) {
      slots.push({
        startsAtUtc: new Date(startMs).toISOString(),
        endsAtUtc: new Date(startMs + durationMs).toISOString(),
      });
    }
  }
  return slots;
}

/** Holds are released automatically 48 hours after the booking ends. */
export function computeAutoReleaseAt(endsAt: Date): Date {
  return new Date(endsAt.getTime() + 48 * 60 * 60 * 1000);
}
