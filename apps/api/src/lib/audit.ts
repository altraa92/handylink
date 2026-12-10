import type { Db, Tx } from '../db/index.js';
import { auditLogs } from '../db/schema/system.js';

export type DbExecutor = Db | Tx;

export interface AuditLogInput {
  actorUserId?: string | null;
  action: string;
  targetType: string;
  targetId?: string | null;
  metadata?: Record<string, unknown>;
  ipHash?: string | null;
}

/** Appends an immutable entry to the audit_logs table using either db or a transaction. */
export async function writeAuditLog(
  executor: DbExecutor,
  input: AuditLogInput,
): Promise<void> {
  await executor.insert(auditLogs).values({
    actorUserId: input.actorUserId ?? null,
    action: input.action,
    targetType: input.targetType,
    targetId: input.targetId ?? null,
    metadataJson: input.metadata ?? {},
    ipHash: input.ipHash ?? null,
  });
}
