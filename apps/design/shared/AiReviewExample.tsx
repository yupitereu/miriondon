'use client';

import { ResponsiveOverlay, ResponsiveOverlayBody, ResponsiveOverlayContent, ResponsiveOverlayFooter, ResponsiveOverlayHeader, ResponsiveOverlayTitle } from '@repo/ui-composition';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger, Badge, Button, Card, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Switch } from '@repo/ui-core';
import { useState } from 'react';

import { AiReviewActionGroups, AiReviewChanges, reviewRowClassName, type AiReviewAction } from '@/shared/AiReviewActionGroups';
import { BalanceReflectionDialog, recoveryReflectionItems, type BalanceReflectionItem } from '@/shared/BalanceReflectionDialog';
import { MemberAvatar } from '@/shared/MemberAvatar';
import { TransactionMobileRow } from '@/shared/TransactionListLayout';
import { INITIAL_DESIGN_ASSETS, getInitialAssetBalancesMap } from '@/shared/design-assets-store';
import { formatWon } from '@/shared/design-format';
import { ExpenseFormOverlay, computeExpensePreview, createEmptyExpensePreset, type ExpenseDraft, type ExpenseRecoveryItem } from '@/shared/expense-form/ExpenseFormView';
import { computeRecoveryBalanceDeltas, formatPaymentMethodName, getExpenseDraftPaymentMethod } from '@/shared/expense-form/expense-form-model';

type Issue = 'amount' | 'category' | 'card' | 'duplicate' | 'performance';
type DuplicateCandidate = { id: string; date: string; merchant: string; amount: number; card: string; category: string };
type ExampleRow = {
  id: string;
  label: string;
  amount: number | null;
  category: string;
  card: string;
  issues: Issue[];
  excluded?: boolean;
  draft?: ExpenseDraft;
  duplicateCandidates?: DuplicateCandidate[];
  action?: AiReviewAction;
  original?: { label: string; amount: number; category: string; card: string; recoveries?: ExpenseRecoveryItem[]; paymentStatus?: ExpenseDraft['paymentStatus'] };
};
const ISSUE_LABELS: Record<Issue, string> = { amount: '금액 확인', category: '분류 확인', card: '결제 수단 확인', duplicate: '중복 확인', performance: '카드 실적 확인' };
const SHINHAN = '신한카드 Deep Dream (영수)';
const recoveryOriginal: [ExpenseRecoveryItem, ExpenseRecoveryItem] = [
  { id: 'recovery-one', person: '영숙 (구성원)', targetAmount: 30000, receivedAmount: 5000, depositAccount: '신한 쏠편한 입출금' },
  { id: 'recovery-two', person: '광수(미참여)', targetAmount: 10000, receivedAmount: 0, depositAccount: '신한 쏠편한 입출금' }
];
const recoveryDraft: ExpenseDraft = {
  ...createEmptyExpensePreset(),
  id: 'edit-recovery',
  mode: 'edit',
  merchant: '저녁 식사',
  approvedAmount: 80000,
  paymentMethod: SHINHAN,
  actualUser: '영수',
  splits: [{ id: 'split-1', category: '식비', amount: 80000, discount: 0 }],
  recoveries: [{ ...recoveryOriginal[0], targetAmount: 35000, receivedAmount: 10000 }, recoveryOriginal[1]]
};
const formatRecoveryAmount = (recovery: ExpenseRecoveryItem | undefined, field: 'targetAmount' | 'receivedAmount') =>
  !recovery ? '' : recovery[field] === null ? '미입력' : formatWon(recovery[field]);
