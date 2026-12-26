'use client';

import { CATEGORY_NATURE_LABELS, CATEGORY_NATURE_OPTIONS } from '@repo/domain';
import {
  ResponsiveOverlay,
  ResponsiveOverlayBody,
  ResponsiveOverlayContent,
  ResponsiveOverlayDescription,
  ResponsiveOverlayFooter,
  ResponsiveOverlayHeader,
  ResponsiveOverlayTitle
} from '@repo/ui-composition';
import { Badge, Button, Input, NumberInput, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, cn } from '@repo/ui-core';
import { ArrowRight, Check, Plus } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useState } from 'react';

import {
  CATEGORY_COLOR_PICKER_INDICES,
  CATEGORY_COLORS,
  RECOMMENDED_CATEGORY_NAMES,
  buildCategoryUsageSections,
  canHardDeleteCategory,
  toSafeInt,
  type CategoryNature,
  type LedgerCategoryItem,
  type LedgerRecurringRuleItem
} from '../model/category-budget';

import { CategoryIcon, CategoryIconPicker, getCategoryIconKeyByName, type CategoryIconKey } from '@/entities/ledger';
import { formatWon } from '@/shared/lib';
import { useDeferredOverlayClose } from '@/shared/ui';
import { useUnsavedChanges } from '@/shared/ui';

