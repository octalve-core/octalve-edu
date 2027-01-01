import { NotificationChannel, NotificationDispatchStatus, type Prisma } from "@prisma/client";
import { forTenant, type Tx } from "../tenant/for-tenant";
import { trustedTenantId } from "../tenant/verified-tenant";

export interface EnqueueDispatchParams {
  tenantId: string;
  channel: NotificationChannel;
  recipientAddress: string;
  recipientUserId?: string | null;
  templateId?: string | null;
  /// Not stored and not used by the cron drain (the row carries the rendered subject and body); kept so that callers and a future queue worker (option B of task 0054) need not change.
  templateCode?: string;
  subject?: string | null;
  body: string;
  metadata?: Record<string, unknown> | null;
  /// Not used: rows are taken oldest first. Kept for the same reason as `templateCode`.
  priority?: number; // 1 = High, 5 = Normal, 10 = Low
}

export interface EnqueueDispatchResult {
  dispatchId: string;
  /// Always undefined now: there is no queue job, the row is the queue (task 0057). Kept so that callers need not change.
  jobId?: string;
  status: NotificationDispatchStatus;
}

/// The queued row a message becomes.
const rowOf = (params: EnqueueDispatchParams): Prisma.NotificationDispatchCreateManyInput => ({
  tenantId: params.tenantId,
  channel: params.channel,
  recipientAddress: params.recipientAddress,
  recipientUserId: params.recipientUserId || null,
  templateId: params.templateId || null,
  subject: params.subject || null,
  body: params.body,
  metadata: params.metadata ? JSON.parse(JSON.stringify(params.metadata)) : undefined,
  status: NotificationDispatchStatus.QUEUED,
});

/**
 * Persists a NotificationDispatch row in QUEUED status, and nothing else: the row IS the queue (task 0057). A scheduler calls GET /api/v1/cron/dispatch-notifications, which takes the due rows and
 * sends them (lib/queue/dispatch-drain.ts). It used to push a BullMQ job to Redis as well; nothing took that job off, and where no Redis was reachable the push threw AFTER the row was written, so a
 * broadcast failed half-way with some messages queued. The BullMQ definitions and the worker stay in the tree for option B (a worker host); this function does not use them.
 * Uses forTenant to respect multi-tenant RLS.
 * `within` is the school's transaction of the change the message is about: the row then exists only if that change is kept. Without it the row is written in a transaction of its own.
 */
export async function enqueueNotificationDispatch(params: EnqueueDispatchParams, within?: Tx): Promise<EnqueueDispatchResult> {
  // Create the dispatch row under tenant context
  const write = (tx: Tx) => tx.notificationDispatch.create({ data: rowOf(params) });
  const dispatch = within ? await write(within) : await forTenant(trustedTenantId(params.tenantId)).transaction(write);

  return {
    dispatchId: dispatch.id,
    status: dispatch.status,
  };
}

/**
 * Queues the messages of one school together: all of them or none, and in the same few statements for a whole school as for one class (task 0106). `within` as above.
 */
export async function enqueueBulkNotificationDispatches(dispatches: EnqueueDispatchParams[], within?: Tx): Promise<{ count: number }> {
  if (dispatches.length === 0) return { count: 0 };
  const write = (tx: Tx) => tx.notificationDispatch.createMany({ data: dispatches.map(rowOf) });
  const { count } = within ? await write(within) : await forTenant(trustedTenantId(dispatches[0].tenantId)).transaction(write);
  return { count };
}
