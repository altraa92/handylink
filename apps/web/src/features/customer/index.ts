import { createElement } from 'react';

export function CustomerDashboardPage() {
  return createElement(
    'div',
    { className: 'mx-auto max-w-5xl px-4 py-12' },
    createElement(
      'div',
      { className: 'rounded-2xl border border-slate-200 bg-white p-8 shadow-xs' },
      createElement('h1', { className: 'text-xl font-bold text-slate-900' }, 'Customer Dashboard'),
      createElement(
        'p',
        { className: 'mt-2 text-sm text-slate-600' },
        'Customer bookings, rescheduling, disputes, and reviews will appear here.',
      ),
    ),
  );
}