/** 소비 / 저축·투자 분류 유형 선택기. */
const CategoryNatureSelector = ({ value, onChange }: { value: CategoryNature; onChange: (next: CategoryNature) => void }) => (
  <div role="group" aria-label="분류 유형" className="flex flex-col gap-1.5">
    <span className="text-xs font-semibold text-foreground">분류 유형</span>
    <div className="grid grid-cols-2 gap-1.5">
      {CATEGORY_NATURE_OPTIONS.map((option) => {
        const active = value === option.value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option.value)}
            className={cn(
              'min-h-control-md cursor-pointer rounded-lg border px-3 text-xs font-semibold transition-colors',
              active ? 'border-primary bg-primary-tint text-primary' : 'border-border bg-card text-muted-foreground hover:text-foreground'
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
    <p className="text-[11px] leading-snug text-muted-foreground break-keep">예금·적금·투자 등 저축성 지출도 남은 예산에서는 차감되지만, 결산·지출 합계에서는 소비성 지출과 분리해 보여줘요.</p>
  </div>
);

/** 28색 분류 팔레트 선택기. */
const CategoryColorPicker = ({ value, onChange }: { value: number; onChange: (next: number) => void }) => (
  <fieldset className="flex flex-col gap-2">
    <legend className="mb-1 text-xs font-semibold text-foreground">색상</legend>
    <div className="grid grid-cols-7 gap-1">
      {CATEGORY_COLOR_PICKER_INDICES.map((index) => {
        const color = CATEGORY_COLORS[index];
        if (!color) return null;
        const isLight = 'isLight' in color && color.isLight;
        const isDark = 'isDark' in color && color.isDark;
        return (
          <button
            key={color.name}
            type="button"
            aria-label={color.name}
            aria-pressed={value === index}
            onClick={() => onChange(index)}
            className="flex h-10 w-full cursor-pointer items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-primary"
          >
            <span
              className={cn(
                'flex size-7 items-center justify-center rounded-full',
                isLight && 'ring-1 ring-inset ring-black/10',
                isDark && 'dark:ring-1 dark:ring-inset dark:ring-white/20'
              )}
              style={{ backgroundColor: color.value }}
            >
              {value === index ? <Check className={cn('size-4', isLight ? 'text-slate-900' : index < 5 ? 'text-background' : 'text-white')} strokeWidth={3} /> : null}
            </span>
          </button>
        );
      })}
    </div>
  </fieldset>
);

/** 새 분류 추가 모달. */
export const CategoryAddOverlay = ({
  proposal,
  open,
  onOpenChange,
  categories,
  isPending,
  onSubmit
}: {
  proposal?: { name: string; type: CategoryNature; defaultBudget: string };
  open: boolean;
  onOpenChange: (open: boolean) => void;
  categories: readonly LedgerCategoryItem[];
  isPending: boolean;
  onSubmit: (payload: { name: string; type: CategoryNature; color: number; iconKey: CategoryIconKey; defaultBudget: string }) => Promise<boolean>;
}) => {
  const [name, setName] = useState(proposal?.name ?? '');
  const [budget, setBudget] = useState<number | null>(() => Number(proposal?.defaultBudget ?? 0));
  const [editing, setEditing] = useState(false);
  const revealProposal = useCallback((node: HTMLElement | null) => {
    node?.scrollIntoView?.({ block: 'nearest' });
  }, []);
  const [nature, setNature] = useState<CategoryNature>(proposal?.type ?? 'consumption');
  const [color, setColor] = useState(() => categories.length % CATEGORY_COLORS.length);
  const [iconKey, setIconKey] = useState<CategoryIconKey>(() => (proposal ? getCategoryIconKeyByName(proposal.name) : 'tag'));
  const [invalid, setInvalid] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  useUnsavedChanges(open && Boolean(name.trim() || nature !== 'consumption' || color !== categories.length % CATEGORY_COLORS.length || iconKey !== 'tag'));

  const availableQuickAdds = RECOMMENDED_CATEGORY_NAMES.filter((item) => !categories.some((category) => category.name === item));

  const handleClose = (nextOpen: boolean) => {
    if (!nextOpen) {
      setName('');
      setNature('consumption');
      setIconKey('tag');
      setInvalid(false);
      setErrorText(null);
    } else {
      setColor(categories.length % CATEGORY_COLORS.length);
    }
    onOpenChange(nextOpen);
  };

  const handleSubmit = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setInvalid(true);
      setErrorText('분류명을 입력해 주세요.');
      return;
    }
    if (categories.some((item) => item.name === trimmed)) {
      setInvalid(true);
      setErrorText(`'${trimmed}' 분류가 이미 있어요.`);
      return;
    }
    if (budget !== null && (!Number.isSafeInteger(budget) || budget < 0 || budget > 999999999999999)) {
      setErrorText('기본 예산은 0원 이상 15자리 이내로 입력해 주세요.');
      return;
    }
    const ok = await onSubmit({ name: trimmed, type: nature, color, iconKey, defaultBudget: String(budget ?? 0) });
    if (ok) handleClose(false);
  };

  // 저장 전에는 실제 분류나 예산 합계에 포함하지 않는다. 직접 추가와 동일한 검증과 생성 요청을 사용한다.
  if (open && proposal && !editing)
    return (
      <section aria-label="새 분류 검토" className="mb-4 space-y-2 rounded-xl border border-primary/30 bg-primary-tint p-3" ref={revealProposal}>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="wine">추가 예정</Badge>
          <CategoryIcon name={name} iconKey={iconKey} size="xs" />
          <strong className="min-w-0 break-all text-sm">{name}</strong>
          <span className="text-xs text-muted-foreground">{CATEGORY_NATURE_LABELS[nature]}</span>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm tabular-nums">기본 예산 {formatWon(budget ?? 0)}</span>
          <div className="ml-auto flex gap-1.5">
            <Button type="button" variant="ghost" size="sm" disabled={isPending} onClick={() => handleClose(false)}>
              취소
            </Button>
            <Button type="button" variant="outline" size="sm" disabled={isPending} onClick={() => setEditing(true)}>
              수정
            </Button>
            <Button type="button" size="sm" disabled={isPending} onClick={() => void handleSubmit()}>
              {isPending ? '저장 중…' : '저장'}
            </Button>
          </div>
        </div>
        {errorText && (
          <p role="alert" className="text-xs text-destructive">
            {errorText}
          </p>
        )}
      </section>
    );
  return (
    <ResponsiveOverlay open={open} onOpenChange={handleClose}>
      <ResponsiveOverlayContent preventOutsideDismiss>
        <ResponsiveOverlayHeader>
          <ResponsiveOverlayTitle>새 분류 추가</ResponsiveOverlayTitle>
          <ResponsiveOverlayDescription>
            {proposal ? '분류와 기본 예산을 확인하고 저장해 주세요.' : '이름만 입력하면 기본 예산 0원으로 추가돼요. 추가 후 목록에서 원하는 예산을 입력해 저장해 주세요.'}
          </ResponsiveOverlayDescription>
        </ResponsiveOverlayHeader>
        <ResponsiveOverlayBody sheetClassName="gap-4" dialogClassName="gap-4">
          <CategoryNatureSelector value={nature} onChange={setNature} />
          {proposal && (
            <div className="space-y-1">
              <label className="text-xs font-semibold" htmlFor="new-category-budget">
                기본 예산
              </label>
              <NumberInput id="new-category-budget" value={budget} suffix="원" onValueChange={setBudget} />
            </div>
          )}
          {availableQuickAdds.length > 0 ? (
            <div className="flex flex-col gap-2">
              <span className="text-xs font-semibold text-muted-foreground">추천 분류</span>
              <div className="flex flex-wrap gap-1.5">
                {availableQuickAdds.map((recommendedName) => (
                  <button
                    key={recommendedName}
                    type="button"
                    onClick={() => {
                      setName(recommendedName);
                      setIconKey(getCategoryIconKeyByName(recommendedName));
                      setInvalid(false);
                      setErrorText(null);
                    }}
                    className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-full border border-border-strong bg-card px-2.5 text-xs font-medium text-foreground transition-colors hover:border-primary hover:bg-primary-tint hover:text-primary"
                  >
                    <Plus className="size-3" /> {recommendedName}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="new-category-name" className="text-xs font-semibold text-foreground">
              분류명
            </label>
            <Input
              id="new-category-name"
              placeholder="예: 반려동물"
              maxLength={24}
              value={name}
              invalid={invalid}
              onChange={(event) => {
                setName(event.target.value);
                setInvalid(false);
                setErrorText(null);
              }}
            />
            {errorText ? <p className="text-xs text-destructive">{errorText}</p> : null}
          </div>
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-xs font-semibold text-foreground">아이콘</legend>
            <CategoryIconPicker value={iconKey} onChange={setIconKey} />
          </fieldset>
          <CategoryColorPicker value={color} onChange={setColor} />
        </ResponsiveOverlayBody>
        <ResponsiveOverlayFooter className="gap-2">
          <Button type="button" variant="outline" disabled={isPending} onClick={() => handleClose(false)}>
            취소
          </Button>
          <Button type="button" variant="primary" disabled={isPending} onClick={() => void handleSubmit()}>
            {isPending ? '저장 중…' : proposal ? '저장' : '추가'}
          </Button>
        </ResponsiveOverlayFooter>
      </ResponsiveOverlayContent>
    </ResponsiveOverlay>
  );
};

/** 기존 분류 수정(이름·유형·아이콘·색상) 및 삭제/비활성화 진입 모달. */
export const CategoryEditOverlay = ({
  proposedName,
  category,
  categories,
  recurringRules,
  isPending,
  onClose,
  onSubmit,
  onDeleteUnused,
  onRequestDisable
}: {
  proposedName?: string;
  category: LedgerCategoryItem | null;
  categories: readonly LedgerCategoryItem[];
  recurringRules: readonly LedgerRecurringRuleItem[];
  isPending: boolean;
  onClose: () => void;
  onSubmit: (category: LedgerCategoryItem, payload: { name: string; type: CategoryNature; color: number; iconKey: CategoryIconKey }) => Promise<boolean>;
  onDeleteUnused: (category: LedgerCategoryItem) => void;
  onRequestDisable: (category: LedgerCategoryItem) => void;
}) => {
  const [name, setName] = useState(proposedName ?? category?.name ?? '');
  const [nature, setNature] = useState<CategoryNature>((category?.type as CategoryNature) ?? 'consumption');
  const [color, setColor] = useState(category?.color ?? 0);
  const [iconKey, setIconKey] = useState<CategoryIconKey>((category?.iconKey as CategoryIconKey) ?? getCategoryIconKeyByName(category?.name ?? ''));
  const [invalid, setInvalid] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  const hasChanges = Boolean(category && (name.trim() !== category.name || nature !== category.type || color !== category.color || iconKey !== category.iconKey));
  useUnsavedChanges(hasChanges);
  const { open: overlayOpen, requestClose } = useDeferredOverlayClose(onClose);

  if (!category) return null;

  const handleSubmit = async () => {
    if (!hasChanges) return;
    const trimmed = name.trim();
    if (!trimmed) {
      setInvalid(true);
      setErrorText('새 분류명을 입력해 주세요.');
      return;
    }
    if (trimmed !== category.name && categories.some((item) => item.name === trimmed)) {
      setInvalid(true);
      setErrorText(`'${trimmed}' 분류가 이미 있어요.`);
      return;
    }
    const ok = await onSubmit(category, { name: trimmed, type: nature, color, iconKey });
    if (ok) onClose();
  };

  return (
    <ResponsiveOverlay open={overlayOpen} onOpenChange={(nextOpen) => (!nextOpen ? requestClose() : undefined)}>
      <ResponsiveOverlayContent preventOutsideDismiss>
        <ResponsiveOverlayHeader>
          <ResponsiveOverlayTitle>분류 수정</ResponsiveOverlayTitle>
          <ResponsiveOverlayDescription>이름을 바꾸면 과거·현재·미래 모든 월의 거래와 통계에 일괄 반영돼요.</ResponsiveOverlayDescription>
        </ResponsiveOverlayHeader>
        <ResponsiveOverlayBody sheetClassName="gap-4" dialogClassName="gap-4">
          <CategoryNatureSelector value={nature} onChange={setNature} />
          <div className="flex flex-col gap-1.5">
            <label htmlFor="rename-category-input" className="text-xs font-semibold text-foreground">
              분류명
            </label>
            <Input
              id="rename-category-input"
              maxLength={24}
              value={name}
              invalid={invalid}
              onChange={(event) => {
                setName(event.target.value);
                setInvalid(false);
                setErrorText(null);
              }}
            />
            {errorText ? <p className="text-xs text-destructive">{errorText}</p> : null}
          </div>
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-xs font-semibold text-foreground">아이콘</legend>
            <CategoryIconPicker value={iconKey} onChange={setIconKey} />
          </fieldset>
          <CategoryColorPicker value={color} onChange={setColor} />
        </ResponsiveOverlayBody>
        <ResponsiveOverlayFooter sheetClassName="flex-wrap gap-2">
          {canHardDeleteCategory(category, recurringRules) ? (
            <Button type="button" variant="ghost" disabled={isPending} className="mr-auto text-destructive hover:bg-destructive-tint hover:text-destructive" onClick={() => onDeleteUnused(category)}>
              삭제
            </Button>
          ) : (
            <Button type="button" variant="ghost" disabled={isPending} className="mr-auto text-muted-foreground hover:text-destructive" onClick={() => onRequestDisable(category)}>
              비활성화
            </Button>
          )}
          <Button type="button" variant="outline" disabled={isPending} onClick={onClose}>
            취소
          </Button>
          <Button type="button" variant="primary" disabled={isPending || !hasChanges} onClick={() => void handleSubmit()}>
            {isPending ? '변경 중…' : '변경'}
          </Button>
        </ResponsiveOverlayFooter>
      </ResponsiveOverlayContent>
    </ResponsiveOverlay>
  );
};

/** 비활성화 시 당월 잔여금·초과금 상계 정산 모달. */
export const CategoryDisableOverlay = ({
  category,
  settlementTargets,
  isPending,
  onClose,
  onConfirm
}: {
  category: LedgerCategoryItem | null;
  settlementTargets: readonly LedgerCategoryItem[];
  isPending: boolean;
  onClose: () => void;
  onConfirm: (categoryId: string, transferToCategoryId: string) => void;
}) => {
  const [targetId, setTargetId] = useState(settlementTargets[0]?.id ?? '');
  const { open: overlayOpen, requestClose } = useDeferredOverlayClose(onClose);
  if (!category) return null;

  const effectiveTargetId = settlementTargets.some((item) => item.id === targetId) ? targetId : (settlementTargets[0]?.id ?? '');
  const selectedTarget = settlementTargets.find((item) => item.id === effectiveTargetId) ?? null;
  const remaining = toSafeInt(category.currentMonthRemaining);
  const categoryCurrentBudget = toSafeInt(category.currentMonthBudget);

  return (
    <ResponsiveOverlay open={overlayOpen} onOpenChange={(nextOpen) => (!nextOpen ? requestClose() : undefined)}>
      <ResponsiveOverlayContent preventOutsideDismiss>
        <ResponsiveOverlayHeader>
          <ResponsiveOverlayTitle>{category.name} 비활성화</ResponsiveOverlayTitle>
          <ResponsiveOverlayDescription>
            {remaining > 0
              ? `이번 달 남은 ${formatWon(remaining)}은 다른 분류 예산으로 옮겨 잔액을 0원으로 만든 후 비활성화해요.`
              : `이번 달 부족한 ${formatWon(Math.abs(remaining))}은 다른 분류 예산을 가져와 잔액을 0원으로 만든 후 비활성화해요.`}
          </ResponsiveOverlayDescription>
        </ResponsiveOverlayHeader>
        <ResponsiveOverlayBody sheetClassName="gap-3.5" dialogClassName="gap-3.5">
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-foreground">{remaining > 0 ? '남은 금액을 보낼 분류' : '부족한 금액을 가져올 분류'}</span>
            <Select value={effectiveTargetId} onValueChange={setTargetId}>
              <SelectTrigger>
                <SelectValue placeholder="분류 선택" />
              </SelectTrigger>
              <SelectContent>
                {settlementTargets.map((target) => (
                  <SelectItem key={target.id} value={target.id}>
                    {target.name} (잔액 {formatWon(toSafeInt(target.currentMonthRemaining))})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {selectedTarget ? (
            <div className="rounded-lg border border-border bg-muted/35 p-3 text-xs tabular-nums">
              <p className="font-semibold text-foreground">예산 · 잔액 변경 미리보기</p>
              <div className="mt-2 flex flex-col gap-2.5">
                {[
                  {
                    id: category.id,
                    name: category.name,
                    beforeBudget: categoryCurrentBudget,
                    afterBudget: categoryCurrentBudget - remaining,
                    beforeRemaining: remaining,
                    afterRemaining: 0,
                    highlight: false
                  },
                  {
                    id: selectedTarget.id,
                    name: selectedTarget.name,
                    beforeBudget: toSafeInt(selectedTarget.currentMonthBudget),
                    afterBudget: toSafeInt(selectedTarget.currentMonthBudget) + remaining,
                    beforeRemaining: toSafeInt(selectedTarget.currentMonthRemaining),
                    afterRemaining: toSafeInt(selectedTarget.currentMonthRemaining) + remaining,
                    highlight: true
                  }
                ].map((row, idx) => (
                  <div key={row.id} className={cn('flex flex-col gap-1', idx > 0 && 'border-t border-border/70 pt-2')}>
                    <span className="font-semibold text-foreground">{row.name}</span>
                    <div className="flex items-center justify-between gap-2 text-muted-foreground">
                      <span>이번 달 예산</span>
                      <span className={cn('font-semibold', row.highlight ? 'text-primary' : 'text-foreground')}>
                        {formatWon(row.beforeBudget)} → {formatWon(row.afterBudget)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-muted-foreground">
                      <span>이번 달 잔액</span>
                      <span className={cn('font-semibold', row.highlight ? 'text-primary' : 'text-foreground')}>
                        {formatWon(row.beforeRemaining)} → {formatWon(row.afterRemaining)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
          <p className="rounded-lg bg-muted/40 px-3 py-2 text-xs leading-relaxed text-muted-foreground break-keep">
            비활성화 중에는 이 분류의 과거 거래·예산·초기 이월금을 수정할 수 없어요. 수정이 필요하면 비활성화된 분류 목록에서 다시 활성화해 주세요.
          </p>
        </ResponsiveOverlayBody>
        <ResponsiveOverlayFooter className="gap-2">
          <Button type="button" variant="outline" disabled={isPending} onClick={onClose}>
            취소
          </Button>
          <Button type="button" variant="destructive" disabled={!effectiveTargetId || isPending} onClick={() => onConfirm(category.id, effectiveTargetId)}>
            {isPending ? '처리 중…' : '비활성화'}
          </Button>
        </ResponsiveOverlayFooter>
      </ResponsiveOverlayContent>
    </ResponsiveOverlay>
  );
};

/** 고정 지출·할부·미래 예정 거래 연결로 비활성화 불가 안내 모달. */
export const CategoryBlockingOverlay = ({ category, recurringRules, onClose }: { category: LedgerCategoryItem | null; recurringRules: readonly LedgerRecurringRuleItem[]; onClose: () => void }) => {
  const { open: overlayOpen, requestClose } = useDeferredOverlayClose(onClose);
  if (!category) return null;
  const sections = buildCategoryUsageSections(category, recurringRules);

  return (
    <ResponsiveOverlay open={overlayOpen} onOpenChange={(nextOpen) => (!nextOpen ? requestClose() : undefined)}>
      <ResponsiveOverlayContent preventOutsideDismiss>
        <ResponsiveOverlayHeader>
          <ResponsiveOverlayTitle>비활성화할 수 없어요</ResponsiveOverlayTitle>
          <ResponsiveOverlayDescription>&apos;{category.name}&apos; 분류를 사용 중인 내역을 먼저 정리해 주세요.</ResponsiveOverlayDescription>
        </ResponsiveOverlayHeader>
        <ResponsiveOverlayBody sheetClassName="gap-3" dialogClassName="gap-3">
          {sections.map((section) => (
            <div key={section.key} className="flex flex-col gap-2 rounded-lg border border-border bg-muted/25 p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-bold text-foreground">{section.title}</span>
                  <Badge variant="count" className="tabular-nums">
                    {section.items.length}
                  </Badge>
                </div>
                <Button variant="ghost" size="sm" className="-mr-2 h-7 gap-1 px-2 text-xs text-primary" asChild>
                  <Link href={section.href} onClick={onClose}>
                    {section.actionLabel} <ArrowRight className="size-3.5" />
                  </Link>
                </Button>
              </div>
              <ul className="flex flex-col divide-y divide-border/60 border-t border-border/60 pt-1 text-xs">
                {section.items.map((item) => (
                  <li key={item.id} className="flex items-center justify-between gap-2 py-1.5 last:pb-0">
                    <span className="truncate font-medium text-foreground">{item.title}</span>
                    <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">{item.meta}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </ResponsiveOverlayBody>
        <ResponsiveOverlayFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            닫기
          </Button>
        </ResponsiveOverlayFooter>
      </ResponsiveOverlayContent>
    </ResponsiveOverlay>
  );
};
