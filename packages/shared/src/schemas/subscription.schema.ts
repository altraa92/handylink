import { z } from 'zod';

export const upgradeSubscriptionSchema = z.strictObject({
  plan: z.literal('pro'),
});
export type UpgradeSubscriptionInput = z.infer<typeof upgradeSubscriptionSchema>;

export const downgradeSubscriptionSchema = z.strictObject({
  plan: z.literal('free'),
});
export type DowngradeSubscriptionInput = z.infer<typeof downgradeSubscriptionSchema>;
