import { useState } from 'react';
import { useAdminWebhooks, useReplayWebhook } from './api';
import type { WebhookEventRow } from './types';
import { EmptyState, ErrorState, LoadingSkeleton, StatusBadge } from '../../components/States';
import {
  ErrorMessage,
  FilterChip,
  PageControls,
  SectionCard,
  SuccessMessage,
  formatDateTime,
  inputClass,
  secondaryButtonClass,
} from './ui';

type WebhookFilter = 'all' | 'dead_lettered' | 'failed' | 'processed' | 'received';

const WEBHOOK_FILTERS: Array<{ value: WebhookFilter; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'dead_lettered', label: 'Dead-lettered' },
  { value: 'failed', label: 'Failed' },
  { value: 'processed', label: 'Processed' },
  { value: 'received', label: 'Received' },
];

const PAGE_LIMIT = 20;

export function WebhooksTab() {
  const [statusFilter, setStatusFilter] = useState<WebhookFilter>('all');
  const [providerFilter, setProviderFilter] = useState<'all' | 'stripe' | 'manual'>('all');
  const [page, setPage] = useState(1);
  const [notice, setNotice] = useState<string | null>(null);

  const webhooksQuery = useAdminWebhooks({
    status: statusFilter === 'all' ? undefined : statusFilter,
    provider: providerFilter === 'all' ? undefined : providerFilter,
    page,
    limit: PAGE_LIMIT,
  });
  const replayMutation = useReplayWebhook();

  const replay = (event: WebhookEventRow) => {
    setNotice(null);
    replayMutation.mutate(event.id, {
      onSuccess: () => {
        setNotice(`Webhook ${event.externalEventId} re-queued for processing.`);
      },
    });
  };

  const webhooks = webhooksQuery.data?.data ?? [];
  const meta = webhooksQuery.data?.meta ?? { page, limit: PAGE_LIMIT, total: 0 };

  return (
    <div className="space-y-4">
      {notice ? <SuccessMessage message={notice} /> : null}
      {replayMutation.isError ? <ErrorMessage message={replayMutation.error.message} /> : null}

      <SectionCard
        title="Webhook Log & Replay"
        description="Every inbound provider webhook is persisted with attempts and the last error. Replay re-runs the handler through the same idempotent processing pipeline."
        actions={
          <span className="text-xs font-semibold text-slate-500">
            {meta.total} event{meta.total === 1 ? '' : 's'}
          </span>
        }
      >
        <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap gap-2">
            {WEBHOOK_FILTERS.map((option) => (
              <FilterChip
                key={option.value}
                label={option.label}
                active={statusFilter === option.value}
                onClick={() => {
                  setStatusFilter(option.value);
                  setPage(1);
                }}
              />
            ))}
          </div>
          <div className="flex items-center gap-2">
            <label htmlFor="webhook-provider-filter" className="text-xs font-semibold text-slate-600">
              Provider
            </label>
            <select
              id="webhook-provider-filter"
              value={providerFilter}
              onChange={(event) => {
                setProviderFilter(event.target.value as 'all' | 'stripe' | 'manual');
                setPage(1);
              }}
              className={`${inputClass} w-40`}
            >
              <option value="all">All providers</option>
              <option value="stripe">Stripe</option>
              <option value="manual">Manual</option>
            </select>
          </div>
        </div>

        {webhooksQuery.isPending ? <LoadingSkeleton rows={5} /> : null}

        {webhooksQuery.isError ? (
          <ErrorState
            title="Could not load webhook events"
            message={webhooksQuery.error.message}
            onRetry={() => {
              void webhooksQuery.refetch();
            }}
          />
        ) : null}

        {webhooksQuery.data && webhooks.length === 0 ? (
          <EmptyState
            title="No webhook events for this filter"
            description="Try clearing the status or provider filter. Dead-lettered events are highlighted separately."
          />
        ) : null}

        {webhooks.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead>
                <tr className="text-[11px] uppercase tracking-wide text-slate-500">
                  <th scope="col" className="px-3 py-2 font-semibold">
                    Event
                  </th>
                  <th scope="col" className="px-3 py-2 font-semibold">
                    External ID
                  </th>
                  <th scope="col" className="px-3 py-2 font-semibold">
                    Attempts
                  </th>
                  <th scope="col" className="px-3 py-2 font-semibold">
                    Status
                  </th>
                  <th scope="col" className="px-3 py-2 font-semibold">
                    Last error
                  </th>
                  <th scope="col" className="px-3 py-2 font-semibold">
                    Received
                  </th>
                  <th scope="col" className="px-3 py-2 text-right font-semibold">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {webhooks.map((event) => {
                  const isReplaying =
                    replayMutation.isPending && replayMutation.variables === event.id;
                  return (
                    <tr key={event.id} className="align-top hover:bg-slate-50">
                      <td className="px-3 py-3">
                        <p className="font-semibold text-slate-900">{event.eventType}</p>
                        <p className="text-[11px] text-slate-500">{event.provider}</p>
                      </td>
                      <td className="px-3 py-3">
                        <p className="max-w-[14rem] truncate font-mono text-[11px] text-slate-600" title={event.externalEventId}>
                          {event.externalEventId}
                        </p>
                      </td>
                      <td className="px-3 py-3 font-mono text-[11px] text-slate-700">
                        {event.attempts}/{event.maxAttempts}
                      </td>
                      <td className="px-3 py-3">
                        <StatusBadge status={event.status} />
                      </td>
                      <td className="px-3 py-3">
                        {event.lastError ? (
                          <p
                            className="max-w-[18rem] text-[11px] leading-relaxed text-rose-700"
                            title={event.lastError}
                          >
                            {event.lastError}
                          </p>
                        ) : (
                          <span className="text-[11px] text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap text-slate-600">
                        {formatDateTime(event.createdAt)}
                      </td>
                      <td className="px-3 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => replay(event)}
                          disabled={isReplaying}
                          className={secondaryButtonClass}
                        >
                          {isReplaying ? 'Replaying…' : 'Replay'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : null}

        {meta.total > 0 ? (
          <PageControls page={page} total={meta.total} limit={PAGE_LIMIT} onPageChange={setPage} />
        ) : null}
      </SectionCard>
    </div>
  );
}
