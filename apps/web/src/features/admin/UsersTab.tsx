import { USER_ROLES, type UserRole } from '@handylink/shared';
import { useState, type FormEvent } from 'react';
import { useAdminUsers, useAuditLogs, useEraseUser } from './api';
import type { AdminUserRow } from './types';
import { EmptyState, ErrorState, LoadingSkeleton, StatusBadge } from '../../components/States';
import {
  ErrorMessage,
  FormField,
  Modal,
  PageControls,
  SectionCard,
  SuccessMessage,
  dangerButtonClass,
  formatDateTime,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
  shortId,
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
          <span className="text-xs font-semibold text-slate-500">
            {usersMeta.total} user{usersMeta.total === 1 ? '' : 's'}
          </span>
        }
      >
        <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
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
                  className={inputClass}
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
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead>
                <tr className="text-[11px] uppercase tracking-wide text-slate-500">
                  <th scope="col" className="px-3 py-2 font-semibold">
                    User
                  </th>
                  <th scope="col" className="px-3 py-2 font-semibold">
                    Role
                  </th>
                  <th scope="col" className="px-3 py-2 font-semibold">
                    Email verified
                  </th>
                  <th scope="col" className="px-3 py-2 font-semibold">
                    Timezone
                  </th>
                  <th scope="col" className="px-3 py-2 font-semibold">
                    Joined
                  </th>
                  <th scope="col" className="px-3 py-2 text-right font-semibold">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((user) => (
                  <tr key={user.id} className="hover:bg-slate-50">
                    <td className="px-3 py-3">
                      <p className="font-semibold text-slate-900">{user.fullName}</p>
                      <p className="text-[11px] text-slate-500">{user.email}</p>
                      <p className="mt-0.5 font-mono text-[10px] text-slate-400">
                        {user.id.slice(0, 8)}…
                      </p>
                    </td>
                    <td className="px-3 py-3">
                      <StatusBadge status={user.role} />
                    </td>
                    <td className="px-3 py-3 text-slate-600">
                      {user.emailVerifiedAt ? formatDateTime(user.emailVerifiedAt) : 'Unverified'}
                    </td>
                    <td className="px-3 py-3 text-slate-600">{user.timezone}</td>
                    <td className="px-3 py-3 whitespace-nowrap text-slate-600">
                      {formatDateTime(user.createdAt)}
                    </td>
                    <td className="px-3 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => openErase(user)}
                        disabled={user.deletedAt !== null}
                        className={dangerButtonClass}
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
          <button
            type="button"
            onClick={() => {
              void auditQuery.refetch();
            }}
            className={secondaryButtonClass}
          >
            Refresh
          </button>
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
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead>
                <tr className="text-[11px] uppercase tracking-wide text-slate-500">
                  <th scope="col" className="px-3 py-2 font-semibold">
                    When
                  </th>
                  <th scope="col" className="px-3 py-2 font-semibold">
                    Action
                  </th>
                  <th scope="col" className="px-3 py-2 font-semibold">
                    Actor
                  </th>
                  <th scope="col" className="px-3 py-2 font-semibold">
                    Target
                  </th>
                  <th scope="col" className="px-3 py-2 font-semibold">
                    Metadata
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditLogs.map((log) => (
                  <tr key={log.id} className="align-top hover:bg-slate-50">
                    <td className="px-3 py-3 whitespace-nowrap text-slate-600">
                      {formatDateTime(log.createdAt)}
                    </td>
                    <td className="px-3 py-3">
                      <p className="font-mono text-[11px] font-semibold text-slate-900">
                        {log.action}
                      </p>
                    </td>
                    <td className="px-3 py-3 font-mono text-[11px] text-slate-600">
                      {log.actorUserId ? shortId(log.actorUserId, 12) : 'system'}
                    </td>
                    <td className="px-3 py-3 text-slate-600">
                      <p>{log.targetType}</p>
                      {log.targetId ? (
                        <p className="font-mono text-[10px] text-slate-400">
                          {shortId(log.targetId, 12)}
                        </p>
                      ) : null}
                    </td>
                    <td className="px-3 py-3">
                      <code className="block max-w-[24rem] truncate rounded bg-slate-100 px-2 py-1 font-mono text-[10px] text-slate-700">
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
        <Modal
          title={`Erase PII — ${eraseTarget.fullName}`}
          description="This action is irreversible and writes an immutable audit entry."
          onClose={closeErase}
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

            <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-900">
              <p className="font-bold">What will be pseudonymized</p>
              <ul className="mt-2 list-disc space-y-1 pl-4">
                <li>Email replaced with an anonymized address</li>
                <li>Name, phone and avatar removed</li>
                <li>Password hash and Google identity cleared</li>
                <li>Outstanding auth tokens revoked</li>
              </ul>
            </div>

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
        </Modal>
      ) : null}
    </div>
  );
}
