'use client';

import { ResponsiveOverlay, ResponsiveOverlayBody, ResponsiveOverlayContent, ResponsiveOverlayFooter, ResponsiveOverlayHeader, ResponsiveOverlayTitle, dialog } from '@repo/ui-composition';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger, Badge, Button, Card, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Switch } from '@repo/ui-core';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { IncomeEditor } from '@/previews/income/IncomeEditor';
import { createIncome, getIncomeDepositAccountName, getIncomeDepositAccounts, netIncome, type IncomeRecord } from '@/previews/income/income-model';
import { AiReviewActionGroups, AiReviewChanges, reviewRowClassName, type AiReviewAction } from '@/shared/AiReviewActionGroups';
import { BalanceReflectionDialog } from '@/shared/BalanceReflectionDialog';
import { MemberAvatar } from '@/shared/MemberAvatar';
import { TransactionMobileRow } from '@/shared/TransactionListLayout';
import { formatWon } from '@/shared/design-format';

type ReviewIssue = 'amount' | 'account' | 'payer' | 'duplicate' | 'kind';
type ReviewRow = { record: IncomeRecord; issues: ReviewIssue[]; excluded?: boolean; duplicate?: IncomeRecord; action?: AiReviewAction; original?: IncomeRecord };
const issueLabels: Record<ReviewIssue, string> = { amount: '금액 확인', account: '입금 계좌 확인', payer: '지급처 확인', duplicate: '중복 확인', kind: '소득 분류 확인' };
const formatLines = (lines: IncomeRecord['payments']) =>
  lines
    .filter((line) => Number(line.amount) !== 0)
    .map((line) => `${line.label || '항목'} ${formatWon(Number(line.amount))}`)
    .join(', ');

const exampleIncome = (id: string, title: string, amount: string): IncomeRecord => {
  const record = createIncome('2026-11', id);
  return {
    ...record,
    title,
    payer: '미리온테크',
    date: '2026-11-25',
    accountId: getIncomeDepositAccounts(record.owner)[0]?.id ?? '',
    payments: record.payments.map((line, index) => (index === 0 ? { ...line, amount } : line))
  };
};
const initialRows: ReviewRow[] = [
  { record: { ...exampleIncome('income-account', '11월 급여', '3200000'), accountId: '' }, issues: ['account'] },
  { record: { ...exampleIncome('income-amount', '상여금', '0'), payer: '' }, issues: ['amount', 'payer'] },
  {
    record: exampleIncome('income-duplicate', '급여', '3000000'),
    duplicate: exampleIncome('existing-income', '11월 급여', '3000000'),
    issues: ['duplicate']
  },
  { record: exampleIncome('income-kind', '추가 수입', '150000'), issues: ['kind'] },
  { record: exampleIncome('income-ready', '정기 급여', '2800000'), issues: [] },
  { record: exampleIncome('income-edit', '부수입', '250000'), issues: [], action: 'edit', original: exampleIncome('income-edit', '부수입', '200000') },
  { record: { ...exampleIncome('income-status', '성과급', '300000'), status: '입금 완료' }, issues: [], action: 'edit', original: exampleIncome('income-status', '성과급', '300000') },
  { record: exampleIncome('income-delete', '임시 입금', '50000'), issues: [], action: 'delete' }
];

