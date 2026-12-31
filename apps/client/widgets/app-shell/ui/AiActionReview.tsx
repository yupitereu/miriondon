'use client';

import { dialog } from '@repo/ui-composition';
import { Button, Badge } from '@repo/ui-core';
import { useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { ArrowRight, CheckCircle2, Layers } from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import { actionSummary, describeChange, splitActionLabel } from '../model/ai-action-summary';
import { buildExpenseEditDrafts, buildIncomeEditDrafts, type EditActionEntry } from '../model/ai-edit-drafts';

import { AiActionBatchModal, isBatchApplicableAction } from './AiActionBatchModal';
import { AiDraftReviewModal, type AiDraftReviewItem } from './AiDraftReviewModal';

import { patchAssetBalance, updateAssetState } from '@/entities/asset';
import { apiClient } from '@/shared/api';
import { requestAssistantReview } from '@/shared/lib';
import type { AffectedMonthIncomeSummaryDto, AiActionReviewDto } from '@/shared/types';

const settings = '/settings/ledger';
const members = '/settings/members';
const plan = '/settings/plan';
const assets = '/assets';
const cards = '/settings/cards';
const budget = '/settings/budget';
const fixedIncome = '/income/fixed';
const fixedExpense = '/expenses/fixed';
// 경로는 앱에서만 지정한다. 새 작업이 생기면 컴파일 시 연결되지 않은 화면을 확인할 수 있다.
const routes = {
  assetBalance: null,
  assetCreate: assets,
  assetEdit: assets,
  assetDelete: assets,
  assetOrder: assets,
  cardCreate: cards,
  cardEdit: cards,
  cardDelete: cards,
  cardOrder: cards,
  expenseEdit: '/expenses',
  expenseDelete: '/expenses',
  incomeEdit: '/income',
  incomeDelete: '/income',
  ruleEdit: fixedExpense,
  ruleDelete: fixedExpense,
  installmentPrepay: '/installments',
  installmentDelete: '/installments',
  receive: '/receivables',
  fundStatus: '/funds',
  fundAdjustment: '/funds',
  confirmTransactions: null,
  categoryCreate: budget,
  categoryEdit: budget,
  categoryDelete: budget,
  categoryRestore: budget,
  categoryDisable: budget,
  categoryOrder: budget,
  defaultBudget: budget,
  monthlyBudget: '/income/budget',
  carryover: '/settlement/monthly',
  ledgerEdit: settings,
  ledgerDelete: settings,
  ledgerLeave: settings,
  ledgerDefault: null,
  themeChange: null,
  openProfile: null,
  taxToggle: settings,
  invite: members,
  reinvite: members,
  memberRole: members,
  memberRemove: members,
  transferOwner: members,
  memberTax: members,
  outsiderCreate: members,
  outsiderEdit: members,
  outsiderDelete: members,
  outsiderTax: members,
  aiPersonal: settings,
  aiShared: settings,
  trial: plan,
  planChange: plan,
  planSchedule: plan,
  planCancel: plan,
  charge: plan
} as const satisfies Record<AiActionReviewDto['kind'], string | null>;

type ActionRoute = NonNullable<(typeof routes)[keyof typeof routes]> | typeof fixedIncome;

const resolveActionPath = (item: Pick<AiActionReviewDto, 'kind' | 'ruleKind'>): ActionRoute | null => {
  if (item.kind === 'ruleEdit' || item.kind === 'ruleDelete') {
    return item.ruleKind === 'income' ? fixedIncome : fixedExpense;
  }
  return routes[item.kind];
};

// 실제 이동 경로에서 안내 문구를 결정한다. 새 경로의 화면명이 빠지면 타입 검사에서 확인한다.
const destinationNames = {
  [settings]: '가계부 설정',
  [members]: '구성원',
  [plan]: '플랜',
  [assets]: '자산 현황',
  [cards]: '카드 관리',
  [budget]: '분류·기본 예산',
  '/expenses': '지출 내역',
  '/income': '수입 내역',
  '/income/budget': '월 예산 관리',
  [fixedIncome]: '고정 수입',
  [fixedExpense]: '고정 지출',
  '/installments': '할부 현황',
  '/receivables': '1/N 정산',
  '/funds': '납부 관리',
  '/settlement/monthly': '월별 결산'
} satisfies Record<ActionRoute, string>;

const COMPLETED_PREVIEW_LIMIT = 5;

const openedReviewKeys = new Set<string>();
const toReviewKey = (ledgerId: string, item: Pick<AiActionReviewDto, 'kind' | 'targetId' | 'month' | 'field' | 'value'>) =>
  `${ledgerId}:${item.kind}:${item.targetId ?? ''}:${item.month ?? ''}:${item.field ?? ''}:${item.value ?? ''}`;

const isAlreadyCompletedReason = (kind: AiActionReviewDto['kind'], reason: string): boolean => {
  if (/^이미 (?:요청한|사용 중인|사용 중지된|일시 중지된|비공개|공개|기본|반영된|완료된|입금 완료|납부 완료|참여 중인)/.test(reason)) return true;
  if (kind === 'categoryCreate' && reason === '같은 이름의 분류가 이미 있어요.') return true;
  if ((kind.endsWith('Delete') || kind === 'memberRemove') && reason.includes('찾지 못했어요')) return true;
  if (kind === 'planCancel' && reason.includes('취소할 플랜 전환 예약이 없어요')) return true;
  if (kind === 'confirmTransactions' && reason.includes('확인할 입출금이 없어요')) return true;
  return false;
};

export type ReviewItem = AiActionReviewDto & { outcome?: 'saved' | 'skipped' };

/** 이전 답변을 다시 열 때도 권한과 잔액을 재조회한다. 전용 화면으로 이동한 것만으로 완료 처리하지 않는다. */
export const AiActionReview = ({
  ledgerId,
  items,
  onChange,
  onIncomeBudgetChanged,
  onClose
}: {
  ledgerId: string;
  items: ReviewItem[];
  onChange: (items: ReviewItem[]) => void;
  onIncomeBudgetChanged?: (affectedMonths: AffectedMonthIncomeSummaryDto[], preferredMonthKey: string, role: string) => void;
  onClose: () => void;
}) => {
  const router = useRouter();
  const pathname = usePathname();
  const client = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [batchOpen, setBatchOpen] = useState(false);
  const [editDrafts, setEditDrafts] = useState<AiDraftReviewItem[] | null>(null);
  const [completedExpanded, setCompletedExpanded] = useState(false);
  const lock = useRef(false);
  // 재검사가 끝나기 전에 대화가 닫히거나 가계부가 바뀌면 이전 요청으로 화면을 열지 않는다.
  const active = useRef<string | null>(null);
  useEffect(() => {
    active.current = ledgerId;
    return () => {
      active.current = null;
    };
  }, [ledgerId]);

  // 전용 화면에서 작업을 마치고 채팅을 다시 열었을 때 완료된 항목을 자동으로 완료 상태로 갱신한다.
  const itemsRef = useRef(items);
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    itemsRef.current = items;
    onChangeRef.current = onChange;
  }, [items, onChange]);

  useEffect(() => {
    const candidates = itemsRef.current
      .map((item, index) => ({ item, index, key: toReviewKey(ledgerId, item) }))
      .filter(({ item, key }) => !item.outcome && !item.reason && openedReviewKeys.has(key));
    if (candidates.length === 0) return;
    for (const { key } of candidates) openedReviewKeys.delete(key);

    let cancelled = false;
    void (async () => {
      const resolved = await Promise.all(
        candidates.map(async ({ item, index }) => {
          try {
            const { kind, field, targetId, month, value, mode, unit, paymentDate, categoryType, defaultBudget, inviteEmail, assetDraft } = item;
            const { data } = await apiClient.post<AiActionReviewDto>(
              `/ledgers/${ledgerId}/ai/actions/review`,
              { kind, field, targetId, month, value, mode, unit, paymentDate, categoryType, defaultBudget, inviteEmail, assetDraft },
              { errorNotice: 'handled' }
            );
            if (data.reason && isAlreadyCompletedReason(kind, data.reason)) {
              return { index, next: { ...data, reason: undefined, outcome: 'saved' as const } };
            }
          } catch {
            // 재확인 실패 시 기존 검토하기 상태를 그대로 유지한다.
          }
          return null;
        })
      );
      if (cancelled || active.current !== ledgerId) return;
      const updates = new Map(resolved.filter((entry): entry is NonNullable<typeof entry> => entry !== null).map((entry) => [entry.index, entry.next]));
      if (updates.size === 0) return;
      onChangeRef.current(itemsRef.current.map((row, idx) => updates.get(idx) ?? row));
    })();

    return () => {
      cancelled = true;
    };
  }, [ledgerId]);
  const update = (index: number, next: ReviewItem) => onChange(items.map((row, i) => (i === index ? next : row)));
  const carryovers = items.filter((item) => item.kind === 'carryover' && !item.reason && !item.outcome && item.targetId && item.after != null);
  const groupedCarryovers =
    carryovers.length > 1 && carryovers.every((item) => item.month === carryovers[0]?.month && item.mode === 'set') && new Set(carryovers.map((item) => item.targetId)).size === carryovers.length;
  const defaultBudgets = items.filter((item) => item.kind === 'defaultBudget' && !item.reason && !item.outcome && item.targetId && item.after != null);
  const groupedDefaultBudgets = defaultBudgets.length > 1 && new Set(defaultBudgets.map((item) => item.targetId)).size === defaultBudgets.length;
  const monthlyBudgets = items.filter((item) => item.kind === 'monthlyBudget' && !item.reason && !item.outcome && item.targetId && item.after != null);
  const groupedMonthlyBudgets =
    monthlyBudgets.length > 1 &&
    monthlyBudgets.every((item) => item.month === monthlyBudgets[0]?.month) &&
    new Set(monthlyBudgets.map((item) => item.targetId)).size === monthlyBudgets.length;
  const open = async (index: number, item: ReviewItem) => {
    if (lock.current || item.reason || item.outcome) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      const { kind, field, targetId, month, value, mode, unit, paymentDate, categoryType, defaultBudget, inviteEmail, assetDraft } = item;
      const { data } = await apiClient.post<AiActionReviewDto>(
        `/ledgers/${ledgerId}/ai/actions/review`,
        { kind, field, targetId, month, value, mode, unit, paymentDate, categoryType, defaultBudget, inviteEmail, assetDraft },
        { errorNotice: 'handled' }
      );
      if (active.current !== ledgerId) return;
      if (data.reason) {
        if (isAlreadyCompletedReason(kind, data.reason)) {
          update(index, { ...data, reason: undefined, outcome: 'saved' });
        } else if ((kind === 'defaultBudget' && groupedDefaultBudgets) || (kind === 'monthlyBudget' && groupedMonthlyBudgets)) {
        const group = kind === 'defaultBudget' ? defaultBudgets : monthlyBudgets;
        const keys = group.map((row) => toReviewKey(ledgerId, row));
        for (const key of keys) openedReviewKeys.add(key);
        requestAssistantReview(ledgerId, {
          ...data,
          budgetItems: group,
          onCompleted: () => {
            for (const key of keys) openedReviewKeys.delete(key);
            onChangeRef.current(itemsRef.current.map((row) => (group.includes(row) ? { ...row, outcome: 'saved' } : row)));
          }
        });
      } else {
          update(index, data);
        }
        return;
      }
      if (data.kind !== kind || data.targetId !== targetId) throw new Error();
      if (kind === 'assetBalance') {
        if (!targetId || !data.version || !data.before || !data.after) throw new Error();
        const { from, to, subject } = describeChange(data);
        if (data.version !== item.version || data.before !== item.before || data.after !== item.after) {
          update(index, data);
          setError(`현재 ${subject}이 달라져 다시 계산했어요. 변경 전후를 확인해 주세요.`);
          return;
        }
        const { target } = splitActionLabel(data.label);
        // 큰 금액이나 소수점이 긴 보유량은 숫자를 두 줄로 쪼개지 않고 위아래로 비교한다.
        const stacked = Math.max(from?.length ?? 0, to.length) > 10;
        const approved = await dialog.confirm({
          title: `${target || data.label} ${subject}을 변경할까요?`,
          description: (
            <>
              <div className={`grid items-center gap-2 rounded-xl bg-muted p-3 text-center tabular-nums [overflow-wrap:anywhere] ${stacked ? 'grid-cols-1' : 'grid-cols-[1fr_auto_1fr]'}`}>
                <dl>
                  <dt className="text-xs">변경 전</dt>
                  <dd className="text-base font-medium text-foreground">{from}</dd>
                </dl>
                <ArrowRight aria-hidden="true" className={stacked ? 'size-4 justify-self-center rotate-90' : 'size-4'} />
                <dl>
                  <dt className="text-xs font-semibold text-primary">변경 후</dt>
                  <dd className="text-lg font-bold text-primary">{to}</dd>
                </dl>
              </div>
              {!data.quantity && <p className="mt-2">수입이나 지출로 기록되지 않아요.</p>}
            </>
          ),
          confirmText: subject + ' 변경'
        });
        if (!approved || active.current !== ledgerId) return;
        const result = await patchAssetBalance(ledgerId, targetId, {
          version: data.version,
          ...(data.quantity ? { quantity: data.after, ...(data.unit === 'g' || data.unit === '돈' || data.unit === 'kg' ? { quantityUnit: data.unit } : {}) } : { balance: data.after })
        });
        update(index, { ...data, outcome: 'saved' });
        await updateAssetState(client, ledgerId, result);
        return;
      }
      if (kind === 'carryover' && item.mode === 'set' && data.before === data.after + ' 원' && data.after === item.after && !groupedCarryovers) {
        update(index, { ...data, outcome: 'saved' });
        return;
      }
      if (
        data.before !== item.before ||
        data.after !== item.after ||
        data.previousPaymentDate !== item.previousPaymentDate ||
        data.previousStatus !== item.previousStatus ||
        data.netAmount !== item.netAmount ||
        data.payer !== item.payer ||
        ((kind === 'incomeEdit' || kind === 'expenseEdit') && (data.label !== item.label || data.month !== item.month))
      ) {
        update(index, data);
        setError('값이 변경되었어요. 다시 확인해 주세요.');
        return;
      }
      const path = resolveActionPath(data);
      if (path?.startsWith('/settings/') || path === fixedIncome || path === fixedExpense) {
        await client.invalidateQueries({ queryKey: ['ledger-settings', ledgerId] });
      }
      if (active.current !== ledgerId) return;
      if (kind === 'carryover') {
        const group = groupedCarryovers ? carryovers : [item];
        await client.invalidateQueries({ queryKey: ['ledgers', ledgerId, 'settlement', 'monthly'] });
        if (active.current !== ledgerId) return;
        requestAssistantReview(ledgerId, {
          ...data,
          carryovers: group,
          onCarryoversSaved: (amounts) => {
            onChange(
              items.map((row) => {
                const amount = row.targetId ? amounts.get(row.targetId) : undefined;
                return group.includes(row) && amount !== undefined ? { ...row, after: String(amount), outcome: 'saved' } : row;
              })
            );
          }
        });
      } else if ((kind === 'defaultBudget' && groupedDefaultBudgets) || (kind === 'monthlyBudget' && groupedMonthlyBudgets)) {
        const group = kind === 'defaultBudget' ? defaultBudgets : monthlyBudgets;
        const keys = group.map((row) => toReviewKey(ledgerId, row));
        for (const key of keys) openedReviewKeys.add(key);
        requestAssistantReview(ledgerId, {
          ...data,
          budgetItems: group,
          onCompleted: () => {
            for (const key of keys) openedReviewKeys.delete(key);
            onChangeRef.current(itemsRef.current.map((row) => (group.includes(row) ? { ...row, outcome: 'saved' } : row)));
          }
        });
      } else {
        const reviewKey = toReviewKey(ledgerId, item);
        openedReviewKeys.add(reviewKey);
        requestAssistantReview(ledgerId, {
          ...data,
          onCompleted: () => {
            openedReviewKeys.delete(reviewKey);
            update(index, { ...data, outcome: 'saved' });
          }
        });
      }
      onClose();
      if (path) router.push(path + (data.month && ['/expenses', '/income', '/income/budget', '/funds', '/settlement/monthly'].includes(path) ? '?month=' + encodeURIComponent(data.month) : ''));
    } catch (e) {
      const message = axios.isAxiosError(e) ? e.response?.data?.message : null;
      setError(typeof message === 'string' ? message : '작업을 확인하지 못했어요. 다시 시도해 주세요.');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  const batchCandidates = items.map((item, index) => ({ index, item })).filter(({ item }) => !item.reason && !item.outcome && isBatchApplicableAction(item.kind));
  const showBatchTrigger = batchCandidates.length >= 2;
  const hiddenByBatch = showBatchTrigger ? new Set(batchCandidates.map((c) => c.index)) : null;

  const expenseEditEntries: EditActionEntry[] = items
    .map((item, index) => ({ index, item }))
    .filter(({ item }) => item.kind === 'expenseEdit' && !item.reason && !item.outcome && Boolean(item.targetId) && Boolean(item.month));
  const groupedExpenseEdits = expenseEditEntries.length >= 2;
  const hiddenByExpenseEdit = groupedExpenseEdits ? new Set(expenseEditEntries.map((e) => e.index)) : null;

  const incomeEditEntries: EditActionEntry[] = items
    .map((item, index) => ({ index, item }))
    .filter(({ item }) => item.kind === 'incomeEdit' && !item.reason && !item.outcome && Boolean(item.targetId) && Boolean(item.month));
  const groupedIncomeEdits = incomeEditEntries.length >= 2;
  const hiddenByIncomeEdit = groupedIncomeEdits ? new Set(incomeEditEntries.map((e) => e.index)) : null;

  const completedEntries = items.map((item, index) => ({ index, item })).filter(({ item }) => !item.reason && Boolean(item.outcome));
  const groupedCompleted = completedEntries.length >= 2;
  const hiddenByCompleted = groupedCompleted ? new Set(completedEntries.map((e) => e.index)) : null;
  const completedSavedCount = completedEntries.filter(({ item }) => item.outcome === 'saved').length;
  const completedSkippedCount = completedEntries.length - completedSavedCount;
  const completedOperationMap = groupedCompleted
    ? new Map(
        completedEntries.map(({ item }) => {
          const { operation } = actionSummary(item);
          return [operation, { operation, removal: item.kind.endsWith('Delete') }];
        })
      )
    : null;
  const singleCompletedOperation = completedOperationMap && completedOperationMap.size === 1 ? Array.from(completedOperationMap.values())[0]! : null;
  const visibleCompletedEntries = completedExpanded ? completedEntries : completedEntries.slice(0, COMPLETED_PREVIEW_LIMIT);

  const openGroupedEdits = async (kind: 'expense' | 'income', entries: readonly EditActionEntry[]) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      const { drafts, missingIndices } = kind === 'expense' ? await buildExpenseEditDrafts(client, ledgerId, entries) : await buildIncomeEditDrafts(client, ledgerId, entries);
      if (missingIndices.length > 0) {
        const missingSet = new Set(missingIndices);
        onChange(items.map((row, i) => (missingSet.has(i) ? { ...row, reason: '수정할 내역을 찾지 못했어요. 목록을 새로고침해 주세요.' } : row)));
      }
      if (drafts.length > 0) setEditDrafts(drafts);
      else setError('수정할 내역을 불러오지 못했어요.');
    } catch {
      setError('수정할 내역을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };

  return (
    <>
      <ol className="w-full min-w-0 space-y-2" aria-label="변경 요청">
        {showBatchTrigger ? (
          <li className="space-y-2.5 rounded-xl border border-primary/25 bg-primary-tint/50 p-3 text-sm">
            <div className="flex items-center gap-2">
              <Layers aria-hidden="true" className="size-4 shrink-0 text-primary" />
              <span className="text-xs font-semibold text-foreground break-keep">{batchCandidates.length}건을 한 번에 검토하고 적용할 수 있어요</span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {Array.from(
                new Map(
                  batchCandidates.map(({ item }) => {
                    const { operation } = actionSummary(item);
                    return [operation, { operation, removal: item.kind.endsWith('Delete') }];
                  })
                ).values()
              ).map(({ operation, removal }) => (
                <Badge key={operation} variant={removal ? 'destructive' : 'wine'} size="sm">
                  {operation}
                </Badge>
              ))}
            </div>
            <Button type="button" size="sm" disabled={busy} onClick={() => setBatchOpen(true)} className="h-8 w-full px-3 text-xs">
              한 번에 검토하기 ({batchCandidates.length}건)
            </Button>
          </li>
        ) : null}
        {[
          ...(groupedExpenseEdits
            ? [
                {
                  key: 'grouped-expense-edit',
                  badge: '지출 수정',
                  meta: `${expenseEditEntries.length}건`,
                  buttonLabel: `지출 수정 한 번에 검토하기 (${expenseEditEntries.length}건)`,
                  onClick: () => void openGroupedEdits('expense', expenseEditEntries)
                }
              ]
            : []),
          ...(groupedIncomeEdits
            ? [
                {
                  key: 'grouped-income-edit',
                  badge: '수입 수정',
                  meta: `${incomeEditEntries.length}건`,
                  buttonLabel: `수입 수정 한 번에 검토하기 (${incomeEditEntries.length}건)`,
                  onClick: () => void openGroupedEdits('income', incomeEditEntries)
                }
              ]
            : []),
          ...(groupedCarryovers && carryovers[0]
            ? [
                {
                  key: 'grouped-carryover',
                  badge: '시작 이월금 변경',
                  meta: carryovers[0].month ?? `${carryovers.length}건`,
                  buttonLabel: `시작 이월금 한 번에 검토하기 (${carryovers.length}건)`,
                  onClick: () => void open(items.indexOf(carryovers[0]!), carryovers[0]!)
                }
              ]
            : []),
          ...(groupedDefaultBudgets && defaultBudgets[0]
            ? [
                {
                  key: 'grouped-default-budget',
                  badge: '기본 예산 변경',
                  meta: `${defaultBudgets.length}건`,
                  buttonLabel: `분류·기본 예산에서 한 번에 검토하기 (${defaultBudgets.length}건)`,
                  onClick: () => void open(items.indexOf(defaultBudgets[0]!), defaultBudgets[0]!)
                }
              ]
            : []),
          ...(groupedMonthlyBudgets && monthlyBudgets[0]
            ? [
                {
                  key: 'grouped-monthly-budget',
                  badge: '월별 예산 변경',
                  meta: monthlyBudgets[0].month ?? `${monthlyBudgets.length}건`,
                  buttonLabel: `월 예산 관리에서 한 번에 검토하기 (${monthlyBudgets.length}건)`,
                  onClick: () => void open(items.indexOf(monthlyBudgets[0]!), monthlyBudgets[0]!)
                }
              ]
            : [])
        ].map((card) => (
          <li key={card.key} className="space-y-2 rounded-xl border border-border bg-brand-secondary/5 p-3 text-sm">
            <div className="flex items-center gap-2">
              <Badge variant="wine">{card.badge}</Badge>
              <span className="text-xs text-muted-foreground">{card.meta}</span>
            </div>
            <Button type="button" variant="soft" size="sm" className="w-full" disabled={busy} onClick={card.onClick}>
              {card.buttonLabel}
            </Button>
          </li>
        ))}
        {groupedCompleted ? (
          <li className="overflow-hidden rounded-xl border border-positive/30 bg-card text-xs shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 bg-positive-tint/45 px-3 py-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {completedSavedCount > 0 ? (
                  <span role="status" className="inline-flex items-center gap-1.5 font-bold text-positive">
                    <CheckCircle2 aria-hidden="true" className="size-3.5 shrink-0" />
                    저장 완료 {completedSavedCount}건
                  </span>
                ) : (
                  <span role="status" className="font-semibold text-muted-foreground">
                    건너뜀 {completedSkippedCount}건
                  </span>
                )}
                {singleCompletedOperation ? (
                  <Badge variant={singleCompletedOperation.removal ? 'destructive' : 'wine'} size="sm">
                    {singleCompletedOperation.operation}
                  </Badge>
                ) : null}
              </div>
              {completedSavedCount > 0 && completedSkippedCount > 0 ? <span className="text-[11px] text-muted-foreground">건너뜀 {completedSkippedCount}건</span> : null}
            </div>
            <ul className="divide-y divide-border/60">
              {visibleCompletedEntries.map(({ index, item }) => {
                const { operation, title, amount, changes } = actionSummary(item);
                const resultValue = amount ?? changes?.[0]?.to ?? null;
                const targetPath = item.outcome === 'saved' ? routes[item.kind] : undefined;
                const rowContent = (
                  <>
                    <span className="min-w-0 flex-1 break-words text-foreground">
                      {!singleCompletedOperation ? <span className="font-medium text-muted-foreground">[{operation}] </span> : null}
                      <span className="font-semibold">{title || operation}</span>
                      {item.month ? <span className="text-muted-foreground"> · {item.month}</span> : null}
                      {item.outcome === 'skipped' ? <span className="text-muted-foreground"> · 건너뜀</span> : null}
                    </span>
                    {resultValue ? <span className="shrink-0 text-right font-bold tabular-nums text-foreground">{resultValue}</span> : null}
                  </>
                );
                return (
                  <li key={index}>
                    {targetPath ? (
                      <button
                        type="button"
                        onClick={() => {
                          router.push(item.month ? `${targetPath}?month=${item.month}` : targetPath);
                          onClose();
                        }}
                        className="flex w-full cursor-pointer items-baseline justify-between gap-2 px-3 py-2 text-left transition-colors hover:bg-muted/45 focus-visible:outline-2 focus-visible:outline-primary"
                      >
                        {rowContent}
                      </button>
                    ) : (
                      <div className="flex items-baseline justify-between gap-2 px-3 py-2">{rowContent}</div>
                    )}
                  </li>
                );
              })}
            </ul>
            {completedEntries.length > COMPLETED_PREVIEW_LIMIT ? (
              <div className="border-t border-border/70 bg-muted/25 px-3 py-2">
                <button type="button" onClick={() => setCompletedExpanded((prev) => !prev)} className="cursor-pointer text-[11px] font-semibold text-primary hover:underline">
                  {completedExpanded ? '접기' : `외 ${completedEntries.length - COMPLETED_PREVIEW_LIMIT}건 더 보기`}
                </button>
              </div>
            ) : null}
          </li>
        ) : null}
        {items.map((item, index) => {
          if (
            hiddenByBatch?.has(index) ||
            hiddenByExpenseEdit?.has(index) ||
            hiddenByIncomeEdit?.has(index) ||
            hiddenByCompleted?.has(index) ||
            (groupedCarryovers && carryovers.includes(item)) ||
            (groupedDefaultBudgets && defaultBudgets.includes(item)) ||
            (groupedMonthlyBudgets && monthlyBudgets.includes(item))
          )
            return null;
          const { operation, title, detail, amount, changes } = actionSummary(item);
          const removal = item.kind.endsWith('Delete');
          const path = resolveActionPath(item);
          const destination = path && path !== pathname ? destinationNames[path] : null;
          return (
            <li key={index} className="space-y-2 rounded-xl border border-border bg-brand-secondary/5 p-3 text-sm [overflow-wrap:anywhere]">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={removal ? 'destructive' : 'wine'}>{operation}</Badge>
                {item.month && <span className="text-xs text-muted-foreground">{item.month}</span>}
                {item.reason ? (
                  <span className="ml-auto text-xs font-semibold text-destructive">진행 불가</span>
                ) : item.outcome ? (
                  <span className="ml-auto text-xs font-semibold">{item.outcome === 'saved' ? '저장 완료' : '건너뜀'}</span>
                ) : null}
              </div>
              {(title || amount || detail) && (
                <div className="space-y-0.5">
                  {(title || amount) && (
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 font-bold">
                      {title && <span className="min-w-0 flex-1 basis-28">{title}</span>}
                      {amount && <span className="ml-auto max-w-full text-right tabular-nums">{amount}</span>}
                    </div>
                  )}
                  {detail && <p className="text-xs leading-relaxed text-muted-foreground">{detail}</p>}
                </div>
              )}
              {changes?.length ? (
                <table className="w-full text-left text-xs tabular-nums">
                  <thead className="text-muted-foreground">
                    <tr>
                      <th scope="col">항목</th>
                      <th scope="col">변경 전</th>
                      <th scope="col">변경 후</th>
                    </tr>
                  </thead>
                  <tbody>
                    {changes.map((change) => (
                      <tr key={change.field} className="border-t border-border">
                        <th scope="row" className="py-1 font-medium">
                          {change.field}
                        </th>
                        <td>{change.from}</td>
                        <td className="font-bold text-primary">{change.to}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : null}
              {item.kind === 'ruleEdit' && !item.reason && <p className="text-xs text-muted-foreground">새로 생성하는 장부부터 적용</p>}
              {item.reason ? (
                <p className="text-sm text-muted-foreground">{item.reason}</p>
              ) : (
                !item.outcome && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button type="button" variant="soft" size="sm" className="h-auto min-h-8 flex-auto whitespace-normal break-keep" disabled={busy} onClick={() => void open(index, item)}>
                      {destination ? destination + '에서 ' : ''}
                      {item.kind === 'themeChange' ? '변경하기' : item.kind === 'openProfile' ? '내 정보 열기' : removal ? '삭제 검토하기' : '검토하기'}
                      {destination && <ArrowRight aria-hidden="true" className="size-3.5 shrink-0" />}
                    </Button>
                  </div>
                )
              )}
            </li>
          );
        })}
        {error && (
          <li role="alert" className="p-3 text-sm text-destructive">
            {error}
          </li>
        )}
      </ol>
      {batchOpen && batchCandidates.length > 0 ? (
        <AiActionBatchModal
          key={batchCandidates.map((c) => c.index).join(',')}
          open={batchOpen}
          ledgerId={ledgerId}
          candidates={batchCandidates}
          onClose={() => setBatchOpen(false)}
          onApplied={(updates) => {
            onChange(items.map((row, idx) => (updates.has(idx) ? { ...row, ...updates.get(idx) } : row)));
          }}
        />
      ) : null}
      {editDrafts ? (
        <AiDraftReviewModal
          open={Boolean(editDrafts)}
          ledgerId={ledgerId}
          items={editDrafts}
          onChangeItems={(nextDrafts) => {
            setEditDrafts(nextDrafts.every((d) => d.saved || d.skippedAtSave) ? null : nextDrafts);
            const savedIndices = new Set(
              nextDrafts
                .filter((d) => d.saved && d.id.startsWith('action-edit:'))
                .map((d) => Number(d.id.slice('action-edit:'.length)))
                .filter(Number.isInteger)
            );
            if (savedIndices.size > 0) {
              onChange(items.map((row, idx) => (savedIndices.has(idx) ? { ...row, outcome: 'saved' } : row)));
            }
          }}
          onIncomeBudgetChanged={onIncomeBudgetChanged}
          onClose={() => setEditDrafts(null)}
        />
      ) : null}
    </>
  );
};
