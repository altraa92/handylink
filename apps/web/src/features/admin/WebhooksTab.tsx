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
  selectClass,
  tableActionClass,
  tableClass,
  tableRowClass,
  tdClass,
  thClass,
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
  const deadLetterCount = webhooks.filter((event) => event.status === 'dead_lettered').length;

  return (
    <div className="space-y-4">
      {notice ? <SuccessMessage message={notice} /> : null}
      {replayMutation.isError ? <ErrorMessage message={replayMutation.error.message} /> : null}

      <SectionCard
        title="Webhook Log & Replay"
        description="Every inbound provider webhook is persisted with attempts and the last error. Replay re-runs the handler through the same idempotent processing pipeline."
        actions={
          <div className="flex flex-wrap items-center gap-1.5">
            {deadLetterCount > 0 ? (
              <span className="hl-num rounded-full border border-danger-line bg-danger-soft px-2.5 py-1 text-[10.5px] font-semibold text-danger">
                {deadLetterCount} dead-lettered on this page
              </span>
            ) : null}
            <span className="hl-num rounded-full border border-line bg-linen px-2.5 py-1 text-[10.5px] font-semibold text-ink-secondary">
              {meta.total} event{meta.total === 1 ? '' : 's'}
            </span>
          </div>
        }
      >
        <div className="mb-3 flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap gap-1.5">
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
            <label
              htmlFor="webhook-provider-filter"
              className="text-[11px] font-semibold text-ink-secondary"
            >
              Provider
            </label>
            <select
              id="webhook-provider-filter"
              value={providerFilter}
              onChange={(event) => {
                setProviderFilter(event.target.value as 'all' | 'stripe' | 'manual');
                setPage(1);
              }}
              className={`${selectClass} w-40`}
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
            <table className={tableClass}>
              <thead>
                <tr>
                  <th scope="col" className={thClass}>
                    Event
                  </th>
                  <th scope="col" className={thClass}>
                    External ID
                  </th>
                  <th scope="col" className={thClass}>
                    Attempts
                  </th>
                  <th scope="col" className={thClass}>
                    Status
                  </th>
                  <th scope="col" className={thClass}>
                    Last error
                  </th>
                  <th scope="col" className={thClass}>
                    Received
                  </th>
                  <th scope="col" className={`${thClass} text-right`}>
                    Action
                  </th>
                </tr>
              </thead>
              <tbody>
                {webhooks.map((event) => {
                  const isReplaying =
                    replayMutation.isPending && replayMutation.variables === event.id;
                  const deadLettered = event.status === 'dead_lettered';
                  const attemptPct = Math.min(
                    100,
                    Math.round((event.attempts / Math.max(1, event.maxAttempts)) * 100),
                  );
                  return (
                    <tr
                      key={event.id}
                      className={`${tableRowClass} ${deadLettered ? 'bg-danger-soft/45' : ''}`}
                    >
                      <td className={tdClass}>
                        <p className="text-[11.5px] font-semibold text-ink">{event.eventType}</p>
                        <p className="text-[10.5px] text-ink-muted">{event.provider}</p>
                      </td>
                      <td className={tdClass}>
                        <p
                          className="hl-num max-w-[14rem] truncate text-[10.5px] text-ink-secondary"
                          title={event.externalEventId}
                        >
                          {event.externalEventId}
                        </p>
                      </td>
                      <td className={tdClass}>
                        <p className="hl-num text-[10.5px] font-semibold text-ink-secondary">
                          {event.attempts}/{event.maxAttempts}
                        </p>
                        <span
                          aria-hidden="true"
                          className="mt-1 block h-1 w-16 overflow-hidden rounded-full bg-linen"
                        >
                          <span
                            className={`block h-full rounded-full ${
                              deadLettered ? 'bg-danger' : 'bg-trust'
                            }`}
                            style={{ width: `${attemptPct}%` }}
                          />
                        </span>
                      </td>
                      <td className={tdClass}>
                        <StatusBadge status={event.status} />
                      </td>
                      <td className={tdClass}>
                        {event.lastError ? (
                          <p
                            className="max-w-[18rem] text-[10.5px] leading-4 text-danger"
                            title={event.lastError}
                          >
                            {event.lastError}
                          </p>
                        ) : (
                          <span className="text-[10.5px] text-ink-faint">-</span>
                        )}
                      </td>
                      <td className={tdClass}>
                        <span className="hl-num text-[10.5px] whitespace-nowrap text-ink-secondary">
                          {formatDateTime(event.createdAt)}
                        </span>
                      </td>
                      <td className={`${tdClass} text-right`}>
                        <button
                          type="button"
                          onClick={() => replay(event)}
                          disabled={isReplaying}
                          className={tableActionClass}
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
