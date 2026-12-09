'use client';

import { Badge, Button, Card, CardContent, CardHeader, CardTitle } from '@repo/ui-core';
import { ChevronDown } from 'lucide-react';
import Link from 'next/link';

import { settlementIncomeNet, type SettlementIncomeEntry, type SettlementMember } from '../../model/monthly-settlement-data';

import { MemberAvatar } from '@/entities/ledger';
import { formatSignedWon, formatWon } from '@/shared/lib';

const tableWon = (amount: number) => formatWon(amount).replace(/원$/, '');
const cellWon = (value: number | null) => (value === null ? '—' : tableWon(value));

const IncomeDetails = ({ records }: { records: SettlementIncomeEntry[] }) => (
  <div className="grid gap-4 text-left text-sm tabular-nums sm:grid-cols-2 md:text-xs">
    {(['payments', 'deductions'] as const).map((field) => {
      const sums = new Map<string, number>();
      records.forEach((record) => record[field].forEach((entry) => sums.set(entry.name, (sums.get(entry.name) ?? 0) + entry.amount)));
      const total = sums.size ? [...sums.values()].reduce((sum, value) => sum + value, 0) : null;
      return (
        <div key={field}>
          <div className="mb-2 flex justify-between gap-3 border-b border-border pb-2 font-semibold">
            <span>{field === 'payments' ? '지급' : '공제'}</span>
            <span>{cellWon(total)}</span>
          </div>
          {sums.size ? (
            <dl className="space-y-2">
              {[...sums].map(([name, value]) => (
                <div key={name} className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">{name}</dt>
                  <dd>{cellWon(value)}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="text-muted-foreground">—</p>
          )}
        </div>
      );
    })}
  </div>
);

export const MonthlyIncomeSection = ({
  members,
  filteredMonthIncomes,
  filteredIncomeTotal,
  incomeMonthDiff,
  previousMonthNumber
}: {
  members: SettlementMember[];
  filteredMonthIncomes: SettlementIncomeEntry[];
  filteredIncomeTotal: number;
  incomeMonthDiff: number | null;
  previousMonthNumber: number;
}) => {
  const memberNameById = new Map(members.map((m) => [m.id, m.name]));
  const incomeOwners = [...new Set(filteredMonthIncomes.map((income) => income.ownerMemberId))];
  const totalPayments = filteredMonthIncomes.flatMap((income) => income.payments);
  const totalDeductions = filteredMonthIncomes.flatMap((income) => income.deductions);
  const totalPaymentAmount = totalPayments.reduce((sum, item) => sum + item.amount, 0);
  const totalDeductionAmount = totalDeductions.reduce((sum, item) => sum + item.amount, 0);
  const deductionRate = totalPaymentAmount > 0 ? Math.round((totalDeductionAmount / totalPaymentAmount) * 100) : null;
  const netIncomeRate = deductionRate !== null ? Math.max(0, 100 - deductionRate) : null;

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle>수입 · 공제</CardTitle>
      </CardHeader>
      <CardContent>
        {filteredMonthIncomes.length ? (
          <div>
            <div>
              {deductionRate !== null && netIncomeRate !== null ? (
                <div className="mb-3.5 border-b border-border pb-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs tabular-nums">
                    <span className="font-semibold text-muted-foreground">지급액 대비 실수령 · 공제</span>
                    {incomeMonthDiff !== null ? (
                      <Badge size="sm" variant={incomeMonthDiff < 0 ? 'expense' : 'income'} className="font-bold tabular-nums">
                        {incomeMonthDiff === 0 ? `${previousMonthNumber}월과 동일` : `${previousMonthNumber}월 대비 ${formatSignedWon(incomeMonthDiff)}`}
                      </Badge>
                    ) : null}
                  </div>
                  <div className="mt-2.5 flex h-2.5 w-full overflow-hidden rounded-full bg-muted">
                    <div title={`실수령 ${netIncomeRate}%`} className="h-full bg-income first:rounded-l-full last:rounded-r-full" style={{ width: `${netIncomeRate}%` }} />
                    {deductionRate > 0 ? (
                      <div title={`공제 ${deductionRate}%`} className="h-full bg-muted-foreground/45 first:rounded-l-full last:rounded-r-full" style={{ width: `${deductionRate}%` }} />
                    ) : null}
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground tabular-nums">
                    <span className="inline-flex items-center gap-1">
                      <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-income" />
                      <span>
                        실수령 <strong className="font-semibold text-foreground">{netIncomeRate}%</strong>
                      </span>
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-muted-foreground/45" />
                      <span>
                        공제 <strong className="font-semibold text-foreground">{deductionRate}%</strong>
                      </span>
                    </span>
                  </div>
                </div>
              ) : null}
              <div className="flex items-baseline justify-between gap-2 tabular-nums">
                <span className="text-sm font-bold text-foreground">수입 합계</span>
                <span className="text-lg font-extrabold text-income">{tableWon(filteredIncomeTotal)}</span>
              </div>
              <dl className="mt-3 space-y-1.5 text-sm tabular-nums">
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">지급액</dt>
                  <dd className="font-semibold">{totalPayments.length ? tableWon(totalPaymentAmount) : '—'}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">공제액</dt>
                  <dd className="font-semibold">{totalDeductions.length ? tableWon(totalDeductionAmount) : '—'}</dd>
                </div>
              </dl>
              <details className="group/total mt-3 border-t border-border">
                <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 text-sm font-semibold text-primary [&::-webkit-details-marker]:hidden">
                  <span>지급 · 공제 내역</span>
                  <ChevronDown aria-hidden="true" className="size-4 shrink-0 group-open/total:rotate-180" />
                </summary>
                <div className="pb-1">
                  <IncomeDetails records={filteredMonthIncomes} />
                </div>
              </details>
            </div>
            <details className="group/members border-t border-border">
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 text-sm font-semibold text-primary [&::-webkit-details-marker]:hidden">
                <span>구성원별 내역</span>
                <ChevronDown aria-hidden="true" className="size-4 shrink-0 group-open/members:rotate-180" />
              </summary>
              <div className="space-y-2">
                {incomeOwners.map((ownerId) => {
                  const ownerRecords = filteredMonthIncomes.filter((income) => income.ownerMemberId === ownerId);
                  const kinds = [...new Set(ownerRecords.map((income) => income.kind))];
                  return (
                    <details key={ownerId} className="group/owner overflow-hidden rounded-md border border-border bg-background">
                      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 py-2 text-sm font-bold tabular-nums [&::-webkit-details-marker]:hidden">
                        <MemberAvatar name={memberNameById.get(ownerId) ?? '구성원'} size="sm" />
                        <span className="ml-auto text-income">{tableWon(ownerRecords.reduce((total, income) => total + settlementIncomeNet(income), 0))}</span>
                        <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground group-open/owner:rotate-180" />
                      </summary>
                      <div className="divide-y divide-border border-t border-border">
                        {kinds.map((kind) => {
                          const records = ownerRecords.filter((income) => income.kind === kind);
                          return (
                            <div key={kind} className="px-3 py-3">
                              <div className="mb-3 flex items-center justify-between gap-3 text-sm font-semibold tabular-nums">
                                <span>{kind}</span>
                                <span className="text-income">{tableWon(records.reduce((total, income) => total + settlementIncomeNet(income), 0))}</span>
                              </div>
                              <IncomeDetails records={records} />
                            </div>
                          );
                        })}
                      </div>
                    </details>
                  );
                })}
              </div>
            </details>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-muted-foreground">등록된 수입이 없어요.</p>
            <Button asChild type="button" variant="outline" size="sm">
              <Link href="/income">수입 등록</Link>
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
};
