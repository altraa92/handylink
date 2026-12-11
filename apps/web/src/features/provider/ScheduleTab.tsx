import type { AvailabilityExceptionInput, WeeklyAvailabilityInput } from '@handylink/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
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

const DAY_LABELS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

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
  enabled: boolean;
  startMinute: number;
  endMinute: number;
}

function rowsFromSlots(slots: WeeklyAvailabilitySlotDto[]): DayRow[] {
  return DAY_LABELS.map((_label, dayOfWeek) => {
    const slot = slots.find((entry) => entry.dayOfWeek === dayOfWeek);
    return slot
      ? {
          dayOfWeek,
          enabled: true,
          startMinute: slot.startMinute,
          endMinute: slot.endMinute,
        }
      : { dayOfWeek, enabled: false, startMinute: 540, endMinute: 1020 };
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
    <div className="space-y-6">
      <FeedbackNotice feedback={feedback} />

      <SectionCard
        title="Weekly availability"
        description="Set your recurring working hours. Times use your local clock; stored as minutes 0–1440."
      >
        <form onSubmit={submitAvailability} className="space-y-3">
          {rows.map((row) => (
            <div
              key={row.dayOfWeek}
              className="grid grid-cols-1 items-center gap-3 rounded-xl border border-slate-200 p-3 sm:grid-cols-[140px_1fr_1fr]"
            >
              <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
                <input
                  type="checkbox"
                  className="h-4 w-4 rounded border-slate-300"
                  checked={row.enabled}
                  onChange={(event) => updateRow(row.dayOfWeek, { enabled: event.target.checked })}
                />
                {DAY_LABELS[row.dayOfWeek]}
              </label>
              <Field label="Start">
                <select
                  className={inputClass}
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
                  className={inputClass}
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
          <div className="flex justify-end pt-2">
            <button type="submit" className={primaryButtonClass} disabled={saveAvailability.isPending}>
              {saveAvailability.isPending ? 'Saving…' : 'Save weekly availability'}
            </button>
          </div>
        </form>
      </SectionCard>

      <SectionCard
        title="Blackout dates"
        description="One-off exceptions when you are unavailable, even during recurring hours."
      >
        <div className="space-y-5">
          <form onSubmit={submitBlackout} className="grid gap-4 sm:grid-cols-2">
            <Field label="Starts at (UTC)">
              <input
                type="datetime-local"
                className={inputClass}
                required
                value={blackout.startsAtUtc}
                onChange={(event) => setBlackout((current) => ({ ...current, startsAtUtc: event.target.value }))}
              />
            </Field>
            <Field label="Ends at (UTC)">
              <input
                type="datetime-local"
                className={inputClass}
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
            <p className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-center text-sm text-slate-600">
              No blackout windows scheduled.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200">
              {initialExceptions.map((exception) => (
                <li key={exception.id} className="flex flex-col gap-1 bg-white px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="text-sm text-slate-800">
                    <span className="font-medium">{formatUtcTimestamp(exception.startsAt)}</span>
                    <span className="mx-2 text-slate-400">→</span>
                    <span className="font-medium">{formatUtcTimestamp(exception.endsAt)}</span>
                  </div>
                  <span className="text-sm text-slate-500">{exception.reason || 'No reason provided'}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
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
