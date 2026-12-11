import type { AvailabilityExceptionInput, WeeklyAvailabilityInput } from '@handylink/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { IconClock } from '../../components/BrandSvg';
import { apiFetch } from '../../api/client';
import {
  describeError,
  formatUtcTimestamp,
  providerKeys,
  useProviderDashboard,
} from './api';
import type {
  AvailabilityExceptionDto,
  ProviderDashboardResponse,
  WeeklyAvailabilitySlotDto,
} from './types';
import {
  FeedbackNotice,
  Field,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
  SectionCard,
  TabStateView,
  type Feedback,
} from './ui';

/** Monday-first editorial week — dayOfWeek still maps to the API's numeric contract. */
const DAYS = [
  { dayOfWeek: 1, label: 'Monday', short: 'Mon' },
  { dayOfWeek: 2, label: 'Tuesday', short: 'Tue' },
  { dayOfWeek: 3, label: 'Wednesday', short: 'Wed' },
  { dayOfWeek: 4, label: 'Thursday', short: 'Thu' },
  { dayOfWeek: 5, label: 'Friday', short: 'Fri' },
  { dayOfWeek: 6, label: 'Saturday', short: 'Sat' },
  { dayOfWeek: 0, label: 'Sunday', short: 'Sun' },
] as const;

/** 30-minute steps from 00:00 (0) through 24:00 (1440). */
const TIME_OPTIONS = Array.from({ length: 49 }, (_, index) => {
  const minute = index * 30;
  const hours = Math.floor(minute / 60);
  const minutes = minute % 60;
  return {
    minute,
    label: `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`,
  };
});

const START_OPTIONS = TIME_OPTIONS.filter((option) => option.minute < 1440);

interface DayRow {
  dayOfWeek: number;
  label: string;
  short: string;
  enabled: boolean;
  startMinute: number;
  endMinute: number;
}

function rowsFromSlots(slots: WeeklyAvailabilitySlotDto[]): DayRow[] {
  return DAYS.map((day) => {
    const slot = slots.find((entry) => entry.dayOfWeek === day.dayOfWeek);
    return slot
      ? {
          dayOfWeek: day.dayOfWeek,
          label: day.label,
          short: day.short,
          enabled: true,
          startMinute: slot.startMinute,
          endMinute: slot.endMinute,
        }
      : {
          dayOfWeek: day.dayOfWeek,
          label: day.label,
          short: day.short,
          enabled: false,
          startMinute: 540,
          endMinute: 1020,
        };
  });
}

interface BlackoutFormState {
  startsAtUtc: string;
  endsAtUtc: string;
  reason: string;
}

const EMPTY_BLACKOUT: BlackoutFormState = { startsAtUtc: '', endsAtUtc: '', reason: '' };

