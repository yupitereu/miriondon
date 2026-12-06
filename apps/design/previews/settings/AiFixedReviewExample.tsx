'use client';

import { ResponsiveOverlay, ResponsiveOverlayBody, ResponsiveOverlayContent, ResponsiveOverlayFooter, ResponsiveOverlayHeader, ResponsiveOverlayTitle } from '@repo/ui-composition';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger, Badge, Button, NoticeBox, Switch } from '@repo/ui-core';
import { ChevronRight } from 'lucide-react';
import { useState } from 'react';

import { sumIncomeLines } from '@/previews/income/income-model';
import { SettingsFixedTab } from '@/previews/settings/SettingsFixedTab';
import {
  INITIAL_FIXED_EXPENSES,
  INITIAL_FIXED_INCOMES,
  INITIAL_LEDGER_ASSETS,
  INITIAL_LEDGER_CARDS,
  INITIAL_LEDGER_CATEGORIES,
  type FixedExpenseRuleRecord,
  type FixedIncomeRuleRecord
} from '@/previews/settings/settings-model';
import { AiReviewActionGroups, AiReviewChanges, reviewRowClassName, type AiReviewAction } from '@/shared/AiReviewActionGroups';
import { MemberAvatar } from '@/shared/MemberAvatar';
import { formatWon } from '@/shared/design-format';

type FixedRule = FixedIncomeRuleRecord | FixedExpenseRuleRecord;
type FixedRow = { rule: FixedRule; action: 'add' | 'edit' | 'delete'; original?: FixedRule; excluded?: boolean; applyNow?: boolean };
const labels: Partial<Record<AiReviewAction, string>> = { add: '신규 고정 내역 추가', edit: '기존 고정 내역 수정', delete: '기존 고정 내역 삭제' };
const incomeAmount = (rule: FixedIncomeRuleRecord) => sumIncomeLines(rule.payments) - sumIncomeLines(rule.deductions);

const createRows = (kind: 'income' | 'expense'): FixedRow[] => {
  if (kind === 'income') {
    const [first, second] = INITIAL_FIXED_INCOMES;
    if (!first || !second) return [];
    return [
      { rule: { ...first, id: 'ai-fixed-inc-new', title: '정기 강의료', accountId: '', day: 20 }, action: 'add', applyNow: false },
      { rule: { ...first, id: 'ai-fixed-inc-ready', title: '정기 급여', day: 15 }, action: 'add', applyNow: false },
      { rule: { ...first, day: 12 }, original: first, action: 'edit' },
      { rule: second, action: 'delete' }
    ];
  }
  const [first, second] = INITIAL_FIXED_EXPENSES;
  if (!first || !second) return [];
  return [
    { rule: { ...first, id: 'ai-fixed-exp-new', title: '정기 구독료', categoryId: '', approvedAmount: 30000 }, action: 'add', applyNow: false },
    { rule: { ...second, id: 'ai-fixed-exp-ready', title: '음악 구독', approvedAmount: 12000, discountAmount: 0 }, action: 'add', applyNow: false },
    { rule: { ...first, approvedAmount: 600000 }, original: first, action: 'edit' },
    { rule: second, action: 'delete' }
  ];
};

