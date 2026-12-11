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
        className={`relative inline-flex h-8 w-8 items-center justify-center rounded-lg border transition ${
          open
            ? 'border-[#0F241D] bg-[#0F241D] text-[#F7F5F0]'
            : 'border-[#E6E2DA] bg-white text-[#57534E] hover:bg-[#EFECE5] hover:text-[#171614]'
        }`}
      >
        <svg
          className="h-[17px] w-[17px]"
          viewBox="0 0 20 20"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.5}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M5 8.2a5 5 0 0 1 10 0c0 4.6 1.8 6 1.8 6H3.2S5 12.8 5 8.2Z" />
          <path d="M8.3 16.8a1.9 1.9 0 0 0 3.4 0" />
          <path d="M10 1.8v1.4" />
        </svg>
        {unreadCount > 0 ? (
          <span className="hl-num absolute -top-1.5 -right-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#C85A32] px-1 text-[9.5px] font-semibold text-white ring-2 ring-white">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        ) : null}
      </button>

      {open ? (
        <div
          role="dialog"
          aria-label="Notifications"
          className="absolute right-0 z-50 mt-2 w-80 origin-top-right animate-rise overflow-hidden rounded-2xl border border-[#E6E2DA] bg-white shadow-lift sm:w-96"
        >
          <div className="flex items-center justify-between border-b border-[#EFECE5] px-4 py-3">
            <h2 className="text-sm font-bold text-[#171614]">Notifications</h2>
            {unreadCount > 0 ? (
              <span className="rounded-full bg-[#FDF1EC] px-2 py-0.5 text-[11px] font-semibold text-[#AE4B27] ring-1 ring-[#F2CDBD] ring-inset">
                <span className="hl-num">{unreadCount}</span> unread
              </span>
            ) : null}
          </div>

          <div className="max-h-96 divide-y divide-[#EFECE5] overflow-y-auto">
            {notificationsQuery.isLoading ? (
              <div className="space-y-2 px-4 py-4">
                <div className="hl-shimmer h-3 w-3/4 rounded" />
                <div className="hl-shimmer h-3 w-1/2 rounded" />
              </div>
            ) : notificationsQuery.isError ? (
              <p className="px-4 py-6 text-center text-sm text-[#B4372B]">
                Could not load notifications.
              </p>
            ) : notifications.length === 0 ? (
              <div className="px-4 py-8 text-center">
                <p className="text-sm font-semibold text-[#171614]">You&apos;re all caught up</p>
                <p className="mt-0.5 text-xs text-[#78716C]">No notifications yet.</p>
              </div>
            ) : (
              notifications.map((item) => {
                const isUnread = item.readAt === null;
                const formattedTime = DateTime.fromISO(item.createdAt)
                  .setZone(user.timezone || 'UTC')
                  .toLocaleString(DateTime.DATETIME_MED);

                return (
                  <div
                    key={item.id}
                    className={`relative px-4 py-3 transition ${isUnread ? 'bg-[#FBFAF7]' : 'bg-white'}`}
                  >
                    {isUnread ? (
                      <span
                        className="absolute top-4 left-1.5 h-1.5 w-1.5 rounded-full bg-[#C85A32]"
                        aria-hidden="true"
                      />
                    ) : null}
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-semibold text-[#171614]">{item.title}</p>
                      {isUnread ? (
                        <button
                          type="button"
                          disabled={markRead.isPending}
                          onClick={() => markRead.mutate(item.id)}
                          className="shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold text-[#0F241D] ring-1 ring-[#E6E2DA] transition ring-inset hover:bg-[#EFECE5] disabled:opacity-50"
                        >
                          Mark read
                        </button>
                      ) : (
                        <span className="shrink-0 text-[11px] text-[#A8A29E]">Read</span>
                      )}
                    </div>
                    {item.body ? (
                      <p className="mt-1 text-xs leading-relaxed text-[#57534E]">{item.body}</p>
                    ) : null}
                    <p className="hl-num mt-1.5 text-[10.5px] text-[#A8A29E]">{formattedTime}</p>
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