export const AiIncomeReviewExample = ({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) => {
  const [rows, setRows] = useState(initialRows);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [duplicateDecision, setDuplicateDecision] = useState<'' | 'exclude' | 'include'>('');
  const [showStatusConfirm, setShowStatusConfirm] = useState(false);
  const router = useRouter();
  const editing = rows.find((row) => row.record.id === editingId);
  const needsReview = rows.filter((row) => !row.excluded && row.issues.length > 0);
  const ready = rows.filter((row) => !row.excluded && row.issues.length === 0);
  const excluded = rows.filter((row) => row.excluded);
  const statusItems = ready.flatMap((row) => {
    if (row.action !== 'edit' || !row.original || row.original.status === row.record.status) return [];
    const account = getIncomeDepositAccounts(row.record.owner).find((item) => item.id === row.record.accountId);
    return [
      {
        id: row.record.id,
        kind: 'status' as const,
        title: `${row.record.title} · ${row.original.status} → ${row.record.status}`,
        detail: account?.name ?? '계좌 미확인',
        amount: netIncome(row.record),
        amountLabel: '입금 금액',
        defaultChecked: false,
        unavailableReason: account && row.record.status === '입금 완료' ? undefined : '기존 잔액 반영 내역을 확인해 주세요.',
        preview: account && row.record.status === '입금 완료' ? { accountId: account.id, accountName: account.name, before: account.currentBalance, delta: netIncome(row.record) } : undefined
      }
    ];
  });

  const renderRows = (items: ReviewRow[]) => (
    <ul className="divide-y divide-border">
      {items.map((row) => {
        const { record, issues } = row;
        return (
          <li key={record.id} className={reviewRowClassName(row.action, row.excluded, issues.length > 0)}>
            <TransactionMobileRow
              buttonClassName="pb-1"
              onClick={() => {
                if (row.action === 'delete') {
                  void dialog.alert({ title: '삭제할 수입 내역', description: `${record.title} · ${formatWon(netIncome(record))} · ${record.payer}` });
                } else {
                  setDuplicateDecision('');
                  setEditingId(record.id);
                }
              }}
              date={<span className="text-xs font-medium text-muted-foreground tabular-nums">{record.date ? record.date.slice(5).replace('-', '.') : '날짜 미확인'}</span>}
              category={issues.includes('kind') ? <Badge variant="destructive">{issueLabels.kind}</Badge> : <span className="truncate text-xs font-medium text-muted-foreground">{record.kind}</span>}
              content={
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="flex flex-wrap items-center gap-1.5">
                    <strong className="text-sm">{record.title}</strong>
                  </span>
                  {issues.includes('payer') ? <Badge variant="destructive">{issueLabels.payer}</Badge> : <span className="truncate text-xs text-muted-foreground">{record.payer}</span>}
                </span>
              }
              amount={
                issues.includes('amount') ? (
                  <Badge variant="destructive">{issueLabels.amount}</Badge>
                ) : (
                  <strong className="shrink-0 text-sm font-extrabold text-income tabular-nums">{formatWon(netIncome(record))}</strong>
                )
              }
              metadata={
                <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                  <MemberAvatar name={record.owner} mode="icon-hover" size="xs" />
                  {issues.includes('account') ? (
                    <Badge variant="destructive">{issueLabels.account}</Badge>
                  ) : (
                    <span className="truncate">{getIncomeDepositAccountName(record.accountId) ?? '계좌 미확인'}</span>
                  )}
                </span>
              }
              status={<Badge variant={record.status === '입금 완료' ? 'positive' : 'wine'}>{record.status}</Badge>}
            />

            <div className="flex min-h-11 items-center justify-between gap-2 px-3.5">
              <div className="flex min-w-0 flex-wrap items-center gap-1">
                {row.action === 'edit' && row.original ? (
                  <AiReviewChanges
                    changes={[
                      { label: '내용', before: row.original.title, after: record.title },
                      { label: '실수령액', before: formatWon(netIncome(row.original)), after: formatWon(netIncome(record)) },
                      { label: '소득 분류', before: row.original.kind, after: record.kind },
                      { label: '지급처', before: row.original.payer, after: record.payer },
                      { label: '입금일', before: row.original.date, after: record.date },
                      { label: '입금 계좌', before: getIncomeDepositAccountName(row.original.accountId) ?? '', after: getIncomeDepositAccountName(record.accountId) ?? '' },
                      { label: '구성원', before: row.original.owner, after: record.owner },
                      { label: '상태', before: row.original.status, after: record.status },
                      { label: '지급 항목', before: formatLines(row.original.payments), after: formatLines(record.payments) },
                      { label: '공제 항목', before: formatLines(row.original.deductions), after: formatLines(record.deductions) }
                    ]}
                  />
                ) : null}
                {issues.includes('duplicate') ? <Badge variant="destructive">중복 확인</Badge> : null}
              </div>
              <Switch
                aria-label={`${record.title} 적용`}
                checked={!row.excluded}
                onCheckedChange={(checked) => setRows((prev) => prev.map((item) => (item.record.id === record.id ? { ...item, excluded: !checked } : item)))}
                label={row.excluded ? '적용 안 함' : '적용'}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );

  return (
    <>
      <ResponsiveOverlay open={open} onOpenChange={onOpenChange}>
        <ResponsiveOverlayContent size="lg" aria-describedby={undefined}>
          <ResponsiveOverlayHeader>
            <ResponsiveOverlayTitle>수입 내역 검토</ResponsiveOverlayTitle>
          </ResponsiveOverlayHeader>
          <ResponsiveOverlayBody>
            <p className="text-xs text-muted-foreground">AI에게 요청한 내용이 잘 반영되었는지 검토하고 저장해 주세요.</p>
            <Accordion key={needsReview.length ? 'needs-review' : 'ready'} type="multiple" defaultValue={[needsReview.length ? 'needs-review' : 'ready']}>
              {needsReview.length ? (
                <AccordionItem value="needs-review">
                  <AccordionTrigger>확인 필요 {needsReview.length}건</AccordionTrigger>
                  <AccordionContent>{<AiReviewActionGroups items={needsReview} renderRows={renderRows} />}</AccordionContent>
                </AccordionItem>
              ) : null}
              {ready.length ? (
                <AccordionItem value="ready">
                  <AccordionTrigger>준비 완료 {ready.length}건</AccordionTrigger>
                  <AccordionContent>{<AiReviewActionGroups items={ready} renderRows={renderRows} />}</AccordionContent>
                </AccordionItem>
              ) : null}
              {excluded.length ? (
                <AccordionItem value="excluded">
                  <AccordionTrigger>적용 안 함 {excluded.length}건</AccordionTrigger>
                  <AccordionContent>{<AiReviewActionGroups items={excluded} renderRows={renderRows} />}</AccordionContent>
                </AccordionItem>
              ) : null}
            </Accordion>
          </ResponsiveOverlayBody>
          <ResponsiveOverlayFooter>
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              닫기
            </Button>
            <Button disabled={needsReview.length > 0 || !ready.length} onClick={() => (statusItems.length ? setShowStatusConfirm(true) : onOpenChange(false))}>
              저장
            </Button>
          </ResponsiveOverlayFooter>
        </ResponsiveOverlayContent>
      </ResponsiveOverlay>
      {showStatusConfirm ? (
        <BalanceReflectionDialog
          items={statusItems}
          onClose={() => setShowStatusConfirm(false)}
          onConfirm={() => {
            setShowStatusConfirm(false);
            onOpenChange(false);
          }}
        />
      ) : null}
      {editing ? (
        <IncomeEditor
          key={editing.record.id}
          record={editing.record}
          existing
          initialFieldErrors={editing.issues.some((issue) => issue !== 'duplicate' && issue !== 'kind')}
          requireKindReview={editing.issues.includes('kind')}
          reviewContent={
            editing.issues.includes('duplicate') && editing.duplicate ? (
              <Card>
                <p className="text-sm font-semibold">중복 의심 기존 내역</p>
                <div className="text-sm text-muted-foreground">
                  <p className="font-semibold text-foreground">
                    {editing.duplicate.title} · {formatWon(netIncome(editing.duplicate))}
                  </p>
                  <p>
                    {editing.duplicate.date} · {editing.duplicate.kind} · {editing.duplicate.payer} · {getIncomeDepositAccountName(editing.duplicate.accountId)}
                  </p>
                </div>
                <div className="flex flex-col gap-1.5">
                  <span className="text-xs font-semibold">중복 내역이 맞는지 확인해 주세요</span>
                  <Select
                    value={duplicateDecision}
                    onValueChange={(value) => {
                      if (value === 'exclude' || value === 'include') setDuplicateDecision(value);
                    }}
                  >
                    <SelectTrigger aria-label="중복 내역 여부" invalid={!duplicateDecision}>
                      <SelectValue placeholder="선택해 주세요" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="exclude">중복 내역이에요. 추가하지 않을래요.</SelectItem>
                      <SelectItem value="include">중복 내역이 아니에요. 추가할게요.</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </Card>
            ) : undefined
          }
          duplicateReview={
            editing.issues.includes('duplicate')
              ? {
                  decision: duplicateDecision,
                  onExclude: () => {
                    setRows((prev) => prev.map((item) => (item.record.id === editing.record.id ? { ...item, excluded: true } : item)));
                    setEditingId(null);
                  }
                }
              : undefined
          }
          onClose={() => setEditingId(null)}
          onSave={(record) => {
            setRows((prev) =>
              prev.map((item) => (item.record.id === record.id ? { ...item, record, issues: item.issues.filter((issue) => issue === 'duplicate' && duplicateDecision !== 'include') } : item))
            );
            setEditingId(null);
          }}
          onViewAssets={() => {
            setEditingId(null);
            onOpenChange(false);
            router.push('/preview/assets');
          }}
        />
      ) : null}
    </>
  );
};
