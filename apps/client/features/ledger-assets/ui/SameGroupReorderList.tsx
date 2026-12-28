'use client';

import { Badge, Button, cn } from '@repo/ui-core';
import { ArrowDown, ArrowUp, GripVertical } from 'lucide-react';

import type { AssetIconComponent } from '../model/asset-icons';

import { getReorderShiftY, usePointerReorder } from '@/shared/lib';

export type ReorderGroupItem = {
  id: string;
  name: string;
  subLabel?: string;
  inactive?: boolean;
};

export type ReorderGroup = {
  key: string;
  label: string;
  icon: AssetIconComponent;
  tint: string;
  iconColor: string;
  unitLabel: string;
  items: readonly ReorderGroupItem[];
};

/**
 * AI가 제안한 순서 문자열(`A > B > ...`) 또는 대상 ID + 위치 숫자(`"1"`)를
 * 같은 유형(그룹)별 ID 초안 맵으로 변환한다.
 */
export const resolveGroupedOrderDraft = (groups: readonly ReorderGroup[], proposedText: string | null | undefined, targetId?: string | null): Record<string, string[]> => {
  const drafts: Record<string, string[]> = {};
  for (const group of groups) {
    drafts[group.key] = group.items.map((item) => item.id);
  }
  const trimmed = proposedText?.trim();
  if (!trimmed) return drafts;

  if (targetId && /^[1-9]\d*$/.test(trimmed)) {
    for (const group of groups) {
      const ids = drafts[group.key] ?? [];
      const fromIndex = ids.indexOf(targetId);
      if (fromIndex < 0) continue;
      const toIndex = Math.min(Number(trimmed), ids.length) - 1;
      const reordered = [...ids];
      const [moved] = reordered.splice(fromIndex, 1);
      if (moved) {
        reordered.splice(toIndex, 0, moved);
        drafts[group.key] = reordered;
      }
      return drafts;
    }
    return drafts;
  }

  const tokens = trimmed
    .split(/[\n,>→]+/)
    .map((token) => token.replace(/^\d+[.)]\s*/, '').trim())
    .filter(Boolean);
  if (tokens.length === 0) return drafts;

  for (const group of groups) {
    const defaultIds = drafts[group.key] ?? [];
    const byName = new Map(group.items.map((item) => [item.name.trim(), item.id]));
    const ordered: string[] = [];
    const seen = new Set<string>();
    for (const token of tokens) {
      const matchedId = byName.get(token);
      if (matchedId && !seen.has(matchedId)) {
        ordered.push(matchedId);
        seen.add(matchedId);
      }
    }
    if (ordered.length > 0) {
      for (const id of defaultIds) {
        if (!seen.has(id)) ordered.push(id);
      }
      drafts[group.key] = ordered;
    }
  }
  return drafts;
};

/**
 * 같은 유형(그룹) 안에서만 마우스·모바일 터치 드래그 및 위·아래 버튼으로 순서를 편집하는 목록 컴포넌트.
 */
