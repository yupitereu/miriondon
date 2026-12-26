'use client';

import { Button, cn } from '@repo/ui-core';
import { ArrowDown, ArrowUp, GripVertical } from 'lucide-react';

import { getCategoryColorValue, type LedgerCategoryItem } from '../model/category-budget';

import { formatWon, getReorderShiftY, usePointerReorder } from '@/shared/lib';

/** 마우스·모바일 터치 드래그와 위/아래 이동 버튼으로 활성 분류 순서를 편집하는 목록. */
export const CategoryReorderList = ({
  orderedCategories,
  allCategories,
  orderDraftIds,
  getDraftBudget,
  onMove
}: {
  orderedCategories: readonly LedgerCategoryItem[];
  allCategories: readonly LedgerCategoryItem[];
  orderDraftIds: readonly string[];
  getDraftBudget: (category: LedgerCategoryItem) => number | null;
  onMove: (fromIndex: number, toIndex: number) => void;
  onMoveToGap?: (sourceId: string, gapIndex: number) => void;
}) => {
  const { dragging, dropTarget, setListRef, startDrag } = usePointerReorder({
    draftIdsByGroup: { categories: orderDraftIds },
    onMove: (_groupKey, fromIndex, toIndex) => onMove(fromIndex, toIndex)
  });

  const dragSourceIndex = dragging ? orderDraftIds.indexOf(dragging.id) : -1;
  const effectiveDropGap = dropTarget && dragSourceIndex >= 0 && dropTarget.gapIndex !== dragSourceIndex && dropTarget.gapIndex !== dragSourceIndex + 1 ? dropTarget.gapIndex : null;

  return (
    <div>
      <p className="mb-3 text-xs text-muted-foreground break-keep">드래그하거나 위·아래 버튼으로 분류 순서를 정한 뒤 완료를 눌러 주세요.</p>
      <ul ref={setListRef('categories')} className="divide-y divide-border overflow-hidden rounded-lg border border-border" aria-label="분류 배치 순서 편집 목록">
        {orderedCategories.map((category, index) => {
          const isDragging = dragging?.id === category.id;
          const shiftY = dragging && !isDragging ? getReorderShiftY(index, dragSourceIndex, effectiveDropGap, dragging.height) : 0;
          const colorValue = getCategoryColorValue(category.color, allCategories.indexOf(category));
          return (
            <li
              key={category.id}
              data-reorder-id={category.id}
              style={
                isDragging
                  ? { transform: `translate3d(0, ${dragging.offsetY}px, 0) scale(1.01)` }
                  : shiftY !== 0
                    ? { transform: `translate3d(0, ${shiftY}px, 0)` }
                    : undefined
              }
              onPointerDown={(event) => startDrag('categories', category.id, event)}
              className={cn(
                'relative flex cursor-grab items-center justify-between gap-2 bg-card px-3 py-2.5 select-none active:cursor-grabbing',
                dragging && !isDragging && 'transition-transform duration-150 ease-out motion-reduce:transition-none',
                isDragging && 'z-20 rounded-lg bg-card shadow-md ring-1 ring-primary/25'
              )}
            >
              <div className="flex min-w-0 items-center gap-2">
                <span
                  aria-hidden="true"
                  onPointerDown={(event) => startDrag('categories', category.id, event, { handleOnly: true })}
                  className="-ml-1 inline-flex touch-none items-center justify-center rounded p-1 text-muted-foreground"
                >
                  <GripVertical className="size-4 shrink-0" />
                </span>
                <span aria-hidden="true" className="size-3 shrink-0 rounded-full" style={{ backgroundColor: colorValue }} />
                <span className="truncate text-sm font-semibold text-foreground">{category.name}</span>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <span className="mr-1 hidden text-xs text-muted-foreground tabular-nums sm:inline">{formatWon(getDraftBudget(category) ?? 0)}</span>
                <Button
                  type="button"
                  size="icon"
                  variant="outline"
                  disabled={index === 0}
                  aria-label={`${category.name} 위로 이동`}
                  className="size-9 min-h-9 min-w-9"
                  onClick={() => onMove(index, index - 1)}
                >
                  <ArrowUp className="size-4" />
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="outline"
                  disabled={index === orderedCategories.length - 1}
                  aria-label={`${category.name} 아래로 이동`}
                  className="size-9 min-h-9 min-w-9"
                  onClick={() => onMove(index, index + 1)}
                >
                  <ArrowDown className="size-4" />
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
};