function ScheduleContent({
  initialSlots,
  initialExceptions,
}: {
  initialSlots: WeeklyAvailabilitySlotDto[];
  initialExceptions: AvailabilityExceptionDto[];
}) {
  const queryClient = useQueryClient();
  const [rows, setRows] = useState<DayRow[]>(() => rowsFromSlots(initialSlots));
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [blackout, setBlackout] = useState<BlackoutFormState>(EMPTY_BLACKOUT);

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: providerKeys.dashboard });
  };

  const saveAvailability = useMutation({
    mutationFn: (slots: WeeklyAvailabilityInput) =>
      apiFetch<{ weeklyAvailability: WeeklyAvailabilitySlotDto[] }>(
        '/api/v1/providers/availability',
        { method: 'PUT', body: slots },
      ),
    onSuccess: () => {
      setFeedback({ kind: 'success', text: 'Weekly availability saved.' });
      refresh();
    },
    onError: (error) => setFeedback({ kind: 'error', text: describeError(error) }),
  });

  const addException = useMutation({
    mutationFn: (input: AvailabilityExceptionInput) =>
      apiFetch<{ exception: AvailabilityExceptionDto }>(
        '/api/v1/providers/availability/exceptions',
        { method: 'POST', body: input },
      ),
    onSuccess: () => {
      setFeedback({ kind: 'success', text: 'Blackout window added.' });
      setBlackout(EMPTY_BLACKOUT);
      refresh();
    },
    onError: (error) => setFeedback({ kind: 'error', text: describeError(error) }),
  });

  const updateRow = (dayOfWeek: number, patch: Partial<DayRow>) => {
    setRows((current) =>
      current.map((row) => {
        if (row.dayOfWeek !== dayOfWeek) return row;
        const next = { ...row, ...patch };
        if (next.endMinute <= next.startMinute) {
          next.endMinute = Math.min(1440, next.startMinute + 30);
        }
        return next;
      }),
    );
  };

  const submitAvailability = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const slots: WeeklyAvailabilityInput = rows
      .filter((row) => row.enabled && row.endMinute > row.startMinute)
      .map((row) => ({
        dayOfWeek: row.dayOfWeek,
        startMinute: row.startMinute,
        endMinute: row.endMinute,
      }));
    saveAvailability.mutate(slots);
  };

  const submitBlackout = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const startMs = Date.parse(blackout.startsAtUtc);
    const endMs = Date.parse(blackout.endsAtUtc);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) {
      setFeedback({ kind: 'error', text: 'Enter valid start and end dates for the blackout.' });
      return;
    }
    if (endMs <= startMs) {
      setFeedback({ kind: 'error', text: 'The blackout end must be after its start.' });
      return;
    }
    addException.mutate({
      startsAtUtc: new Date(startMs).toISOString(),
      endsAtUtc: new Date(endMs).toISOString(),
      ...(blackout.reason.trim() ? { reason: blackout.reason.trim() } : {}),
    });
  };

  return (
    <div className="space-y-5">
      <FeedbackNotice feedback={feedback} />

      <SectionCard
        title="Weekly availability"
        description="Set your recurring working hours. Times use your local clock; stored as minutes 0–1440."
      >
        <form onSubmit={submitAvailability}>
          <div className="mb-2 hidden grid-cols-[132px_1fr_1fr] gap-3 px-1 sm:grid">
            <span className="hl-eyebrow text-ink-muted">Day</span>
            <span className="hl-eyebrow text-ink-muted">Starts</span>
            <span className="hl-eyebrow text-ink-muted">Ends</span>
          </div>
          <div className="space-y-2">
            {rows.map((row) => (
              <div
                key={row.dayOfWeek}
                className={`grid grid-cols-1 items-center gap-3 rounded-xl border border-line bg-surface px-3 py-2 transition sm:grid-cols-[132px_1fr_1fr] ${
                  row.enabled ? '' : 'bg-linen/40'
                }`}
              >
                <label className="flex items-center gap-2 text-[13px] font-semibold text-ink">
                  <input
                    type="checkbox"
                    className="h-4 w-4 rounded border-line accent-pine"
                    checked={row.enabled}
                    onChange={(event) => updateRow(row.dayOfWeek, { enabled: event.target.checked })}
                  />
                  <span className="hidden sm:inline">{row.label}</span>
                  <span className="sm:hidden">{row.short}</span>
                </label>
                <Field label="Start">
                  <select
                    className={`${inputClass} hl-select hl-num py-1.5 text-[13px]`}
                    value={row.startMinute}
                    disabled={!row.enabled}
                    onChange={(event) =>
                      updateRow(row.dayOfWeek, { startMinute: Number(event.target.value) })
                    }
                  >
                    {START_OPTIONS.map((option) => (
                      <option key={option.minute} value={option.minute}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="End">
                  <select
                    className={`${inputClass} hl-select hl-num py-1.5 text-[13px]`}
                    value={row.endMinute}
                    disabled={!row.enabled}
                    onChange={(event) =>
                      updateRow(row.dayOfWeek, { endMinute: Number(event.target.value) })
                    }
                  >
                    {TIME_OPTIONS.filter((option) => option.minute > row.startMinute).map((option) => (
                      <option key={option.minute} value={option.minute}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
            ))}
          </div>
          <div className="flex justify-end pt-3">
            <button type="submit" className={primaryButtonClass} disabled={saveAvailability.isPending}>
              {saveAvailability.isPending ? 'Saving…' : 'Save weekly availability'}
            </button>
          </div>
        </form>
      </SectionCard>

      <SectionCard
        title="Blackout exceptions"
        description="One-off windows when you are unavailable, even during recurring hours."
      >
        <form
          onSubmit={submitBlackout}
          className="grid gap-4 rounded-xl border border-line bg-linen/40 p-4 sm:grid-cols-2"
        >
          <Field label="Starts at (UTC)">
            <input
              type="datetime-local"
              className={`${inputClass} hl-num text-[13px]`}
              required
              value={blackout.startsAtUtc}
              onChange={(event) => setBlackout((current) => ({ ...current, startsAtUtc: event.target.value }))}
            />
          </Field>
          <Field label="Ends at (UTC)">
            <input
              type="datetime-local"
              className={`${inputClass} hl-num text-[13px]`}
              required
              value={blackout.endsAtUtc}
              onChange={(event) => setBlackout((current) => ({ ...current, endsAtUtc: event.target.value }))}
            />
          </Field>
          <div className="sm:col-span-2">
            <Field label="Reason" hint="Optional, max 255 characters.">
              <input
                className={inputClass}
                maxLength={255}
                value={blackout.reason}
                onChange={(event) => setBlackout((current) => ({ ...current, reason: event.target.value }))}
                placeholder="Vacation, appointment, etc."
              />
            </Field>
          </div>
          <div className="flex justify-end sm:col-span-2">
            <button type="submit" className={secondaryButtonClass} disabled={addException.isPending}>
              {addException.isPending ? 'Adding…' : 'Add blackout window'}
            </button>
          </div>
        </form>

        {initialExceptions.length === 0 ? (
          <p className="mt-4 flex items-center gap-2 rounded-xl border border-dashed border-line bg-linen/40 px-4 py-6 text-center text-[13px] text-ink-muted">
            <IconClock className="mx-auto h-4 w-4" />
            No blackout windows scheduled.
          </p>
        ) : (
          <div className="relative mt-5 pl-5">
            <span
              aria-hidden="true"
              className="absolute bottom-2 left-[5px] top-2 w-px bg-line"
            />
            <ul className="space-y-2">
              {initialExceptions.map((exception) => (
                <li
                  key={exception.id}
                  className="relative rounded-xl border border-line bg-surface px-4 py-3"
                >
                  <span
                    aria-hidden="true"
                    className="absolute -left-[20px] top-4 h-2.5 w-2.5 rounded-full border-2 border-surface bg-copper ring-1 ring-copper-line"
                  />
                  <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                    <p className="hl-num text-[12px] font-semibold text-ink">
                      {formatUtcTimestamp(exception.startsAt)}
                      <span className="mx-2 text-copper">→</span>
                      {formatUtcTimestamp(exception.endsAt)}
                    </p>
                    <span className="text-[12px] text-ink-secondary">
                      {exception.reason || 'No reason provided'}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </SectionCard>
    </div>
  );
}

export function ScheduleTab() {
  const dashboardQuery = useProviderDashboard();
  const data: ProviderDashboardResponse | undefined = dashboardQuery.data;

  return (
    <TabStateView
      isLoading={dashboardQuery.isPending}
      isError={dashboardQuery.isError}
      errorMessage={describeError(dashboardQuery.error)}
      onRetry={() => void dashboardQuery.refetch()}
      isEmpty={!data}
      emptyTitle="Schedule unavailable"
      emptyDescription="Your availability could not be loaded. Please try again."
      skeletonVariant="list"
      skeletonRows={7}
    >
      {data ? (
        <ScheduleContent
          initialSlots={data.weeklyAvailability}
          initialExceptions={data.exceptions}
        />
      ) : null}
    </TabStateView>
  );
}