export const SameGroupReorderList = ({
  groups,
  orderDraftByGroup,
  onMove
}: {
  groups: readonly ReorderGroup[];
  orderDraftByGroup: Record<string, string[]>;
  onMove: (groupKey: string, fromIndex: number, toIndex: number) => void;
}) => {
  const { dragging, dropTarget, setListRef, startDrag } = usePointerReorder({
    draftIdsByGroup: orderDraftByGroup,
    onMove
  });

  return (
    <div className="flex flex-col gap-3 md:gap-4">
      <p className="text-xs text-muted-foreground break-keep">같은 유형 안에서 드래그하거나 위·아래 버튼으로 순서를 정한 뒤 완료를 눌러 주세요.</p>
      {groups.map((group) => {
        const draftIds = orderDraftByGroup[group.key] ?? group.items.map((item) => item.id);
        const itemById = new Map(group.items.map((item) => [item.id, item]));
        const orderedItems = draftIds.map((id) => itemById.get(id)).filter((item): item is ReorderGroupItem => Boolean(item));
        if (!orderedItems.length) return null;

        const Icon = group.icon;
        const canReorderGroup = orderedItems.length > 1;
        const dragSourceIndex = dragging && dragging.groupKey === group.key ? draftIds.indexOf(dragging.id) : -1;
        const effectiveDropGap =
          dropTarget && dropTarget.groupKey === group.key && dragSourceIndex >= 0 && dropTarget.gapIndex !== dragSourceIndex && dropTarget.gapIndex !== dragSourceIndex + 1
            ? dropTarget.gapIndex
            : null;

        return (
          <div key={group.key} className="overflow-hidden rounded-xl border border-border-strong/75 bg-card">
            <header className={cn('flex items-center justify-between gap-2 border-b border-border px-3 py-2', group.tint)}>
              <div className="flex items-center gap-2">
                <span className={cn('inline-flex size-7 items-center justify-center rounded-lg', group.iconColor)}>
                  <Icon aria-hidden="true" className="size-4" />
                </span>
                <h3 className="text-xs font-bold">{group.label}</h3>
              </div>
              <span className="text-[11px] text-muted-foreground tabular-nums">
                {orderedItems.length}
                {group.unitLabel}
              </span>
            </header>
            <ul ref={setListRef(group.key)} className="divide-y divide-border/80" aria-label={`${group.label} 순서 편집 목록`}>
              {orderedItems.map((item, index) => {
                const isDragging = dragging?.groupKey === group.key && dragging.id === item.id;
                const isGroupDragging = dragging?.groupKey === group.key;
                const shiftY = isGroupDragging && !isDragging ? getReorderShiftY(index, dragSourceIndex, effectiveDropGap, dragging.height) : 0;

                return (
                  <li
                    key={item.id}
                    data-reorder-id={item.id}
                    style={
                      isDragging
                        ? { transform: `translate3d(0, ${dragging.offsetY}px, 0) scale(1.01)` }
                        : shiftY !== 0
                          ? { transform: `translate3d(0, ${shiftY}px, 0)` }
                          : undefined
                    }
                    onPointerDown={canReorderGroup ? (event) => startDrag(group.key, item.id, event) : undefined}
                    className={cn(
                      'relative flex min-h-11 items-center justify-between gap-2 bg-card px-3 py-2.5 select-none',
                      isGroupDragging && !isDragging && 'transition-transform duration-150 ease-out motion-reduce:transition-none',
                      canReorderGroup && 'cursor-grab active:cursor-grabbing',
                      isDragging && 'z-20 rounded-lg bg-card shadow-md ring-1 ring-primary/25',
                      item.inactive && 'bg-muted/25 opacity-75'
                    )}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        aria-hidden="true"
                        onPointerDown={canReorderGroup ? (event) => startDrag(group.key, item.id, event, { handleOnly: true }) : undefined}
                        className={cn('-ml-1 inline-flex touch-none items-center justify-center rounded p-1 text-muted-foreground', !canReorderGroup && 'opacity-30')}
                      >
                        <GripVertical className="size-4 shrink-0" />
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className={cn('truncate text-sm font-semibold text-foreground', item.inactive && 'text-muted-foreground line-through')}>{item.name}</span>
                          {item.inactive ? (
                            <Badge variant="neutral" size="sm" className="shrink-0">
                              사용 중지
                            </Badge>
                          ) : null}
                        </div>
                        {item.subLabel ? <p className="truncate text-xs text-muted-foreground">{item.subLabel}</p> : null}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <Button
                        type="button"
                        size="icon"
                        variant="outline"
                        disabled={!canReorderGroup || index === 0}
                        aria-label={`${item.name} 위로 이동`}
                        className="size-9 min-h-9 min-w-9"
                        onClick={() => onMove(group.key, index, index - 1)}
                      >
                        <ArrowUp className="size-4" />
                      </Button>
                      <Button
                        type="button"
                        size="icon"
                        variant="outline"
                        disabled={!canReorderGroup || index === orderedItems.length - 1}
                        aria-label={`${item.name} 아래로 이동`}
                        className="size-9 min-h-9 min-w-9"
                        onClick={() => onMove(group.key, index, index + 1)}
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
      })}
    </div>
  );
};
