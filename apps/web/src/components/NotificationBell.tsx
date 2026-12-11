import { DateTime } from 'luxon';
import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../api/auth-context';
import { useMarkNotificationRead, useNotifications } from '../api/hooks';

export function NotificationBell() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const notificationsQuery = useNotifications(Boolean(user));
  const markRead = useMarkNotificationRead();

  const notifications = notificationsQuery.data?.notifications ?? [];
  const unreadCount = notifications.filter((n) => n.readAt === null).length;

  useEffect(() => {
    if (!open) return;

    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false);
    }

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  if (!user) return null;

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ''}`}
        aria-expanded={open}
        className="relative inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 hover:text-slate-900"
      >
        <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M14.857 17.082a23.848 23.848 0 005.454-1.31A8.967 8.967 0 0118 9.75V9A6 6 0 006 9v.75a8.967 8.967 0 01-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.255 24.255 0 01-5.714 0m5.714 0a3 3 0 11-5.714 0"
          />
        </svg>
        {unreadCount > 0 ? (
          <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-indigo-600 px-1 text-[10px] font-bold text-white">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        ) : null}
      </button>

      {open ? (
        <div
          role="dialog"
          aria-label="Notifications"
          className="absolute right-0 z-50 mt-2 w-80 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-lg sm:w-96"
        >
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <h2 className="text-sm font-semibold text-slate-900">Notifications</h2>
            {unreadCount > 0 ? (
              <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700">
                {unreadCount} unread
              </span>
            ) : null}
          </div>

          <div className="max-h-96 divide-y divide-slate-100 overflow-y-auto">
            {notificationsQuery.isLoading ? (
              <p className="px-4 py-6 text-center text-sm text-slate-500">Loading notifications...</p>
            ) : notificationsQuery.isError ? (
              <p className="px-4 py-6 text-center text-sm text-rose-600">
                Could not load notifications.
              </p>
            ) : notifications.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-slate-500">
                You are all caught up. No notifications yet.
              </p>
            ) : (
              notifications.map((item) => {
                const isUnread = item.readAt === null;
                const formattedTime = DateTime.fromISO(item.createdAt)
                  .setZone(user.timezone || 'UTC')
                  .toLocaleString(DateTime.DATETIME_MED);

                return (
                  <div
                    key={item.id}
                    className={`px-4 py-3 transition ${isUnread ? 'bg-indigo-50/40' : 'bg-white'}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-medium text-slate-900">{item.title}</p>
                      {isUnread ? (
                        <button
                          type="button"
                          disabled={markRead.isPending}
                          onClick={() => markRead.mutate(item.id)}
                          className="shrink-0 rounded-md px-2 py-0.5 text-xs font-semibold text-indigo-600 hover:bg-indigo-100 disabled:opacity-50"
                        >
                          Mark read
                        </button>
                      ) : (
                        <span className="shrink-0 text-xs text-slate-400">Read</span>
                      )}
                    </div>
                    {item.body ? <p className="mt-1 text-xs text-slate-600">{item.body}</p> : null}
                    <p className="mt-1.5 text-[11px] text-slate-400">{formattedTime}</p>
                  </div>
                );
              })
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
