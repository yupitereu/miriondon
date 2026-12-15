import { randomUUID } from 'node:crypto';

import { ServiceUnavailableException } from '@nestjs/common';
import { and, desc, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';

import type { DatabaseService } from './database.service';
import { deletionOutbox } from './schema';

type Tx = Parameters<Parameters<DatabaseService['orm']['transaction']>[0]>[0];
type Event = typeof deletionOutbox.$inferSelect;
export const journalConfigured = () => Boolean(process.env.DELETION_JOURNAL_URL || process.env.DELETION_JOURNAL_KEY || process.env.LEDGER_PURGE_ENABLED === 'true');
async function journal(event: Event, phase: 'pending' | 'committed', previous?: string) {
  const key = process.env.DELETION_JOURNAL_KEY;
  const url = process.env.DELETION_JOURNAL_URL;
  const targetEnvironment = process.env.DELETION_JOURNAL_TARGET;
  if (!key || !url?.startsWith('https://') || !['prd', 'dev', 'loc'].includes(targetEnvironment ?? '')) throw new ServiceUnavailableException('삭제 사건 저장소 설정 필요');
  const response = await fetch(new URL('/rest/v1/rpc/record_deletion', url), {
    method: 'POST',
    redirect: 'error',
    headers: { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      target_environment: targetEnvironment,
      target: event.targetId,
      kind: event.targetKind,
      action_name: event.eventKind,
      event_id: event.id,
      at_time: event.requestedAt.toISOString(),
      phase,
      previous: previous ?? null
    }),
    signal: AbortSignal.timeout(5000)
  });
  if (!response.ok) throw new ServiceUnavailableException('삭제 사건 대조 실패');
  return BigInt(
    z
      .number()
      .int()
      .positive()
      .parse(await response.json())
  );
}
export async function stageDeletion(tx: Tx, targetId: string, eventKind: 'ledger_delete_requested' | 'ledger_purged' | 'account_withdrawal' | 'recovery_revoked', requestedAt: Date, deletedAt?: Date) {
  const targetKind = eventKind === 'account_withdrawal' ? 'account' : 'ledger';
  const [last] = await tx
    .select()
    .from(deletionOutbox)
    .where(and(eq(deletionOutbox.targetId, targetId), eq(deletionOutbox.targetKind, targetKind)))
    .orderBy(desc(deletionOutbox.targetSeq))
    .limit(1);
  if (last && !last.deliveredAt) throw new ServiceUnavailableException('이전 삭제 사건 확인 필요');
  if (eventKind === 'ledger_purged') {
    const [request] = await tx
      .select()
      .from(deletionOutbox)
      .where(and(eq(deletionOutbox.targetId, targetId), eq(deletionOutbox.eventKind, 'ledger_delete_requested')))
      .orderBy(desc(deletionOutbox.targetSeq))
      .limit(1);
    if (!request?.deliveredAt || request.requestedAt.getTime() !== deletedAt?.getTime() || !last || !['ledger_delete_requested', 'recovery_revoked'].includes(last.eventKind))
      throw new ServiceUnavailableException('삭제 요청 불일치');
  }
  const event: Event = { id: randomUUID(), targetKind, targetId, eventKind, requestedAt, deliveredAt: null, idempotencyKey: randomUUID(), targetSeq: (last?.targetSeq ?? 0n) + 1n };
  if ((await journal(event, 'pending', last?.id)) !== event.targetSeq) throw new ServiceUnavailableException('삭제 사건 순서 불일치');
  await tx.insert(deletionOutbox).values(event);
  return event;
}
export async function commitDeletion(db: DatabaseService, event: Event) {
  if ((await journal(event, 'committed')) !== event.targetSeq) throw new ServiceUnavailableException();
  await db.orm
    .update(deletionOutbox)
    .set({ deliveredAt: new Date() })
    .where(and(eq(deletionOutbox.id, event.id), isNull(deletionOutbox.deliveredAt)));
}
