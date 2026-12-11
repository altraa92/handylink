import { createElement } from 'react';

export function AdminPanelPage() {
  return createElement(
    'div',
    { className: 'mx-auto max-w-5xl px-4 py-12' },
    createElement(
      'div',
      { className: 'rounded-2xl border border-slate-200 bg-white p-8 shadow-xs' },
      createElement('h1', { className: 'text-xl font-bold text-slate-900' }, 'Admin Console'),
      createElement(
        'p',
        { className: 'mt-2 text-sm text-slate-600' },
        'Admin KYC queue, manual payments, disputes, payouts, ledger verification, webhooks, and audit logs will appear here.',
      ),
    ),
  );
}
