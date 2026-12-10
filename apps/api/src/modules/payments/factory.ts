import { env } from '../../config/env.js';
import type { PaymentProvider, PaymentProviderName } from './provider.interface.js';
import { ManualTransferProvider } from './manual.adapter.js';
import { StripePaymentProvider } from './stripe.adapter.js';

/**
 * Returns the configured payment adapter. Kept at the module boundary so no
 * controller, service or worker needs to know which provider is active.
 */
export function getPaymentProvider(override?: PaymentProviderName): PaymentProvider {
  const configured = override ?? process.env.PAYMENT_PROVIDER ?? env.PAYMENT_PROVIDER;
  const name: PaymentProviderName =
    configured === 'stripe' || configured === 'manual' ? configured : env.PAYMENT_PROVIDER;
  return name === 'stripe' ? new StripePaymentProvider() : new ManualTransferProvider();
}
