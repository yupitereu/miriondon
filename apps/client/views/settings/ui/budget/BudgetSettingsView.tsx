'use client';

import { CATEGORY_NATURE_LABELS } from '@repo/domain';
import { SummaryHeroCard, TransactionListHeader, dialog } from '@repo/ui-composition';
import { Badge, Button, Card, NoticeBox, NumberInput, Popover, PopoverContent, PopoverTrigger, cn } from '@repo/ui-core';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { ArrowRight, ArrowUpDown, ChevronRight, CircleHelp, Plus, RotateCcw } from 'lucide-react';
import Link from 'next/link';
import { useRef, useState } from 'react';

import { useSettingsData } from '../shared/SettingsFrame';

import { type CategoryIconKey } from '@/entities/ledger';
import {
  CategoryAddOverlay,
  CategoryBlockingOverlay,
  CategoryDisableOverlay,
  CategoryEditOverlay,
  CategoryIconChip,
  CategoryReorderList,
  buildCategoryUsageSections,
  computeFixedIncomeSummary,
  formatYearlyAverageSpend,
  getCategoryColorValue,
  toSafeInt,
  type CategoryNature,
  type LedgerCategoryItem
} from '@/features/ledger-budget';
import { apiClient } from '@/shared/api';
import { useAssistantReview, showValidationAlert } from '@/shared/lib';
import { formatSignedWon, formatWon } from '@/shared/lib';

const sectionClass = 'rounded-xl border border-border bg-card p-4 sm:p-5';

