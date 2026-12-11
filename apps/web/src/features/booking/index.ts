import { createElement } from 'react';
import { Link, useParams } from 'react-router-dom';

export function BookingFlowPage() {
  const { id } = useParams<{ id: string }>();
  return createElement(
    'div',
    { className: 'mx-auto max-w-3xl px-4 py-12' },
    createElement(
      'div',
      { className: 'rounded-2xl border border-slate-200 bg-white p-8 shadow-xs' },
      createElement('h1', { className: 'text-xl font-bold text-slate-900' }, 'Booking Flow'),
      createElement(
        'p',
        { className: 'mt-2 text-sm text-slate-600' },
        `Booking checkout for service ${id ?? ''} will be available here.`,
      ),
      createElement(
        Link,
        { to: '/', className: 'mt-4 inline-block text-sm font-semibold text-indigo-600' },
        '← Back to Discovery',
      ),
    ),
  );
}

export function CheckoutReturnPage() {
  const { id } = useParams<{ id: string }>();
  return createElement(
    'div',
    { className: 'mx-auto max-w-3xl px-4 py-12' },
    createElement(
      'div',
      { className: 'rounded-2xl border border-slate-200 bg-white p-8 shadow-xs' },
      createElement('h1', { className: 'text-xl font-bold text-slate-900' }, 'Checkout Return'),
      createElement(
        'p',
        { className: 'mt-2 text-sm text-slate-600' },
        `Checkout status for booking ${id ?? ''} will be displayed here.`,
      ),
      createElement(
        Link,
        { to: '/customer', className: 'mt-4 inline-block text-sm font-semibold text-indigo-600' },
        'Go to Customer Dashboard →',
      ),
    ),
  );
}
