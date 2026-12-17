import type { PeriodMonthValue } from '@repo/ui-composition';
import { Badge, Card, CardContent, CardHeader, CardTitle, cn } from '@repo/ui-core';
import { ChevronDown, Landmark } from 'lucide-react';

import { useDesignAssets } from '@/previews/assets/asset-state';
import { isBillDueDatePassed, type CardBill, type MonthlyCard } from '@/previews/settlement/monthly-card-data';
import { formatWon } from '@/shared/design-format';
import { useActiveLedgerId } from '@/shared/design-ledger-settings';
import { formatYearMonth } from '@/shared/expense-form/expense-form-model';

type AccountPaymentEntry = { id: string; name: string; amount: number; date: string; kind: 'card' | 'transfer' };

const SCHEDULED_ACCOUNT_TRANSFERS: ReadonlyArray<{
  id: string;
  accountId: string;
  name: string;
  day: number;
  amount: number;
}> = [
  {
    id: 'transfer-insurance',
    accountId: 'asset-jieun-shinhan-card',
    name: '실손보험료',
    day: 27,
    amount: 85000
  }
];

/** 전월 미납액과 선택한 월의 남은 납부액을 합쳐 자산현황 시안의 현재 잔액과 비교한다. */
export const MonthlyCardAccountPayments = ({ cards, period, selectedOwners }: { cards: MonthlyCard[]; period: PeriodMonthValue; selectedOwners: ReadonlySet<string> | null }) => {
  const ledgerId = useActiveLedgerId();
  const assets = useDesignAssets(ledgerId);
  const assetsById = new Map(assets.map((asset) => [asset.id, asset]));
  const periodKey = formatYearMonth(period);
  const isDemoPreviewMonth = periodKey === '2026.11';
  const isBillPassedForPreview = (bill: CardBill) => {
    if (isDemoPreviewMonth) {
      const day = Number(bill.date.split('.')[1]);
      return Number.isFinite(day) && day < 24;
    }
    return isBillDueDatePassed(period, bill);
  };
  const accounts = new Map<string, AccountPaymentEntry[]>();

  for (const card of cards) {
    const account = assetsById.get(card.paymentAccountId);
    if (selectedOwners && (!account || !selectedOwners.has(account.owner))) continue;
    const bill = card.bills[periodKey];
    if (!bill || bill.amount <= 0 || isBillPassedForPreview(bill)) continue;
    const entries = accounts.get(card.paymentAccountId) ?? [];
    entries.push({ id: card.id, name: card.name, amount: bill.amount, date: bill.date, kind: 'card' });
    accounts.set(card.paymentAccountId, entries);
  }

  for (const transfer of SCHEDULED_ACCOUNT_TRANSFERS) {
    const account = assetsById.get(transfer.accountId);
    if (selectedOwners && (!account || !selectedOwners.has(account.owner))) continue;
    const dateStr = `${String(period.month).padStart(2, '0')}.${String(transfer.day).padStart(2, '0')}`;
    const pseudoBill: CardBill = { amount: transfer.amount, date: dateStr, usagePeriod: '' };
    if (isBillPassedForPreview(pseudoBill)) continue;
    const entries = accounts.get(transfer.accountId) ?? [];
    entries.push({ id: transfer.id, name: transfer.name, amount: transfer.amount, date: dateStr, kind: 'transfer' });
    accounts.set(transfer.accountId, entries);
  }

  if (accounts.size === 0) return null;

  const accountItems = [...accounts].map(([accountId, entries]) => {
    const account = assetsById.get(accountId);
    const currentTotal = entries.reduce((total, entry) => total + entry.amount, 0);
    const previousMonthEntries: AccountPaymentEntry[] =
      isDemoPreviewMonth && accountId === 'asset-jieun-shinhan-card' ? [{ id: 'previous-insurance', name: '실손보험료', amount: 85000, date: '10.27', kind: 'transfer' }] : [];
    const previousMonthUnpaid = previousMonthEntries.reduce((total, entry) => total + entry.amount, 0);
    const requiredAmount = currentTotal + previousMonthUnpaid;
    const shortfall = account ? Math.max(0, requiredAmount - account.currentBalance) : 0;
    return { accountId, account, entries, previousMonthEntries, previousMonthUnpaid, currentTotal, requiredAmount, shortfall };
  });

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle>{period.month}월 계좌별 납부 예정 금액</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-1 items-start gap-2.5 md:grid-cols-2">
          {accountItems.map(({ accountId, account, entries, previousMonthEntries, previousMonthUnpaid, currentTotal, requiredAmount, shortfall }) => {
            const isSufficient = Boolean(account && requiredAmount > 0 && shortfall === 0);
            return (
              <details
                key={accountId}
                className={cn('group/account overflow-hidden rounded-xl border transition-colors', shortfall > 0 ? 'border-destructive/40 bg-destructive-tint/20' : 'border-border bg-background/60')}
              >
                <summary className="flex min-h-11 cursor-pointer list-none flex-col gap-2.5 p-3.5 [&::-webkit-details-marker]:hidden">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className={cn('inline-flex size-7 shrink-0 items-center justify-center rounded-lg', shortfall > 0 ? 'bg-destructive-tint text-destructive' : 'bg-primary-tint text-primary')}
                      >
                        <Landmark aria-hidden="true" className="size-3.5" />
                      </span>
                      <p className="truncate text-sm font-bold text-foreground">{account?.name ?? '결제 계좌 미지정'}</p>
                      {shortfall > 0 ? (
                        <Badge size="sm" variant="destructive" className="shrink-0 font-bold tabular-nums">
                          {formatWon(shortfall)} 부족
                        </Badge>
                      ) : isSufficient ? (
                        <Badge size="sm" variant="positive" className="shrink-0 font-bold">
                          충분
                        </Badge>
                      ) : null}
                    </div>
                    <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground transition-transform group-open/account:rotate-180" />
                  </div>

                  <dl className="flex flex-col gap-1.5 text-xs tabular-nums">
                    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                      <dt className="font-medium whitespace-nowrap text-foreground">현재 잔액 </dt>
                      <dd className="ml-auto text-sm font-bold whitespace-nowrap text-foreground">{account ? formatWon(account.currentBalance) : '미확인'}</dd>
                    </div>
                    <div className="flex items-baseline justify-between gap-2">
                      <dt className="font-semibold text-foreground">{previousMonthUnpaid > 0 ? '납부 예정 총액' : `${period.month}월 납부 예정액`}</dt>
                      <dd className={cn('text-sm font-extrabold whitespace-nowrap', shortfall > 0 ? 'text-destructive' : 'text-primary')}>{formatWon(requiredAmount)}</dd>
                    </div>
                    {previousMonthUnpaid > 0 ? (
                      <>
                        <div className="flex items-baseline justify-between gap-2 pl-2 text-muted-foreground">
                          <dt>전월 미납액</dt>
                          <dd>{formatWon(previousMonthUnpaid)}</dd>
                        </div>
                        <div className="flex items-baseline justify-between gap-2 pl-2 text-muted-foreground">
                          <dt>{period.month}월 납부 예정액</dt>
                          <dd>{formatWon(currentTotal)}</dd>
                        </div>
                      </>
                    ) : null}
                  </dl>
                </summary>
                <div className="border-t border-border bg-card px-3.5 py-2.5">
                  <ul className="divide-y divide-border/70" aria-label={previousMonthUnpaid > 0 ? `전월 미납 및 ${period.month}월 출금 예정 내역` : `${period.month}월 출금 예정 내역`}>
                    {[...previousMonthEntries, ...entries].map((entry, index) => (
                      <li key={entry.id} className="flex flex-col gap-0.5 py-2 first:pt-0.5 last:pb-0.5">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="min-w-0 truncate text-xs font-semibold text-foreground">{entry.name}</span>
                          <span className="shrink-0 text-xs font-bold whitespace-nowrap text-foreground tabular-nums">{formatWon(entry.amount)}</span>
                        </div>
                        <span className="text-[11px] text-muted-foreground tabular-nums">
                          {index < previousMonthEntries.length ? '전월 미납 · ' : ''}
                          {entry.date} · {entry.kind === 'card' ? '카드' : '자동이체'}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </details>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
};
