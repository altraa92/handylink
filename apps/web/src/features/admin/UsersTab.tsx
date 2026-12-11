import { USER_ROLES, type UserRole } from '@handylink/shared';
import { useState, type FormEvent } from 'react';
import { useAdminUsers, useAuditLogs, useEraseUser } from './api';
import type { AdminUserRow } from './types';
import { EmptyState, ErrorState, LoadingSkeleton, StatusBadge } from '../../components/States';
import {
  ErrorMessage,
  FormField,
  ModalShell,
  PageControls,
  SectionCard,
  SuccessMessage,
  dangerButtonClass,
  formatDateTime,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
  selectClass,
  shortId,
  tableClass,
  tableDangerActionClass,
  tableRowClass,
  tdClass,
  thClass,
} from './ui';

type RoleFilter = 'all' | UserRole;

const PAGE_LIMIT = 20;

const ROLE_LABELS: Record<RoleFilter, string> = {
  all: 'All roles',
  customer: 'Customers',
  provider: 'Providers',
  admin: 'Admins',
};

export function UsersTab() {
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('all');
  const [searchInput, setSearchInput] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');
  const [usersPage, setUsersPage] = useState(1);
  const [auditPage, setAuditPage] = useState(1);

  const [eraseTarget, setEraseTarget] = useState<AdminUserRow | null>(null);
  const [eraseConfirmation, setEraseConfirmation] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  const usersQuery = useAdminUsers({
    role: roleFilter === 'all' ? undefined : roleFilter,
    q: appliedQuery.trim().length > 0 ? appliedQuery.trim() : undefined,
    page: usersPage,
    limit: PAGE_LIMIT,
  });
  const auditQuery = useAuditLogs(auditPage, PAGE_LIMIT);
  const eraseMutation = useEraseUser();

  const openErase = (user: AdminUserRow) => {
    setEraseTarget(user);
    setEraseConfirmation('');
    eraseMutation.reset();
  };

  const closeErase = () => {
    setEraseTarget(null);
    setEraseConfirmation('');
  };

  const submitErase = () => {
    if (!eraseTarget || eraseConfirmation !== 'ERASE') return;
    setNotice(null);
    eraseMutation.mutate(eraseTarget.id, {
      onSuccess: () => {
        setNotice(
          `PII erased for ${eraseTarget.fullName}. The account is pseudonymized and sessions revoked.`,
        );
        closeErase();
      },
    });
  };

  const applySearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setAppliedQuery(searchInput);
    setUsersPage(1);
  };

  const users = usersQuery.data?.data ?? [];
  const usersMeta = usersQuery.data?.meta ?? { page: usersPage, limit: PAGE_LIMIT, total: 0 };
  const auditLogs = auditQuery.data?.data ?? [];
  const auditMeta = auditQuery.data?.meta ?? { page: auditPage, limit: PAGE_LIMIT, total: 0 };

  return (
    <div className="space-y-4">
      {notice ? <SuccessMessage message={notice} /> : null}

      <SectionCard
        title="Users"
        description="Search the directory by name or email and pseudonymize PII on request. Erasure is irreversible and recorded in the audit trail."
        actions={
          <span className="hl-num rounded-full border border-line bg-linen px-2.5 py-1 text-[10.5px] font-semibold text-ink-secondary">
            {usersMeta.total} user{usersMeta.total === 1 ? '' : 's'}
          </span>
        }
      >
        <div className="mb-3">
          <form onSubmit={applySearch} className="flex flex-1 flex-col gap-2 sm:flex-row sm:items-end">
            <div className="flex-1">
              <FormField label="Search" htmlFor="admin-user-search">
                <input
                  id="admin-user-search"
                  type="search"
                  value={searchInput}
                  onChange={(event) => setSearchInput(event.target.value)}
                  className={inputClass}
                  placeholder="Search by full name or email"
                />
              </FormField>
            </div>
            <div className="w-full sm:w-44">
              <FormField label="Role" htmlFor="admin-user-role">
                <select
                  id="admin-user-role"
                  value={roleFilter}
                  onChange={(event) => {
                    setRoleFilter(event.target.value as RoleFilter);
                    setUsersPage(1);
                  }}
                  className={selectClass}
                >
                  {(['all', ...USER_ROLES] as RoleFilter[]).map((role) => (
                    <option key={role} value={role}>
                      {ROLE_LABELS[role]}
                    </option>
                  ))}
                </select>
              </FormField>
            </div>
            <div className="flex gap-2">
              <button type="submit" className={primaryButtonClass}>
                Search
              </button>
              <button
                type="button"
                onClick={() => {
                  setSearchInput('');
                  setAppliedQuery('');
                  setUsersPage(1);
                }}
                className={secondaryButtonClass}
              >
                Clear
              </button>
            </div>
          </form>
        </div>

        {usersQuery.isPending ? <LoadingSkeleton rows={5} /> : null}

        {usersQuery.isError ? (
          <ErrorState
            title="Could not load users"
            message={usersQuery.error.message}
            onRetry={() => {
              void usersQuery.refetch();
            }}
          />
        ) : null}

        {usersQuery.data && users.length === 0 ? (
          <EmptyState
            title="No users match this search"
            description="Adjust the role filter or clear the search query to see the full directory."
          />
        ) : null}

        {users.length > 0 ? (
          <div className="overflow-x-auto">
            <table className={tableClass}>
              <thead>
                <tr>
                  <th scope="col" className={thClass}>
                    User
                  </th>
                  <th scope="col" className={thClass}>
                    Role
                  </th>
                  <th scope="col" className={thClass}>
                    Email verified
                  </th>
                  <th scope="col" className={thClass}>
                    Timezone
                  </th>
                  <th scope="col" className={thClass}>
                    Joined
                  </th>
                  <th scope="col" className={`${thClass} text-right`}>
                    Action
                  </th>
                </tr>
              </thead>
              <tbody>
                {users.map((user) => (
                  <tr key={user.id} className={tableRowClass}>
                    <td className={tdClass}>
                      <p className="text-[12px] font-semibold text-ink">{user.fullName}</p>
                      <p className="text-[10.5px] text-ink-muted">{user.email}</p>
                      <p className="hl-num mt-0.5 text-[10px] text-ink-faint">
                        {user.id.slice(0, 8)}…
                      </p>
                    </td>
                    <td className={tdClass}>
                      <StatusBadge status={user.role} />
                    </td>
                    <td className={tdClass}>
                      {user.emailVerifiedAt ? (
                        <span className="hl-num text-[10.5px] text-ink-secondary">
                          {formatDateTime(user.emailVerifiedAt)}
                        </span>
                      ) : (
                        <span className="text-[10.5px] text-amber-warm">Unverified</span>
                      )}
                    </td>
                    <td className={`${tdClass} hl-num text-[10.5px] text-ink-secondary`}>
                      {user.timezone}
                    </td>
                    <td className={tdClass}>
                      <span className="hl-num text-[10.5px] whitespace-nowrap text-ink-secondary">
                        {formatDateTime(user.createdAt)}
                      </span>
                    </td>
                    <td className={`${tdClass} text-right`}>
                      <button
                        type="button"
                        onClick={() => openErase(user)}
                        disabled={user.deletedAt !== null}
                        className={tableDangerActionClass}
                      >
                        Erase PII
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}

        {usersMeta.total > 0 ? (
          <PageControls
            page={usersPage}
            total={usersMeta.total}
            limit={PAGE_LIMIT}
            onPageChange={setUsersPage}
          />
        ) : null}
      </SectionCard>

      <SectionCard
        title="Immutable Audit Logs"
        description="Append-only record of privileged reads and administrative mutations. Newest entries first."
        actions={
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="hl-num rounded-full border border-line bg-linen px-2.5 py-1 text-[10.5px] font-semibold text-ink-secondary">
              {auditMeta.total} entries
            </span>
            <button
              type="button"
              onClick={() => {
                void auditQuery.refetch();
              }}
              className={secondaryButtonClass}
            >
              Refresh
            </button>
          </div>
        }
      >
        {auditQuery.isPending ? <LoadingSkeleton rows={5} /> : null}

        {auditQuery.isError ? (
          <ErrorState
            title="Could not load audit logs"
            message={auditQuery.error.message}
            onRetry={() => {
              void auditQuery.refetch();
            }}
          />
        ) : null}

        {auditQuery.data && auditLogs.length === 0 ? (
          <EmptyState
            title="No audit entries yet"
            description="Sensitive admin reads and mutations will be written here."
          />
        ) : null}

        {auditLogs.length > 0 ? (
          <div className="overflow-x-auto">
            <table className={tableClass}>
              <thead>
                <tr>
                  <th scope="col" className={thClass}>
                    When
                  </th>
                  <th scope="col" className={thClass}>
                    Action
                  </th>
                  <th scope="col" className={thClass}>
                    Actor
                  </th>
                  <th scope="col" className={thClass}>
                    Target
                  </th>
                  <th scope="col" className={thClass}>
                    Metadata
                  </th>
                </tr>
              </thead>
              <tbody>
                {auditLogs.map((log) => (
                  <tr key={log.id} className={tableRowClass}>
                    <td className={tdClass}>
                      <span className="hl-num text-[10.5px] whitespace-nowrap text-ink-secondary">
                        {formatDateTime(log.createdAt)}
                      </span>
                    </td>
                    <td className={tdClass}>
                      <p className="hl-num text-[10.5px] font-semibold text-ink">{log.action}</p>
                    </td>
                    <td className={`${tdClass} hl-num text-[10.5px] text-ink-secondary`}>
                      {log.actorUserId ? shortId(log.actorUserId, 12) : 'system'}
                    </td>
                    <td className={tdClass}>
                      <p className="text-[10.5px] text-ink-secondary">{log.targetType}</p>
                      {log.targetId ? (
                        <p className="hl-num text-[10px] text-ink-faint">
                          {shortId(log.targetId, 12)}
                        </p>
                      ) : null}
                    </td>
                    <td className={tdClass}>
                      <code className="hl-num block max-w-[24rem] truncate rounded-md border border-line bg-linen/70 px-2 py-1 text-[10px] text-ink-secondary">
                        {JSON.stringify(log.metadataJson)}
                      </code>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}

        {auditMeta.total > 0 ? (
          <PageControls
            page={auditPage}
            total={auditMeta.total}
            limit={PAGE_LIMIT}
            onPageChange={setAuditPage}
          />
        ) : null}
      </SectionCard>

      {eraseTarget ? (
        <ModalShell
          title={`Erase PII — ${eraseTarget.fullName}`}
          description="This action is irreversible and writes an immutable audit entry."
          onClose={closeErase}
          tone="danger"
          footer={
            <>
              <button type="button" onClick={closeErase} className={secondaryButtonClass}>
                Cancel
              </button>
              <button
                type="button"
                onClick={submitErase}
                disabled={eraseMutation.isPending || eraseConfirmation !== 'ERASE'}
                className={dangerButtonClass}
              >
                {eraseMutation.isPending ? 'Erasing…' : 'Erase PII'}
              </button>
            </>
          }
        >
          <div className="space-y-4">
            {eraseMutation.isError ? (
              <ErrorMessage message={eraseMutation.error.message} />
            ) : null}

            <div className="rounded-xl border border-danger-line bg-danger-soft p-4">
              <p className="text-[11.5px] font-bold text-danger">What will be pseudonymized</p>
              <ul className="mt-2 list-disc space-y-1 pl-4 text-[10.5px] leading-4 text-ink-secondary">
                <li>Email replaced with an anonymized address</li>
                <li>Name, phone and avatar removed</li>
                <li>Password hash and Google identity cleared</li>
                <li>Outstanding auth tokens revoked</li>
              </ul>
            </div>

            <dl className="grid grid-cols-2 gap-2.5 rounded-xl border border-line bg-linen/50 p-3.5">
              <div>
                <dt className="hl-eyebrow text-ink-muted">Account</dt>
                <dd className="mt-0.5 truncate text-[11px] font-medium text-ink-secondary">
                  {eraseTarget.email}
                </dd>
              </div>
              <div>
                <dt className="hl-eyebrow text-ink-muted">User id</dt>
                <dd className="hl-num mt-0.5 text-[10.5px] text-ink-secondary">
                  {shortId(eraseTarget.id, 12)}
                </dd>
              </div>
            </dl>

            <FormField
              label="Type ERASE to confirm"
              htmlFor="admin-erase-confirmation"
              hint="Financial and audit records are retained; only personal data is erased."
            >
              <input
                id="admin-erase-confirmation"
                type="text"
                autoComplete="off"
                value={eraseConfirmation}
                onChange={(event) => setEraseConfirmation(event.target.value)}
                className={inputClass}
                placeholder="ERASE"
              />
            </FormField>
          </div>
        </ModalShell>
      ) : null}
    </div>
  );
}
