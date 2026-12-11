import {
  BOOKING_STATUSES,
  DISPUTE_STATUSES,
  PAYMENT_PROVIDERS,
  USER_ROLES,
  WEBHOOK_STATUSES,
  disbursePayoutSchema,
  disputeWriteoffSchema,
  kycDecisionSchema,
  manualPaymentRejectSchema,
  resolveDisputeSchema,
} from '@handylink/shared';
import type { FastifyPluginAsync, preHandlerAsyncHookHandler } from 'fastify';
import { z } from 'zod';
import { requireAuth, requireRole } from '../../lib/auth-guard.js';
import { sha256Hex } from '../../lib/crypto.js';
import {
  approveManualPayment,
  disbursePayoutAsAdmin,
  eraseUserAsAdmin,
  exportPayoutsCsvAsAdmin,
  getAdminKpis,
  getAdminLedger,
  getAdminPayouts,
  getKycUrlAsAdmin,
  listAdminBookings,
  listAdminDisputes,
  listAdminUsers,
  listAdminWebhookEvents,
  listAuditLogs,
  listPendingKyc,
  rejectManualPayment,
  replayWebhookAsAdmin,
  resolveDisputeAsAdmin,
  reviewKycAsAdmin,
  writeoffDisputeAsAdmin,
} from './admin.service.js';

const adminGuards: preHandlerAsyncHookHandler[] = [requireAuth, requireRole('admin')];

const paginationFields = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
};

const listUsersQuerySchema = z.strictObject({
  ...paginationFields,
  role: z.enum(USER_ROLES).optional(),
  q: z.string().trim().min(1).max(200).optional(),
});

const listBookingsQuerySchema = z.strictObject({
  ...paginationFields,
  status: z.enum(BOOKING_STATUSES).optional(),
});

const listDisputesQuerySchema = z.strictObject({
  status: z.enum(DISPUTE_STATUSES).optional(),
});

const listWebhooksQuerySchema = z.strictObject({
  ...paginationFields,
  status: z.enum(WEBHOOK_STATUSES).optional(),
  provider: z.enum(PAYMENT_PROVIDERS).optional(),
});

const paginationQuerySchema = z.strictObject(paginationFields);
const idParamSchema = z.strictObject({ id: z.uuid() });
const providerIdParamSchema = z.strictObject({ providerId: z.uuid() });

/**
 * Admin Orchestration API. Mounted under `/api/v1/admin`.
 * Every endpoint requires a valid session and the `admin` role.
 */
export const adminRoutes: FastifyPluginAsync = async (app) => {
  app.get('/kpis', { preHandler: adminGuards }, async (req) =>
    getAdminKpis(req.authUser!.id, sha256Hex(req.ip)),
  );

  app.get('/users', { preHandler: adminGuards }, async (req) => {
    const query = listUsersQuerySchema.parse(req.query);
    return listAdminUsers(req.authUser!.id, sha256Hex(req.ip), query);
  });

  app.post('/users/:id/erase', { preHandler: adminGuards }, async (req) => {
    const { id } = idParamSchema.parse(req.params);
    return eraseUserAsAdmin(id, req.authUser!.id, sha256Hex(req.ip));
  });

  app.get('/kyc/pending', { preHandler: adminGuards }, async (req) =>
    listPendingKyc(req.authUser!.id, sha256Hex(req.ip)),
  );

  app.get('/kyc/:providerId/doc-url', { preHandler: adminGuards }, async (req) => {
    const { providerId } = providerIdParamSchema.parse(req.params);
    return getKycUrlAsAdmin(providerId, req.authUser!.id, sha256Hex(req.ip));
  });

  app.post('/kyc/:providerId/decision', { preHandler: adminGuards }, async (req) => {
    const { providerId } = providerIdParamSchema.parse(req.params);
    const input = kycDecisionSchema.parse(req.body);
    return reviewKycAsAdmin(providerId, req.authUser!.id, input, sha256Hex(req.ip));
  });

  app.get('/bookings', { preHandler: adminGuards }, async (req) => {
    const query = listBookingsQuerySchema.parse(req.query);
    return listAdminBookings(req.authUser!.id, sha256Hex(req.ip), query);
  });

  app.post(
    '/bookings/:id/approve-manual-payment',
    { preHandler: adminGuards },
    async (req) => {
      const { id } = idParamSchema.parse(req.params);
      return approveManualPayment(id, req.authUser!.id, sha256Hex(req.ip));
    },
  );

  app.post(
    '/bookings/:id/reject-manual-payment',
    { preHandler: adminGuards },
    async (req) => {
      const { id } = idParamSchema.parse(req.params);
      const input = manualPaymentRejectSchema.parse(req.body);
      return rejectManualPayment(id, req.authUser!.id, input.reason, sha256Hex(req.ip));
    },
  );

  app.get('/disputes', { preHandler: adminGuards }, async (req) => {
    const query = listDisputesQuerySchema.parse(req.query ?? {});
    return listAdminDisputes(req.authUser!.id, sha256Hex(req.ip), query.status);
  });

  app.post('/disputes/:id/resolve', { preHandler: adminGuards }, async (req) => {
    const { id } = idParamSchema.parse(req.params);
    const input = resolveDisputeSchema.parse(req.body);
    return resolveDisputeAsAdmin(id, req.authUser!.id, input, sha256Hex(req.ip));
  });

  app.post('/disputes/:id/write-off', { preHandler: adminGuards }, async (req) => {
    const { id } = idParamSchema.parse(req.params);
    const input = disputeWriteoffSchema.parse(req.body);
    return writeoffDisputeAsAdmin(id, req.authUser!.id, input, sha256Hex(req.ip));
  });

  app.get('/payouts', { preHandler: adminGuards }, async (req) =>
    getAdminPayouts(req.authUser!.id, sha256Hex(req.ip)),
  );

  app.post('/payouts/disburse', { preHandler: adminGuards }, async (req) => {
    const input = disbursePayoutSchema.parse(req.body);
    return disbursePayoutAsAdmin(req.authUser!.id, input, sha256Hex(req.ip));
  });

  app.post('/payouts/mark-paid', { preHandler: adminGuards }, async (req) => {
    const input = disbursePayoutSchema.parse(req.body);
    return disbursePayoutAsAdmin(req.authUser!.id, input, sha256Hex(req.ip));
  });

  app.get('/payouts/export.csv', { preHandler: adminGuards }, async (req, reply) => {
    const csv = await exportPayoutsCsvAsAdmin(req.authUser!.id, sha256Hex(req.ip));
    return reply
      .header('Content-Type', 'text/csv; charset=utf-8')
      .header('Content-Disposition', 'attachment; filename="admin-payouts-batch.csv"')
      .send(csv);
  });

  app.get('/ledger', { preHandler: adminGuards }, async (req) =>
    getAdminLedger(req.authUser!.id, sha256Hex(req.ip)),
  );

  app.get('/webhooks', { preHandler: adminGuards }, async (req) => {
    const query = listWebhooksQuerySchema.parse(req.query);
    return listAdminWebhookEvents(req.authUser!.id, sha256Hex(req.ip), query);
  });

  app.post('/webhooks/:id/replay', { preHandler: adminGuards }, async (req) => {
    const { id } = idParamSchema.parse(req.params);
    return replayWebhookAsAdmin(id, req.authUser!.id, sha256Hex(req.ip));
  });

  app.get('/audit-logs', { preHandler: adminGuards }, async (req) => {
    const query = paginationQuerySchema.parse(req.query);
    return listAuditLogs(req.authUser!.id, sha256Hex(req.ip), query);
  });
};