export const AiFixedReviewExample = ({ open, onOpenChange, kind }: { open: boolean; onOpenChange: (open: boolean) => void; kind: 'income' | 'expense' }) => {
  const [rows, setRows] = useState(() => createRows(kind));
  const [editingId, setEditingId] = useState<string | null>(null);
  const editing = rows.find((row) => row.rule.id === editingId);
  const issuesFor = (rule: FixedRule) => {
    const issues: string[] = [];
    if (!rule.title.trim()) issues.push('내용 확인');
    if (!rule.day || rule.day > 31) issues.push('예정일 확인');
    if ('payments' in rule) {
      if (!rule.accountId) issues.push('입금 계좌 확인');
      if (incomeAmount(rule) <= 0) issues.push('금액 확인');
    } else {
      if (!rule.categoryId) issues.push('분류 확인');
      if (!rule.paymentTargetId) issues.push('결제 수단 확인');
      if (rule.approvedAmount <= 0) issues.push('금액 확인');
    }
    return issues;
  };
  const needsReview = rows.filter((row) => !row.excluded && issuesFor(row.rule).length);
  const ready = rows.filter((row) => !row.excluded && !issuesFor(row.rule).length);
  const excluded = rows.filter((row) => row.excluded);
  const nameFor = (id: string) => INITIAL_LEDGER_ASSETS.find((item) => item.id === id)?.name ?? INITIAL_LEDGER_CARDS.find((item) => item.id === id)?.label ?? '확인 필요';
  const renderRows = (items: FixedRow[]) => (
    <ul className="divide-y divide-border">
      {items.map((row) => {
        const rule = row.rule;
        const income = 'payments' in rule;
        const amount = income ? incomeAmount(rule) : rule.approvedAmount - rule.discountAmount;
        const owner = income ? rule.owner : rule.actualUser;
        const account = income ? nameFor(rule.accountId) : nameFor(rule.paymentTargetId);
        const category = !income ? INITIAL_LEDGER_CATEGORIES.find((item) => item.id === rule.categoryId)?.name : rule.kind;
        const original = row.original;
        return (
          <li key={rule.id} className={reviewRowClassName(row.action, row.excluded, issuesFor(rule).length > 0)}>
            <button
              type="button"
              onClick={() => setEditingId(rule.id)}
              aria-label={`${rule.title || '내용 미확인'} 상세 확인`}
              className="flex w-full cursor-pointer items-start justify-between gap-3 px-3.5 pt-3.5 pb-1 text-left hover:bg-muted/35 focus-visible:outline-2 focus-visible:outline-primary"
            >
              <span className="flex min-w-0 flex-col gap-1">
                <span className="flex flex-wrap items-center gap-1.5">
                  <strong className="text-sm">{rule.title || '내용 미확인'}</strong>
                  {category ? <Badge variant="neutral">{category}</Badge> : <Badge variant="destructive">분류 확인</Badge>}
                </span>
                <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <MemberAvatar name={owner} mode="icon-hover" size="xs" />
                  매월 {rule.day || '확인 필요'}일 · {account === '확인 필요' ? <Badge variant="destructive">{income ? '입금 계좌 확인' : '결제 수단 확인'}</Badge> : account}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-1">
                <strong className="text-sm tabular-nums">{amount > 0 ? formatWon(amount) : '금액 미확인'}</strong>
                <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
              </span>
            </button>
            <div className="flex min-h-11 items-center justify-between gap-2 px-3.5">
              <div className="flex min-w-0 flex-wrap items-center gap-1">
                {row.action === 'add' && row.applyNow ? <Badge variant="neutral">기존 내역에도 추가</Badge> : null}
                {row.action === 'edit' && original ? (
                  <AiReviewChanges
                    changes={[
                      { label: '내용', before: original.title, after: rule.title },
                      { label: '예정일', before: `매월 ${original.day}일`, after: `매월 ${rule.day}일` },
                      { label: '예정 금액', before: formatWon('payments' in original ? incomeAmount(original) : original.approvedAmount - original.discountAmount), after: formatWon(amount) },
                      { label: '적용 시작월', before: original.startMonth, after: rule.startMonth },
                      ...('payments' in original && income
                        ? [
                            { label: '지급처', before: original.payer, after: rule.payer },
                            { label: '입금 계좌', before: nameFor(original.accountId), after: nameFor(rule.accountId) },
                            { label: '소득 분류', before: original.kind, after: rule.kind },
                            { label: '예산 반영', before: original.budgetRule === 'current' ? '당월' : '익월', after: rule.budgetRule === 'current' ? '당월' : '익월' }
                          ]
                        : !('payments' in original) && !income
                          ? [
                              { label: '분류', before: INITIAL_LEDGER_CATEGORIES.find((item) => item.id === original.categoryId)?.name ?? '', after: category ?? '' },
                              { label: '결제 수단', before: nameFor(original.paymentTargetId), after: nameFor(rule.paymentTargetId) },
                              { label: '실사용자', before: original.actualUser, after: rule.actualUser },
                              { label: '카드 실적', before: original.performanceIncluded ? '반영' : '미반영', after: rule.performanceIncluded ? '반영' : '미반영' }
                            ]
                          : [])
                    ]}
                  />
                ) : null}
                {issuesFor(rule)
                  .filter((issue) => !['분류 확인', '입금 계좌 확인', '결제 수단 확인'].includes(issue))
                  .map((issue) => (
                    <Badge key={issue} variant="destructive">
                      {issue}
                    </Badge>
                  ))}
              </div>
              <Switch
                aria-label={`${rule.title || '내용 미확인'} 적용`}
                checked={!row.excluded}
                onCheckedChange={(checked) => setRows((prev) => prev.map((item) => (item.rule.id === rule.id ? { ...item, excluded: !checked } : item)))}
                label={row.excluded ? '적용 안 함' : '적용'}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );

  const saveRule = (rule: FixedRule, applyNow: boolean) => {
    setRows((prev) => prev.map((item) => (item.rule.id === editingId ? { ...item, rule, applyNow } : item)));
    setEditingId(null);
  };

  return (
    <>
      <ResponsiveOverlay open={open} onOpenChange={onOpenChange}>
        <ResponsiveOverlayContent size="lg" aria-describedby={undefined}>
          <ResponsiveOverlayHeader>
            <ResponsiveOverlayTitle>고정 {kind === 'income' ? '수입' : '지출'} 검토</ResponsiveOverlayTitle>
          </ResponsiveOverlayHeader>
          <ResponsiveOverlayBody>
            <p className="text-xs text-muted-foreground">AI에게 요청한 내용이 잘 반영되었는지 검토하고 저장해 주세요.</p>
            <NoticeBox variant="info">수정·삭제는 신규 생성 월부터 적용하며 이미 생성된 내역은 유지돼요.</NoticeBox>
            <Accordion key={needsReview.length ? 'needs-review' : 'ready'} type="multiple" defaultValue={[needsReview.length ? 'needs-review' : 'ready']}>
              {needsReview.length ? (
                <AccordionItem value="needs-review">
                  <AccordionTrigger>확인 필요 {needsReview.length}건</AccordionTrigger>
                  <AccordionContent>
                    <AiReviewActionGroups items={needsReview} renderRows={renderRows} labels={labels} />
                  </AccordionContent>
                </AccordionItem>
              ) : null}
              {ready.length ? (
                <AccordionItem value="ready">
                  <AccordionTrigger>준비 완료 {ready.length}건</AccordionTrigger>
                  <AccordionContent>
                    <AiReviewActionGroups items={ready} renderRows={renderRows} labels={labels} />
                  </AccordionContent>
                </AccordionItem>
              ) : null}
              {excluded.length ? (
                <AccordionItem value="excluded">
                  <AccordionTrigger>적용 안 함 {excluded.length}건</AccordionTrigger>
                  <AccordionContent>
                    <AiReviewActionGroups items={excluded} renderRows={renderRows} labels={labels} />
                  </AccordionContent>
                </AccordionItem>
              ) : null}
            </Accordion>
          </ResponsiveOverlayBody>
          <ResponsiveOverlayFooter>
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              닫기
            </Button>
            <Button disabled={needsReview.length > 0 || !ready.length} onClick={() => onOpenChange(false)}>
              저장
            </Button>
          </ResponsiveOverlayFooter>
        </ResponsiveOverlayContent>
      </ResponsiveOverlay>
      {editing ? (
        <SettingsFixedTab
          key={editing.rule.id}
          owners={['영수', '영숙']}
          actualUsers={['영수', '영숙']}
          assets={INITIAL_LEDGER_ASSETS}
          cards={INITIAL_LEDGER_CARDS}
          categories={INITIAL_LEDGER_CATEGORIES}
          fixedIncomes={INITIAL_FIXED_INCOMES}
          fixedExpenses={INITIAL_FIXED_EXPENSES}
          onFixedIncomesChange={() => {}}
          onFixedExpensesChange={() => {}}
          reviewTarget={
            'payments' in editing.rule
              ? { kind: 'income', action: editing.action, rule: editing.rule, applyNow: editing.applyNow, onSave: saveRule, onClose: () => setEditingId(null) }
              : { kind: 'expense', action: editing.action, rule: editing.rule, applyNow: editing.applyNow, onSave: saveRule, onClose: () => setEditingId(null) }
          }
        />
      ) : null}
    </>
  );
};