/** 디자인 앱 기반 분류·기본 예산 설정 뷰. */
export const BudgetSettingsView = () => {
  const { settings } = useSettingsData();
  const queryClient = useQueryClient();
  const ledgerId = settings.ledger.id;
  const canConfigure = settings.ledger.role !== 'member';

  const [draftBudgets, setDraftBudgets] = useState<Record<string, number | null>>({});
  const [invalidBudgetIds, setInvalidBudgetIds] = useState<Set<string>>(() => new Set());
  const [proposedName, setProposedName] = useState<string>();
  const [addition, setAddition] = useState<{ name: string; type: CategoryNature; defaultBudget: string }>();
  const [addOpen, setAddOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<LedgerCategoryItem | null>(null);
  const [disablingCategory, setDisablingCategory] = useState<LedgerCategoryItem | null>(null);
  const [blockingCategory, setBlockingCategory] = useState<LedgerCategoryItem | null>(null);
  const [isReordering, setIsReordering] = useState(false);
  const [orderDraftIds, setOrderDraftIds] = useState<string[]>([]);
  const reviewCompletedRef = useRef<(() => void) | null>(null);

  const invalidateSettings = async () => {
    await Promise.all([queryClient.invalidateQueries({ queryKey: ['ledger-settings', ledgerId] }), queryClient.invalidateQueries({ queryKey: ['ledgers', ledgerId, 'settlement'] })]);
  };

  const handleMutationError = (error: unknown, fallbackTitle: string) => {
    if (axios.isAxiosError(error) && error.response?.status === 401) return;
    const message = axios.isAxiosError(error) ? (error.response?.data as { message?: string } | undefined)?.message : undefined;
    void dialog.alert({ title: fallbackTitle, description: typeof message === 'string' ? message : '잠시 후 다시 시도해 주세요.' });
  };

  const createCategory = useMutation({
    mutationFn: async (payload: { name: string; type: CategoryNature; color: number; iconKey: CategoryIconKey; defaultBudget: string }) =>
      (await apiClient.post(`/ledgers/${ledgerId}/categories`, payload)).data,
    onSuccess: async () => {
      await invalidateSettings();
    },
    onError: (error) => handleMutationError(error, '분류를 추가하지 못했어요')
  });

  const updateCategory = useMutation({
    mutationFn: async (payload: {
      categoryId: string;
      name: string;
      type: CategoryNature;
      order: number;
      status: 'active' | 'inactive';
      color: number;
      iconKey: CategoryIconKey;
      defaultBudget: string;
    }) => {
      const { categoryId, ...body } = payload;
      return (await apiClient.patch(`/ledgers/${ledgerId}/categories/${categoryId}`, body)).data;
    },
    onSuccess: async () => {
      await invalidateSettings();
    },
    onError: (error) => handleMutationError(error, '분류를 수정하지 못했어요')
  });

  const saveDefaultBudgets = useMutation({
    mutationFn: async (budgets: Array<{ categoryId: string; defaultBudget: string }>) => (await apiClient.patch(`/ledgers/${ledgerId}/categories/default-budgets`, { budgets })).data,
    onSuccess: async () => {
      reviewCompletedRef.current?.();
      reviewCompletedRef.current = null;
      await invalidateSettings();
      setDraftBudgets({});
      setInvalidBudgetIds(new Set());
      void dialog.alert({
        title: '기본 예산을 저장했어요',
        description: '신규 생성 월에만 적용되며, 이미 생성된 월 예산은 바뀌지 않아요.'
      });
    },
    onError: (error) => handleMutationError(error, '기본 예산을 저장하지 못했어요')
  });

  const reorderCategories = useMutation({
    mutationFn: async (categoryIds: string[]) => (await apiClient.patch(`/ledgers/${ledgerId}/categories/reorder`, { categoryIds })).data,
    onSuccess: async () => {
      await invalidateSettings();
      setIsReordering(false);
      setOrderDraftIds([]);
    },
    onError: (error) => handleMutationError(error, '분류 순서를 저장하지 못했어요')
  });

  const deleteCategory = useMutation({
    mutationFn: async (categoryId: string) => (await apiClient.delete(`/ledgers/${ledgerId}/categories/${categoryId}`)).data,
    onSuccess: async () => {
      await invalidateSettings();
      setEditingCategory(null);
    },
    onError: (error) => handleMutationError(error, '분류를 삭제하지 못했어요')
  });

  const disableCategory = useMutation({
    mutationFn: async ({ categoryId, transferToCategoryId }: { categoryId: string; transferToCategoryId?: string | null }) =>
      (await apiClient.post(`/ledgers/${ledgerId}/categories/${categoryId}/disable`, { transferToCategoryId: transferToCategoryId ?? null })).data,
    onSuccess: async (_data, variables) => {
      await invalidateSettings();
      setDraftBudgets((prev) => {
        const next = { ...prev };
        delete next[variables.categoryId];
        return next;
      });
      setEditingCategory(null);
      setDisablingCategory(null);
    },
    onError: (error) => handleMutationError(error, '분류를 비활성화하지 못했어요')
  });

  const allCategories = settings.categories;
  const activeCategories = allCategories.filter((item) => item.status === 'active');
  const disabledCategories = allCategories.filter((item) => item.status !== 'active');
  const hasLastYearAverage = activeCategories.some((item) => item.lastYearMonthlyAverageSpend !== null);
  const orderedActiveCategories = isReordering
    ? orderDraftIds.map((id) => activeCategories.find((item) => item.id === id)).filter((item): item is LedgerCategoryItem => Boolean(item))
    : activeCategories;

  const getDraftBudget = (category: LedgerCategoryItem): number | null => (category.id in draftBudgets ? (draftBudgets[category.id] ?? null) : toSafeInt(category.defaultBudget));
  const hasDefaultBudgetChanges = activeCategories.some((item) => (getDraftBudget(item) ?? 0) !== toSafeInt(item.defaultBudget));

  const { hasFixedIncome, total: fixedIncomeTotal } = computeFixedIncomeSummary(settings.recurringRules);
  const activeDefaultBudgetTotal = activeCategories.reduce((sum, item) => sum + (getDraftBudget(item) ?? 0), 0);
  const difference = hasFixedIncome ? fixedIncomeTotal - activeDefaultBudgetTotal : null;

  const diffValueText = !hasFixedIncome || difference === null ? '—' : difference === 0 ? '0원' : difference > 0 ? `+${formatWon(difference)}` : formatSignedWon(difference);
  const diffDescriptionText =
    !hasFixedIncome || difference === null
      ? '고정 수입을 등록하면 예산 총액과 바로 비교해 드려요.'
      : difference === 0
        ? '고정 수입을 기본 예산에 모두 배분했어요.'
        : difference > 0
          ? '고정 수입 중 아직 예산으로 배분하지 않은 여유 금액이에요.'
          : '기본 예산이 고정 수입보다 많아요. 추가 수입이 없다면 예산을 줄여보세요.';

  const handleDraftBudgetChange = (categoryId: string, next: number | null) => {
    setDraftBudgets((prev) => ({ ...prev, [categoryId]: next }));
    setInvalidBudgetIds((prev) => {
      if (!prev.has(categoryId)) return prev;
      const copy = new Set(prev);
      copy.delete(categoryId);
      return copy;
    });
  };

  const handleDraftBudgetBlur = (categoryId: string) => {
    const category = allCategories.find((item) => item.id === categoryId);
    if (category && getDraftBudget(category) === null) {
      handleDraftBudgetChange(categoryId, 0);
    }
  };

  const handleSaveDefaultBudgets = async () => {
    if (!canConfigure || !hasDefaultBudgetChanges) return;
    const badIds = new Set<string>();
    const badNames: string[] = [];
    for (const item of activeCategories) {
      const value = getDraftBudget(item) ?? 0;
      if (!Number.isSafeInteger(value) || value < 0) {
        badIds.add(item.id);
        badNames.push(item.name);
      }
    }
    if (badIds.size > 0) {
      setInvalidBudgetIds(badIds);
      void showValidationAlert(
        badNames.map((name) => `${name}: 0원 이상의 정수로 입력해 주세요.`),
        '입력값을 확인해 주세요'
      );
      return;
    }

    if (hasFixedIncome && difference !== null && difference !== 0) {
      const confirmed = await dialog.confirm({
        title: '이대로 저장할까요?',
        description:
          difference > 0
            ? `기본 예산 총액이 고정 수입보다 ${formatWon(difference)} 적어요.\n남는 금액은 추후 분류별로 배분하거나 미배분으로 둘 수 있어요.`
            : `기본 예산 총액이 고정 수입보다 ${formatWon(-difference)} 많아요.`,
        confirmText: '저장',
        cancelText: '취소',
        variant: 'destructive'
      });
      if (!confirmed) return;
    }

    saveDefaultBudgets.mutate(
      activeCategories.map((item) => ({
        categoryId: item.id,
        defaultBudget: String(getDraftBudget(item) ?? 0)
      }))
    );
  };

  const handleEditSubmit = async (category: LedgerCategoryItem, payload: { name: string; type: CategoryNature; color: number; iconKey: CategoryIconKey }): Promise<boolean> => {
    if (payload.name.trim() === category.name && payload.type === category.type && payload.color === category.color && payload.iconKey === category.iconKey) return true;
    if (payload.type !== category.type) {
      const confirmed = await dialog.confirm({
        title: '분류 유형을 변경할까요?',
        description: '과거·현재·미래 모든 월의 소비성 지출과 저축성 지출 통계가 다시 집계돼요.',
        confirmText: '변경',
        cancelText: '취소'
      });
      if (!confirmed) return false;
    }
    try {
      await updateCategory.mutateAsync({
        categoryId: category.id,
        name: payload.name,
        type: payload.type,
        order: category.order,
        status: category.status === 'inactive' ? 'inactive' : 'active',
        color: payload.color,
        iconKey: payload.iconKey,
        defaultBudget: String(getDraftBudget(category) ?? 0)
      });
      return true;
    } catch {
      return false;
    }
  };

  const handleDeleteUnused = async (category: LedgerCategoryItem) => {
    if (!canConfigure) return;
    const confirmed = await dialog.confirm({
      title: `'${category.name}' 분류를 삭제할까요?`,
      description: '연결된 거래·고정 거래·할부 이력이 없어 완전히 삭제할 수 있어요.',
      confirmText: '삭제',
      variant: 'destructive'
    });
    if (!confirmed) return;
    deleteCategory.mutate(category.id);
  };

  const handleRequestDisable = async (category: LedgerCategoryItem) => {
    if (!canConfigure) return;
    const blockingSections = buildCategoryUsageSections(category, settings.recurringRules);
    if (blockingSections.length > 0) {
      setEditingCategory(null);
      setBlockingCategory(category);
      return;
    }

    const targets = activeCategories.filter((item) => item.id !== category.id);
    if (targets.length === 0) {
      void dialog.alert({ title: '비활성화할 수 없어요', description: '잔여금을 정산하거나 사용할 수 있는 다른 활성 분류가 최소 1개 필요해요.' });
      return;
    }

    if (toSafeInt(category.currentMonthRemaining) === 0) {
      const confirmed = await dialog.confirm({
        title: `'${category.name}' 분류를 비활성화할까요?`,
        description: '기본 예산은 0원이 되며 과거 거래와 통계는 그대로 유지돼요. 비활성화 중에는 이 분류의 과거 거래·예산·초기 이월금을 수정할 수 없고, 수정이 필요하면 다시 활성화해야 해요.',
        confirmText: '비활성화',
        variant: 'destructive'
      });
      if (!confirmed) return;
      disableCategory.mutate({ categoryId: category.id, transferToCategoryId: null });
      return;
    }

    setEditingCategory(null);
    setDisablingCategory(category);
  };

  const handleRestoreCategory = async (category: LedgerCategoryItem) => {
    if (!canConfigure) return;
    const confirmed = await dialog.confirm({
      title: `'${category.name}' 분류를 다시 활성화할까요?`,
      description: '활성화 직후 기본 예산은 0원이며 목록에서 원하는 예산을 입력해 저장할 수 있어요.',
      confirmText: '활성화'
    });
    if (!confirmed) return;
    await updateCategory.mutateAsync({
      categoryId: category.id,
      name: category.name,
      type: (category.type as CategoryNature) ?? 'consumption',
      order: category.order,
      status: 'active',
      color: category.color,
      iconKey: (category.iconKey as CategoryIconKey) ?? 'tag',
      defaultBudget: '0'
    });
    setDraftBudgets((prev) => ({ ...prev, [category.id]: 0 }));
  };

  const resolveProposedOrderIds = (proposedText: string | null | undefined, targetId?: string | null): string[] => {
    const defaultIds = activeCategories.map((item) => item.id);
    if (!proposedText?.trim()) return defaultIds;
    const trimmed = proposedText.trim();
    if (targetId && /^[1-9]\d*$/.test(trimmed)) {
      const fromIndex = defaultIds.indexOf(targetId);
      if (fromIndex >= 0) {
        const toIndex = Math.min(Number(trimmed), defaultIds.length) - 1;
        const reordered = [...defaultIds];
        const [moved] = reordered.splice(fromIndex, 1);
        if (moved) {
          reordered.splice(toIndex, 0, moved);
          return reordered;
        }
      }
    }
    const byName = new Map(activeCategories.map((item) => [item.name.trim(), item.id]));
    const tokens = trimmed
      .split(/[\n,>→]+/)
      .map((token) => token.replace(/^\d+[.)]\s*/, '').trim())
      .filter(Boolean);
    const ordered: string[] = [];
    const seen = new Set<string>();
    for (const token of tokens) {
      const matchedId = byName.get(token);
      if (matchedId && !seen.has(matchedId)) {
        ordered.push(matchedId);
        seen.add(matchedId);
      }
    }
    if (ordered.length === 0) return defaultIds;
    for (const id of defaultIds) {
      if (!seen.has(id)) ordered.push(id);
    }
    return ordered;
  };

  const handleStartReorder = (proposedIds?: string[]) => {
    if (!canConfigure || activeCategories.length < 2) return;
    setOrderDraftIds(proposedIds && proposedIds.length === activeCategories.length ? proposedIds : activeCategories.map((item) => item.id));
    setIsReordering(true);
  };

  const moveOrderDraft = (fromIndex: number, toIndex: number) => {
    setOrderDraftIds((prev) => {
      if (toIndex < 0 || toIndex >= prev.length || fromIndex === toIndex) return prev;
      const next = [...prev];
      const [moved] = next.splice(fromIndex, 1);
      if (!moved) return prev;
      next.splice(toIndex, 0, moved);
      return next;
    });
  };

  const moveOrderDraftToGap = (sourceId: string, gapIndex: number) => {
    const fromIndex = orderDraftIds.indexOf(sourceId);
    if (fromIndex < 0) return;
    const targetIndex = fromIndex < gapIndex ? gapIndex - 1 : gapIndex;
    moveOrderDraft(fromIndex, targetIndex);
  };

  useAssistantReview(settings.ledger.id, ['defaultBudget', 'categoryCreate', 'categoryEdit', 'categoryOrder', 'categoryDelete', 'categoryDisable', 'categoryRestore'], (action) => {
    if (!canConfigure) return;
    if (action.kind === 'categoryCreate') {
      if (addOpen) return void dialog.alert({ title: '먼저 작성 중인 분류를 저장하거나 취소해 주세요.' });
      setAddition(action.value ? { name: action.value, type: action.categoryType ?? 'consumption', defaultBudget: action.defaultBudget ?? '0' } : undefined);
      return setAddOpen(true);
    }
    setProposedName(action.kind === 'categoryEdit' && action.field === 'name' && action.value ? action.value : undefined);
    if (action.kind === 'categoryOrder') return handleStartReorder(resolveProposedOrderIds(action.value, action.targetId));
    const category = allCategories.find((row) => row.id === action.targetId);
    if (!category) return;
    switch (action.kind) {
      case 'categoryDelete':
        void handleDeleteUnused(category);
        break;
      case 'categoryRestore':
        void handleRestoreCategory(category);
        break;
      case 'categoryDisable':
        void handleRequestDisable(category);
        break;
      case 'defaultBudget': {
        const proposals = action.budgetItems ?? [action];
        const nextUpdates: Record<string, number> = {};
        let firstMatchedId: string | null = null;
        for (const proposal of proposals) {
          if (!proposal.targetId || proposal.after == null) continue;
          const amount = Number(proposal.after);
          if (!Number.isSafeInteger(amount) || amount < 0) continue;
          if (!activeCategories.some((row) => row.id === proposal.targetId)) continue;
          nextUpdates[proposal.targetId] = amount;
          if (!firstMatchedId) firstMatchedId = proposal.targetId;
        }
        if (Object.keys(nextUpdates).length > 0) {
          setDraftBudgets((prev) => ({ ...prev, ...nextUpdates }));
          setInvalidBudgetIds((prev) => {
            if (prev.size === 0) return prev;
            const copy = new Set(prev);
            for (const id of Object.keys(nextUpdates)) copy.delete(id);
            return copy;
          });
          reviewCompletedRef.current = action.onCompleted ?? null;
        }
        const scrollId = firstMatchedId ?? category.id;
        Array.from(document.querySelectorAll<HTMLElement>('[data-budget-id]'))
          .find((el) => el.dataset.budgetId === scrollId && el.getClientRects().length)
          ?.scrollIntoView({ block: 'center' });
        break;
      }
      default:
        setEditingCategory(category);
    }
  });

  const settlementTargets = disablingCategory ? activeCategories.filter((item) => item.id !== disablingCategory.id) : [];

  return (
    <div className="flex flex-col gap-5">
      {!canConfigure ? <NoticeBox variant="warning">분류·예산 설정을 볼 수는 있지만, 현재 권한(구성원)으로는 수정할 수 없어요.</NoticeBox> : null}

      {/* 상단 고정 수입 대비 기본 예산 비교 요약 히어로 카드 */}
      <SummaryHeroCard
        variant="hero-income"
        aria-label="기본 예산 요약"
        title="고정 수입 대비 차액"
        action={
          !hasFixedIncome ? (
            <Link
              href="/income/fixed"
              className="inline-flex items-center gap-1 rounded-full border border-hero-foreground/25 bg-hero-foreground/15 px-3 py-1 text-xs font-semibold text-hero-foreground transition-colors hover:bg-hero-foreground/25 focus-visible:outline-2 focus-visible:outline-hero-foreground"
            >
              고정 수입 설정 <ArrowRight aria-hidden="true" className="size-3.5" />
            </Link>
          ) : difference !== null ? (
            <span className="rounded-full border border-hero-foreground/25 bg-hero-foreground/15 px-2.5 py-0.5 text-[11px] font-semibold text-hero-foreground">
              {difference === 0 ? '일치' : difference > 0 ? '추가 배정 필요' : '초과 배정'}
            </span>
          ) : null
        }
        value={diffValueText}
        subContent={<p className="text-xs text-hero-foreground/85 break-keep">{diffDescriptionText}</p>}
        items={[
          { label: '고정 수입 합계', value: hasFixedIncome ? formatWon(fixedIncomeTotal) : '미등록' },
          { label: '기본 예산 총액', value: formatWon(activeDefaultBudgetTotal) }
        ]}
      />

      {/* 활성 분류 · 기본 예산 */}
      <Card padding="none" className="gap-0 overflow-hidden" aria-label="분류 및 기본 예산 관리">
        <TransactionListHeader
          title="분류 · 기본 예산"
          count={activeCategories.length}
          trailing={
            isReordering ? (
              <div className="flex shrink-0 items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={reorderCategories.isPending}
                  onClick={() => {
                    setIsReordering(false);
                    setOrderDraftIds([]);
                  }}
                >
                  취소
                </Button>
                <Button type="button" variant="primary" size="sm" disabled={reorderCategories.isPending} onClick={() => reorderCategories.mutate(orderDraftIds)}>
                  {reorderCategories.isPending ? '저장 중…' : '완료'}
                </Button>
              </div>
            ) : (
              <div className="flex shrink-0 items-center gap-1.5">
                {activeCategories.length > 1 ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    aria-label="분류 순서 변경"
                    className="shrink-0 px-2.5 sm:px-3"
                    disabled={!canConfigure}
                    onClick={() => handleStartReorder()}
                  >
                    <ArrowUpDown className="size-3.5" />
                    <span>순서 변경</span>
                  </Button>
                ) : null}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-label="분류 추가"
                  className="shrink-0 px-3 min-[380px]:px-3"
                  disabled={!canConfigure || addOpen}
                  onClick={() => setAddOpen(true)}
                >
                  <Plus className="size-4" /> 추가
                </Button>
              </div>
            )
          }
        />

        <CategoryAddOverlay
          key={addOpen ? 'add' : 'closed'}
          proposal={addition}
          open={addOpen}
          onOpenChange={(open) => {
            setAddOpen(open);
            if (!open) setAddition(undefined);
          }}
          categories={allCategories}
          isPending={createCategory.isPending}
          onSubmit={async (payload) => {
            try {
              await createCategory.mutateAsync(payload);
              return true;
            } catch {
              return false;
            }
          }}
        />

        {isReordering ? (
          <div className="p-4 sm:p-5">
            <CategoryReorderList
              orderedCategories={orderedActiveCategories}
              allCategories={allCategories}
              orderDraftIds={orderDraftIds}
              getDraftBudget={getDraftBudget}
              onMove={moveOrderDraft}
              onMoveToGap={moveOrderDraftToGap}
            />
          </div>
        ) : (
          <>
            {/* 모바일 목록 */}
            <div className="divide-y divide-border md:hidden">
              {activeCategories.map((category) => {
                const originalBudget = toSafeInt(category.defaultBudget);
                const currentBudget = getDraftBudget(category);
                const isValidInt = currentBudget !== null && Number.isSafeInteger(currentBudget);
                const delta = isValidInt ? currentBudget - originalBudget : 0;
                const adjustedValue = difference !== null && difference !== 0 && isValidInt ? currentBudget + difference : null;
                const canApplyDifference = canConfigure && adjustedValue !== null && adjustedValue >= 0;
                const colorValue = getCategoryColorValue(category.color, allCategories.indexOf(category));
                return (
                  <div key={category.id} data-budget-id={category.id} className="flex flex-col gap-section-gap p-3">
                    <button
                      type="button"
                      disabled={!canConfigure}
                      aria-label={`${category.name} 수정`}
                      onClick={() => setEditingCategory(category)}
                      className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-md text-left transition-colors hover:bg-muted/35 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-default disabled:hover:bg-transparent"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <CategoryIconChip name={category.name} iconKey={category.iconKey} color={colorValue} />
                        <strong className="truncate text-sm font-bold text-foreground">{category.name}</strong>
                        <Badge size="sm" variant={category.type === 'saving_investment' ? 'income' : 'neutral'} className="shrink-0">
                          {category.type === 'saving_investment' ? CATEGORY_NATURE_LABELS.saving_investment : CATEGORY_NATURE_LABELS.consumption}
                        </Badge>
                      </span>
                      {canConfigure ? <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" /> : null}
                    </button>

                    <div className="flex flex-col gap-1 text-xs tabular-nums">
                      <div className="flex items-center justify-between gap-2 text-muted-foreground">
                        <span>기존 기본 예산</span>
                        <span className={cn('font-semibold', delta !== 0 ? 'text-primary' : 'text-foreground')}>
                          {delta !== 0 ? `${formatWon(originalBudget)} (${formatSignedWon(delta)})` : formatWon(originalBudget)}
                        </span>
                      </div>
                      {category.lastYearMonthlyAverageSpend !== null ? (
                        <div className="flex items-center justify-between gap-2 text-muted-foreground">
                          <span className="inline-flex items-center gap-1">
                            <span>전년 평균 지출</span>
                            <Popover>
                              <PopoverTrigger asChild>
                                <button
                                  type="button"
                                  aria-label="전년 평균 지출 산정 기준 안내"
                                  className="-my-1 inline-flex size-5 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                                >
                                  <CircleHelp aria-hidden="true" className="size-3" />
                                </button>
                              </PopoverTrigger>
                              <PopoverContent align="start" className="w-56 p-3 text-left text-xs leading-relaxed text-foreground break-keep">
                                전년도(1월~12월) 중 지출이 발생한 월 기준 평균이에요.
                              </PopoverContent>
                            </Popover>
                          </span>
                          <span className="font-semibold text-foreground">{formatYearlyAverageSpend(category.lastYearMonthlyAverageSpend)}</span>
                        </div>
                      ) : null}
                      <div className="flex items-center justify-between gap-2 text-muted-foreground">
                        <span className="inline-flex items-center gap-1">
                          <span>올해 평균 지출</span>
                          <Popover>
                            <PopoverTrigger asChild>
                              <button
                                type="button"
                                aria-label="올해 평균 지출 산정 기준 안내"
                                className="-my-1 inline-flex size-5 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                              >
                                <CircleHelp aria-hidden="true" className="size-3" />
                              </button>
                            </PopoverTrigger>
                            <PopoverContent align="start" className="w-56 p-3 text-left text-xs leading-relaxed text-foreground break-keep">
                              올해 완료된 월(당월 제외) 기준 지출 평균이에요.
                            </PopoverContent>
                          </Popover>
                        </span>
                        <span className={cn('font-semibold', category.yearlyMonthlyAverageSpend !== null ? 'text-primary' : 'text-muted-foreground')}>
                          {formatYearlyAverageSpend(category.yearlyMonthlyAverageSpend)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-muted-foreground">
                        <span>당월 지출</span>
                        <span className={cn('font-semibold', toSafeInt(category.currentMonthSpent) > 0 ? 'text-foreground' : 'text-muted-foreground')}>
                          {formatWon(toSafeInt(category.currentMonthSpent))}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label htmlFor={`mobile-budget-${category.id}`} className="shrink-0 text-xs text-muted-foreground">
                        기본 예산
                      </label>
                      <div className="ml-auto flex items-center gap-1.5">
                        {canApplyDifference && adjustedValue !== null && difference !== null ? (
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => handleDraftBudgetChange(category.id, adjustedValue)}
                            className="h-7 min-h-7 shrink-0 px-2 py-0 text-[11px] text-primary shadow-none tabular-nums hover:text-primary"
                          >
                            {difference > 0 ? `+${formatWon(difference)}` : formatSignedWon(difference)}
                          </Button>
                        ) : null}
                        <NumberInput
                          id={`mobile-budget-${category.id}`}
                          size="md"
                          placeholder="0"
                          suffix="원"
                          disabled={!canConfigure}
                          wrapperClassName="w-36 shrink-0 sm:w-40"
                          value={getDraftBudget(category)}
                          invalid={invalidBudgetIds.has(category.id)}
                          onValueChange={(next) => handleDraftBudgetChange(category.id, next)}
                          onBlur={() => handleDraftBudgetBlur(category.id)}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* 태블릿/PC 테이블 */}
            <div className="hidden md:block">
              <table className="w-full border-collapse text-sm">
                <thead className="bg-muted/40 text-xs text-muted-foreground">
                  <tr className="border-b border-border">
                    <th scope="col" className="px-3 py-list-y text-left font-medium whitespace-nowrap">
                      분류
                    </th>
                    {hasLastYearAverage ? (
                      <th scope="col" className="w-24 px-2 py-list-y text-right font-medium whitespace-nowrap lg:w-32">
                        <div className="inline-flex items-center justify-end gap-1">
                          <span>전년 평균 지출</span>
                          <Popover>
                            <PopoverTrigger asChild>
                              <button
                                type="button"
                                aria-label="전년 평균 지출 산정 기준 안내"
                                className="-my-1 inline-flex size-5 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                              >
                                <CircleHelp aria-hidden="true" className="size-3" />
                              </button>
                            </PopoverTrigger>
                            <PopoverContent align="end" className="w-56 p-3 text-left text-xs leading-relaxed text-foreground break-keep">
                              전년도(1월~12월) 중 지출이 발생한 월 기준 평균이에요.
                            </PopoverContent>
                          </Popover>
                        </div>
                      </th>
                    ) : null}
                    <th scope="col" className="w-32 px-2 py-list-y text-right font-medium whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1">
                        <span>올해 평균 지출</span>
                        <Popover>
                          <PopoverTrigger asChild>
                            <button
                              type="button"
                              aria-label="올해 평균 지출 산정 기준 안내"
                              className="-my-1 inline-flex size-5 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                            >
                              <CircleHelp aria-hidden="true" className="size-3" />
                            </button>
                          </PopoverTrigger>
                          <PopoverContent align="end" className="w-56 p-3 text-left text-xs leading-relaxed text-foreground break-keep">
                            올해 완료된 월(당월 제외) 기준 지출 평균이에요.
                          </PopoverContent>
                        </Popover>
                      </div>
                    </th>
                    <th scope="col" className="w-24 px-2 py-list-y text-right font-medium whitespace-nowrap">
                      당월 지출
                    </th>
                    <th scope="col" className="w-24 px-2 py-list-y text-right font-medium whitespace-nowrap lg:w-28">
                      기존 예산
                    </th>
                    <th scope="col" className="w-48 px-3 py-list-y text-right font-medium whitespace-nowrap lg:w-56">
                      기본 예산
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {activeCategories.map((category) => {
                    const originalBudget = toSafeInt(category.defaultBudget);
                    const currentBudget = getDraftBudget(category);
                    const isValidInt = currentBudget !== null && Number.isSafeInteger(currentBudget);
                    const delta = isValidInt ? currentBudget - originalBudget : 0;
                    const adjustedValue = difference !== null && difference !== 0 && isValidInt ? currentBudget + difference : null;
                    const canApplyDifference = canConfigure && adjustedValue !== null && adjustedValue >= 0;
                    const colorValue = getCategoryColorValue(category.color, allCategories.indexOf(category));
                    return (
                      <tr
                        key={category.id}
                        data-budget-id={category.id}
                        onClick={(event) => {
                          if (!canConfigure) return;
                          if ((event.target as HTMLElement).closest('input, button, label, a')) return;
                          setEditingCategory(category);
                        }}
                        className={cn('transition-colors', canConfigure && 'cursor-pointer hover:bg-muted/35')}
                      >
                        <td className="px-3 py-list-y">
                          <button
                            type="button"
                            disabled={!canConfigure}
                            aria-label={`${category.name} 수정`}
                            onClick={() => setEditingCategory(category)}
                            className="flex cursor-pointer items-center gap-2 rounded-md text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-default"
                          >
                            <CategoryIconChip name={category.name} iconKey={category.iconKey} color={colorValue} />
                            <span className="font-semibold whitespace-nowrap text-foreground">{category.name}</span>
                            <Badge size="sm" variant={category.type === 'saving_investment' ? 'income' : 'neutral'} className="hidden shrink-0 lg:inline-flex">
                              {category.type === 'saving_investment' ? CATEGORY_NATURE_LABELS.saving_investment : CATEGORY_NATURE_LABELS.consumption}
                            </Badge>
                          </button>
                        </td>
                        {hasLastYearAverage ? (
                          <td className="px-2 py-list-y text-right text-xs font-semibold tabular-nums">
                            <span className={category.lastYearMonthlyAverageSpend !== null ? 'text-foreground' : 'text-muted-foreground'}>
                              {formatYearlyAverageSpend(category.lastYearMonthlyAverageSpend)}
                            </span>
                          </td>
                        ) : null}
                        <td className="px-2 py-list-y text-right text-xs font-semibold tabular-nums">
                          <span className={category.yearlyMonthlyAverageSpend !== null ? 'text-primary' : 'text-muted-foreground'}>{formatYearlyAverageSpend(category.yearlyMonthlyAverageSpend)}</span>
                        </td>
                        <td className="px-2 py-list-y text-right text-xs font-semibold tabular-nums">
                          <span className={toSafeInt(category.currentMonthSpent) > 0 ? 'text-foreground' : 'text-muted-foreground'}>{formatWon(toSafeInt(category.currentMonthSpent))}</span>
                        </td>
                        <td className="px-2 py-list-y text-right tabular-nums">
                          <div className="flex flex-col items-end">
                            <span className="font-medium text-foreground whitespace-nowrap">{formatWon(originalBudget)}</span>
                            {delta !== 0 ? (
                              <span className={cn('text-[11px] font-semibold whitespace-nowrap', delta > 0 ? 'text-primary' : 'text-muted-foreground')}>{formatSignedWon(delta)}</span>
                            ) : null}
                          </div>
                        </td>
                        <td className="px-3 py-2">
                          <div className="flex items-center justify-end gap-1.5">
                            {canApplyDifference && adjustedValue !== null && difference !== null ? (
                              <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                onClick={() => handleDraftBudgetChange(category.id, adjustedValue)}
                                className="h-7 min-h-7 shrink-0 px-2 py-0 text-[11px] text-primary shadow-none tabular-nums hover:text-primary"
                              >
                                {difference > 0 ? `+${formatWon(difference)}` : formatSignedWon(difference)}
                              </Button>
                            ) : null}
                            <NumberInput
                              aria-label={`${category.name} 기본 예산`}
                              size="md"
                              placeholder="0"
                              suffix="원"
                              disabled={!canConfigure}
                              wrapperClassName="w-36 shrink-0"
                              value={getDraftBudget(category)}
                              invalid={invalidBudgetIds.has(category.id)}
                              onValueChange={(next) => handleDraftBudgetChange(category.id, next)}
                              onBlur={() => handleDraftBudgetBlur(category.id)}
                            />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Card>

      {!isReordering ? (
        <div className="sticky bottom-[calc(var(--spacing-bottom-nav)+0.75rem+env(safe-area-inset-bottom))] z-30 flex items-center gap-2 md:static md:justify-end">
          <Button
            type="button"
            variant="outline"
            size="md"
            disabled={!canConfigure || saveDefaultBudgets.isPending || !hasDefaultBudgetChanges}
            onClick={() => {
              setDraftBudgets({});
              setInvalidBudgetIds(new Set());
            }}
            className="flex-1 gap-1.5 bg-card shadow-md md:flex-none md:min-w-28 md:shadow-none"
          >
            <RotateCcw aria-hidden="true" className="size-3.5" />
            원래대로
          </Button>
          <Button
            type="button"
            variant="primary"
            size="md"
            className="flex-1 shadow-md md:flex-none md:min-w-28 md:shadow-none"
            disabled={!canConfigure || saveDefaultBudgets.isPending || !hasDefaultBudgetChanges}
            onClick={() => void handleSaveDefaultBudgets()}
          >
            {saveDefaultBudgets.isPending ? '저장 중…' : '저장'}
          </Button>
        </div>
      ) : null}

      {/* 비활성화된 분류 */}
      {disabledCategories.length > 0 ? (
        <section className={sectionClass} aria-label="비활성화된 분류 목록">
          <h2 className="mb-3 text-base font-bold">비활성화된 분류</h2>
          <div className="divide-y divide-border overflow-hidden rounded-lg border border-border">
            {disabledCategories.map((category) => (
              <div key={category.id} className="flex min-h-11 items-center justify-between gap-3 px-3 py-list-y">
                <div className="flex min-w-0 items-center gap-2">
                  <span aria-hidden="true" className="size-3 shrink-0 rounded-full" style={{ backgroundColor: getCategoryColorValue(category.color, allCategories.indexOf(category)) }} />
                  <span className="truncate text-sm font-semibold text-muted-foreground">{category.name}</span>
                  <Badge variant="neutral">비활성</Badge>
                </div>
                <Button type="button" size="sm" variant="outline" disabled={!canConfigure || updateCategory.isPending} onClick={() => void handleRestoreCategory(category)}>
                  <RotateCcw className="size-3.5" /> 재활성화
                </Button>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <CategoryEditOverlay
        key={editingCategory?.id ?? 'none'}
        proposedName={proposedName}
        category={editingCategory}
        categories={allCategories}
        recurringRules={settings.recurringRules}
        isPending={updateCategory.isPending || deleteCategory.isPending || disableCategory.isPending}
        onClose={() => {
          setEditingCategory(null);
          setProposedName(undefined);
        }}
        onSubmit={handleEditSubmit}
        onDeleteUnused={(category) => void handleDeleteUnused(category)}
        onRequestDisable={(category) => void handleRequestDisable(category)}
      />

      <CategoryDisableOverlay
        key={disablingCategory?.id ?? 'disable-none'}
        category={disablingCategory}
        settlementTargets={settlementTargets}
        isPending={disableCategory.isPending}
        onClose={() => setDisablingCategory(null)}
        onConfirm={(categoryId, transferToCategoryId) => disableCategory.mutate({ categoryId, transferToCategoryId })}
      />

      <CategoryBlockingOverlay category={blockingCategory} recurringRules={settings.recurringRules} onClose={() => setBlockingCategory(null)} />
    </div>
  );
};
