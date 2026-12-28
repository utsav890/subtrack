import { prisma } from '../config/prisma';

export interface AuditLogInput {
  actorId: string;
  actorName: string;
  action: string;
  entityType: string;
  entityId?: string | null;
  groupId?: string | null;
  before?: unknown;
  after?: unknown;
  metadata?: Record<string, unknown> | null;
}

/** Append an audit record. Audit rows are never updated or deleted. */
export async function logAudit(input: AuditLogInput, db: any = prisma) {
  if (!db.auditLog) return null;
  return db.auditLog.create({
    data: {
      actorId: input.actorId,
      actorName: input.actorName,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId ?? null,
      groupId: input.groupId ?? null,
      before: input.before === undefined ? undefined : JSON.parse(JSON.stringify(input.before)),
      after: input.after === undefined ? undefined : JSON.parse(JSON.stringify(input.after)),
      metadata: input.metadata ?? undefined,
    },
  });
}