const EXAMPLE_ROWS: ExampleRow[] = [
  { id: 'one', label: '점심', amount: 12000, category: '', card: '', issues: ['category', 'card'] },
  {
    id: 'two',
    label: '장보기',
    amount: 38600,
    category: '',
    card: SHINHAN,
    issues: ['duplicate', 'category'],
    duplicateCandidates: [{ id: 'existing-grocery', date: '2026.11.17', merchant: '우리동네 마트', amount: 38600, card: SHINHAN, category: '식비' }]
  },
  { id: 'three', label: '택시', amount: null, category: '교통', card: SHINHAN, issues: ['amount'] },
  { id: 'four', label: '온라인 결제', amount: 25000, category: '쇼핑', card: '', issues: ['card'] },
  { id: 'performance', label: '아파트 관리비', amount: 120000, category: '생활', card: SHINHAN, issues: ['performance'] },
  { id: 'five', label: '교통', amount: 1550, category: '교통', card: SHINHAN, issues: [] },
  { id: 'edit-example', label: '커피', amount: 5500, original: { label: '커피', amount: 5000, category: '식비', card: SHINHAN }, category: '식비', card: SHINHAN, issues: [], action: 'edit' },
  {
    id: 'edit-status',
    label: '카드 결제',
    amount: 60000,
    category: '생활',
    card: SHINHAN,
    issues: [],
    action: 'edit',
    original: { label: '카드 결제', amount: 60000, category: '생활', card: SHINHAN, paymentStatus: '납부 준비 필요' },
    draft: {
      ...createEmptyExpensePreset(),
      id: 'edit-status',
      mode: 'edit',
      initialPaymentStatus: '납부 준비 필요',
      merchant: '카드 결제',
      approvedAmount: 60000,
      paymentMethod: SHINHAN,
      actualUser: '영수',
      splits: [{ id: 'split-1', category: '생활', amount: 60000, discount: 0 }],
      paymentStatus: '납부 대기'
    }
  },
  {
    id: 'edit-recovery',
    label: '저녁 식사',
    amount: 80000,
    category: '식비',
    card: SHINHAN,
    issues: [],
    action: 'edit',
    original: { label: '저녁 식사', amount: 80000, category: '식비', card: SHINHAN, recoveries: recoveryOriginal },
    draft: recoveryDraft
  },
  { id: 'delete-example', label: '편의점', amount: 8000, category: '생활', card: SHINHAN, issues: [], action: 'delete' }
];

const expenseDraftForRow = (row: ExampleRow): ExpenseDraft => ({
  ...createEmptyExpensePreset(),
  id: row.id,
  mode: 'edit',
  merchant: row.label,
  approvedAmount: row.amount,
  paymentMethod: row.card,
  actualUser: row.card ? '영수' : '',
  splits: [{ id: 'split-1', category: row.category, amount: row.amount, discount: 0 }]
});

