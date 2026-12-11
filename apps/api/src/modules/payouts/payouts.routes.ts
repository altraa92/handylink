import type { FastifyInstance, FastifyPluginAsync, preHandlerAsyncHookHandler } from 'fastify';
import { requireAuth, requireRole } from '../../lib/auth-guard.js';
import { generateProviderStatementCsv, getProviderPayoutOverview } from './payouts.service.js';

const providerGuards: preHandlerAsyncHookHandler[] = [requireAuth, requireRole('provider')];

/** Provider-facing payout balance, history and CSV statement endpoints. */
export const payoutsRoutes: FastifyPluginAsync = async (app) => {
  const reg = (app as FastifyInstance & { _registeredModules?: Set<string> })._registeredModules;
  if (reg?.has('payouts')) return;
  reg?.add('payouts');

  app.get('/provider/payouts', { preHandler: providerGuards }, async (req) => {
    return getProviderPayoutOverview(req.authUser!.id);
  });

  app.get('/provider/payouts/statement.csv', { preHandler: providerGuards }, async (req, reply) => {
    const csv = await generateProviderStatementCsv(req.authUser!.id);
    return reply
      .header('Content-Type', 'text/csv; charset=utf-8')
      .header('Content-Disposition', 'attachment; filename="payout-statement.csv"')
      .send(csv);
  });
};
