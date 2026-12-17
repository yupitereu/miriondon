import { createHmac } from 'node:crypto';

import { ConflictException } from '@nestjs/common';

import type { ConfirmTransactionsInput, FundConfirmationDto, TransitionFundStatusInput } from './funds.dto';

type Entry = Omit<FundConfirmationDto, 'token' | 'preparationCount' | 'pendingCount'> & { status: string; id: string; version: string; cardId?: string };
export function groupConfirmations(entries: Entry[], today: string, key: Buffer) {
  const groups = new Map<string, Entry[]>();
  for (const entry of entries) {
    if (entry.date >= today) continue;
    const id = entry.cardId ? [entry.cardId, entry.date, entry.accountId].join(':') : entry.kind + entry.id;
    const group = groups.get(id) ?? [];
    group.push(entry);
    groups.set(id, group);
  }
  return [...groups.values()]
    .map((rows) => {
      rows.sort((a, b) => a.id.localeCompare(b.id));
      const { kind, accountId, date, title } = rows[0]!;
      // 카드 청구 묶음의 구성이나 금액이 바뀌어도 이전 확인 요청은 거부한다.
      const token = createHmac('sha256', key).update(JSON.stringify(rows)).digest('hex');
      const amount = rows.reduce((total, row) => total + BigInt(row.amount), BigInt(0)).toString();
      const preparationCount = rows.filter((row) => row.status === 'needs_preparation').length;
      return { item: { token, kind, accountId, date, title, amount, preparationCount, pendingCount: rows.length - preparationCount }, rows };
    })
    .sort((a, b) => b.item.date.localeCompare(a.item.date));
}

export function resolveConfirmation(groups: ReturnType<typeof groupConfirmations>, request: ConfirmTransactionsInput) {
  const tokens = new Set(request.tokens);
  const selected = groups.filter((group) => tokens.has(group.item.token));
  const versions = new Map(request.accounts.map((account) => [account.id, account.version]));
  if (selected.length !== request.tokens.length || versions.size !== request.accounts.length) throw new ConflictException('입출금 내역이 변경되었어요. 다시 확인해 주세요.');
  const input: TransitionFundStatusInput = { targetStatus: 'paid', items: [], balanceReflections: [] };
  const deposits: Entry[] = [];
  for (const { item, rows } of selected) {
    if (item.kind === 'income') deposits.push(...rows);
    else input.items.push(...rows.map((row) => ({ occurrenceId: row.id, version: row.version })));
    const accountVersion = versions.get(item.accountId);
    if (accountVersion) input.balanceReflections!.push({ accountId: item.accountId, accountVersion, delta: (BigInt(item.amount) * (item.kind === 'income' ? BigInt(1) : BigInt(-1))).toString() });
  }
  return { input, deposits };
}