export const AiReviewExample = ({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) => {
  const [rows, setRows] = useState(EXAMPLE_ROWS);
  const [editId, setEditId] = useState<string | null>(null);
  const [duplicateDecision, setDuplicateDecision] = useState<'' | 'exclude' | 'include'>('');
  const [performanceConfirmed, setPerformanceConfirmed] = useState(false);
  const [balanceItems, setBalanceItems] = useState<BalanceReflectionItem[] | null>(null);
  const [balances, setBalances] = useState(getInitialAssetBalancesMap);
  const [draft, setDraft] = useState<ExpenseDraft>(() => createEmptyExpensePreset());
  const editRow = rows.find((row) => row.id === editId);
  const needsReview = rows.filter((row) => row.issues.length > 0 && !row.excluded);
  const ready = rows.filter((row) => !row.issues.length && !row.excluded);
  const excluded = rows.filter((row) => row.excluded);
  const statusOrder = { '납부 준비 필요': 0, '납부 대기': 1, '납부 완료': 2 };
  const statusItems = ready.flatMap((row) => {
    if (row.action !== 'edit' || !row.original || !row.draft) return [];
    const before = row.original.paymentStatus ?? expenseDraftForRow({ ...row, ...row.original }).paymentStatus;
    if (before === row.draft.paymentStatus) return [];
    const method = getExpenseDraftPaymentMethod(row.draft);
    const account = INITIAL_DESIGN_ASSETS.find((item) => item.id === method.paymentAccountId);
    const source = INITIAL_DESIGN_ASSETS.find((item) => item.id === method.transferSourceAccountId);
    const canPreviewTransfer = before === '납부 준비 필요' && row.draft.paymentStatus === '납부 대기' && account && source && account.id !== source.id;
    return [
      {
        id: row.id,
        kind: 'status' as const,
        title: `${row.label} · ${before} → ${row.draft.paymentStatus}`,
        detail: `결제 계좌 ${account?.name ?? '확인 필요'}`,
        amount: row.draft.approvedAmount ?? 0,
        amountLabel: '변경 금액',
        defaultChecked: Boolean(canPreviewTransfer) && statusOrder[row.draft.paymentStatus] > statusOrder[before],
        unavailableReason: canPreviewTransfer ? undefined : '계좌와 반영 금액은 납부 관리에서 확인해 주세요.',
        transfer: canPreviewTransfer
          ? {
              sourceId: source.id,
              targetId: account.id,
              amount: row.draft.approvedAmount ?? 0,
              options: INITIAL_DESIGN_ASSETS.filter((item) => item.category === 'account' || item.category === 'cash').map((item) => ({
                id: item.id,
                name: item.name,
                balance: balances[item.id] ?? item.currentBalance
              }))
            }
          : undefined
      }
    ];
  });

  const saveReview = () => {
    const edited = ready.filter((row) => row.action === 'edit' && row.original && row.draft);
    const deltas = computeRecoveryBalanceDeltas(
      edited.flatMap((row) => row.original?.recoveries ?? []),
      edited.flatMap((row) => row.draft?.recoveries ?? [])
    );
    const recoveryItems = recoveryReflectionItems(deltas, balances);
    const items = [...statusItems, ...recoveryItems];
    if (items.length) setBalanceItems(items);
    else onOpenChange(false);
  };

  const openExpense = (row: ExampleRow) => {
    setDuplicateDecision('');
    setPerformanceConfirmed(false);
    if (row.draft) {
      setDraft(row.draft);
      setEditId(row.id);
      return;
    }
    setDraft(expenseDraftForRow(row));
    setEditId(row.id);
  };
  const renderRows = (items: ExampleRow[]) => (
    <ul className="divide-y divide-border">
      {items.map((row) => {
        const expense = row.draft;
        const originalDraft = row.original ? { ...expenseDraftForRow({ ...row, ...row.original }), recoveries: row.original.recoveries ?? [] } : undefined;
        const date = expense?.transactionDate;
        const categories = expense ? [...new Set(expense.splits.map((split) => split.category).filter(Boolean))] : row.category ? [row.category] : [];
        const actualUser = expense?.actualUser ?? (row.card ? '영수' : '');
        const status = expense?.paymentStatus ?? '납부 준비 필요';
        const preview = expense ? computeExpensePreview(expense) : null;
        const amount =
          preview && expense
            ? expense.paymentPlan === 'installment'
              ? preview.installmentRoundTotal
              : preview.livingBudgetExpense > 0
                ? preview.livingBudgetExpense
                : preview.actualPaid
            : row.amount;
        return (
          <li key={row.id} className={reviewRowClassName(row.action, row.excluded, row.issues.length > 0)}>
            <>
              <TransactionMobileRow
                buttonClassName="pb-1"
                onClick={() => openExpense(row)}
                date={
                  <span className="text-xs font-medium text-muted-foreground tabular-nums">
                    {date ? `${String(date.getMonth() + 1).padStart(2, '0')}.${String(date.getDate()).padStart(2, '0')}` : '11.17'}
                  </span>
                }
                category={
                  <span className="flex flex-wrap justify-end gap-1">
                    {row.issues.includes('category') ? <Badge variant="destructive">{ISSUE_LABELS.category}</Badge> : null}
                    {categories.map((category) => (
                      <Badge key={category} variant="neutral">
                        {category}
                      </Badge>
                    ))}
                  </span>
                }
                content={
                  <span className="flex min-w-0 flex-col gap-1">
                    <span className="flex flex-wrap items-center gap-1.5">
                      <strong className="text-sm">{row.label}</strong>
                      {expense?.paymentPlan === 'installment' && preview ? (
                        <Badge variant="neutral">
                          {preview.round}/{preview.months}회차
                        </Badge>
                      ) : null}
                      {expense?.isFixedExpenseGenerated ? <Badge variant="neutral">고정</Badge> : null}
                    </span>
                    {expense?.memo ? <span className="truncate text-xs text-muted-foreground">{expense.memo}</span> : null}
                  </span>
                }
                amount={
                  <span className="flex shrink-0 flex-col items-end gap-0.5 tabular-nums">
                    {amount !== null ? <strong className="text-sm text-expense">{formatWon(amount)}</strong> : null}
                    {row.issues.includes('amount') ? <Badge variant="destructive">{ISSUE_LABELS.amount}</Badge> : null}
                    {preview && preview.recoveryUncollected > 0 ? <span className="text-xs text-warning">미회수 {formatWon(preview.recoveryUncollected)}</span> : null}
                  </span>
                }
                metadata={
                  <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                    {actualUser ? <MemberAvatar name={actualUser} mode="icon-hover" size="xs" /> : null}
                    {row.card ? <span className="truncate">{formatPaymentMethodName(row.card)}</span> : null}
                    {row.issues.includes('card') ? <Badge variant="destructive">{ISSUE_LABELS.card}</Badge> : null}
                  </span>
                }
                status={<Badge variant={status === '납부 완료' ? 'neutral' : status === '납부 대기' ? 'positive' : 'wine'}>{status}</Badge>}
              />

              <div className="flex min-h-11 items-center justify-between gap-2 px-3.5">
                <div className="flex min-w-0 flex-wrap items-center gap-1">
                  {row.action === 'edit' && row.original ? (
                    <AiReviewChanges
                      changes={[
                        { label: '내용', before: row.original.label, after: row.label },
                        { label: '금액', before: formatWon(row.original.amount), after: row.amount === null ? '' : formatWon(row.amount) },
                        { label: '분류', before: row.original.category, after: categories.join(', ') },
                        { label: '결제 수단', before: row.original.card, after: row.card },
                        ...(expense && originalDraft
                          ? [
                              { label: '날짜', before: originalDraft.transactionDate?.toLocaleDateString('ko-KR') ?? '', after: expense.transactionDate?.toLocaleDateString('ko-KR') ?? '' },
                              { label: '메모', before: originalDraft.memo, after: expense.memo },
                              { label: '사용자', before: originalDraft.actualUser, after: expense.actualUser },
                              { label: '상태', before: originalDraft.paymentStatus, after: expense.paymentStatus },
                              { label: '카드 할인', before: formatWon(originalDraft.cardDiscount ?? 0), after: formatWon(expense.cardDiscount ?? 0) },
                              { label: '카드 실적', before: originalDraft.includeInCardPerformance ? '반영' : '미반영', after: expense.includeInCardPerformance ? '반영' : '미반영' },
                              ...Array.from(new Set([...originalDraft.recoveries.map((item) => item.id), ...expense.recoveries.map((item) => item.id)])).flatMap((id) => {
                                const before = originalDraft.recoveries.find((item) => item.id === id);
                                const after = expense.recoveries.find((item) => item.id === id);
                                const name = after?.person || before?.person || '상대 미입력';
                                return [
                                  { key: `recovery-${id}-person`, label: '1/N 정산 · 상대', before: before ? before.person || '미입력' : '', after: after ? after.person || '미입력' : '' },
                                  {
                                    key: `recovery-${id}-target`,
                                    label: `${name} · 회수 대상 금액`,
                                    before: formatRecoveryAmount(before, 'targetAmount'),
                                    after: formatRecoveryAmount(after, 'targetAmount')
                                  },
                                  {
                                    key: `recovery-${id}-received`,
                                    label: `${name} · 회수한 금액`,
                                    before: formatRecoveryAmount(before, 'receivedAmount'),
                                    after: formatRecoveryAmount(after, 'receivedAmount')
                                  },
                                  {
                                    key: `recovery-${id}-account`,
                                    label: `${name} · 입금 계좌`,
                                    before: before ? before.depositAccount || '미입력' : '',
                                    after: after ? after.depositAccount || '미입력' : ''
                                  }
                                ];
                              })
                            ]
                          : [])
                      ]}
                    />
                  ) : null}
                  {row.issues
                    .filter((issue) => issue !== 'amount' && issue !== 'category' && issue !== 'card')
                    .map((issue) => (
                      <Badge key={issue} variant="destructive">
                        {ISSUE_LABELS[issue]}
                      </Badge>
                    ))}
                </div>
                <Switch
                  aria-label={`${row.label} 적용`}
                  checked={!row.excluded}
                  onCheckedChange={(checked) => setRows((prev) => prev.map((item) => (item.id === row.id ? { ...item, excluded: !checked } : item)))}
                  label={row.excluded ? '적용 안 함' : '적용'}
                />
              </div>
            </>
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
            <ResponsiveOverlayTitle>지출 내역 검토</ResponsiveOverlayTitle>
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
            <Button disabled={needsReview.length > 0 || !ready.length} onClick={saveReview}>
              저장
            </Button>
          </ResponsiveOverlayFooter>
        </ResponsiveOverlayContent>
      </ResponsiveOverlay>
      {balanceItems ? (
        <BalanceReflectionDialog
          items={balanceItems}
          onClose={() => setBalanceItems(null)}
          onConfirm={(selected, sources) => {
            setBalances((prev) => {
              const next = { ...prev };
              for (const item of balanceItems) {
                if (item.kind === 'recovery' && selected.includes(item.id) && item.preview) {
                  const accountId = item.preview.accountId;
                  next[accountId] = (next[accountId] ?? 0) + item.preview.delta;
                }
                if (selected.includes(item.id) && item.transfer) {
                  const source = sources[item.id];
                  if (source) {
                    next[source] = (next[source] ?? 0) - item.transfer.amount;
                    next[item.transfer.targetId] = (next[item.transfer.targetId] ?? 0) + item.transfer.amount;
                  }
                }
              }
              return next;
            });
            setBalanceItems(null);
            onOpenChange(false);
          }}
        />
      ) : null}
      {editId ? (
        <ExpenseFormOverlay
          open={Boolean(editId)}
          onOpenChange={(next) => {
            if (!next) setEditId(null);
          }}
          draft={draft}
          reviewFields={editRow?.issues.filter((issue): issue is 'amount' | 'category' | 'card' => issue === 'amount' || issue === 'category' || issue === 'card')}
          reviewContent={
            editRow?.issues.includes('duplicate') ? (
              <Card>
                <p className="text-sm font-semibold">중복 의심 기존 내역</p>
                {editRow.duplicateCandidates?.map((candidate) => (
                  <div key={candidate.id} className="text-sm text-muted-foreground">
                    <p className="font-semibold text-foreground">
                      {candidate.merchant} · {formatWon(candidate.amount)}
                    </p>
                    <p>
                      {candidate.date} · {candidate.card} · {candidate.category}
                    </p>
                  </div>
                ))}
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
            editRow?.issues.includes('duplicate')
              ? {
                  decision: duplicateDecision,
                  onExclude: () => {
                    setRows((prev) => prev.map((row) => (row.id === editId ? { ...row, excluded: true } : row)));
                    setEditId(null);
                  }
                }
              : undefined
          }
          performanceReview={editRow?.issues.includes('performance') ? { confirmed: performanceConfirmed, onConfirmedChange: setPerformanceConfirmed } : undefined}
          onDraftChange={(next) => {
            if (next.paymentMethod !== draft.paymentMethod || next.includeInCardPerformance !== draft.includeInCardPerformance) setPerformanceConfirmed(false);
            setDraft(next);
          }}
          onSave={(saved) => {
            setRows((prev) =>
              prev.map((row) =>
                row.id === editId
                  ? {
                      ...row,
                      label: saved.merchant,
                      amount: saved.approvedAmount,
                      category: saved.splits[0]?.category ?? '',
                      card: saved.paymentMethod,
                      draft: saved,
                      issues: row.issues.filter(
                        (issue) =>
                          (issue === 'duplicate' && duplicateDecision !== 'include') || (issue === 'performance' && !performanceConfirmed && getExpenseDraftPaymentMethod(saved).kind === 'card')
                      )
                    }
                  : row
              )
            );
            setEditId(null);
          }}
        />
      ) : null}
    </>
  );
};
