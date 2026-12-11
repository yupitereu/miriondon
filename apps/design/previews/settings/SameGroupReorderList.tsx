'use client';

import { Badge, Button, cn } from '@repo/ui-core';
import { ArrowDown, ArrowUp, GripVertical } from 'lucide-react';
import type { ComponentType } from 'react';

import { usePointerReorder } from '@/shared/usePointerReorder';

export type DesignReorderGroupItem = {
  id: string;
  name: string;
  subLabel?: string;
  inactive?: boolean;
};

export type DesignReorderGroup = {
  key: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
  tint: string;
  iconColor: string;
  unitLabel: string;
  items: readonly DesignReorderGroupItem[];
};

export const SameGroupReorderList = ({
  groups,
  orderDraftByGroup,
  onMove
}: {
  groups: readonly DesignReorderGroup[];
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
        const orderedItems = draftIds.map((id) => itemById.get(id)).filter((item): item is DesignReorderGroupItem => Boolean(item));
        if (orderedItems.length === 0) return null;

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
                <h3 className="text-xs font-bold text-foreground">{group.label}</h3>
              </div>
              <span className="text-[11px] text-muted-foreground tabular-nums">
                {orderedItems.length}
                {group.unitLabel}
              </span>
            </header>
            <ul ref={setListRef(group.key)} className="divide-y divide-border/80" aria-label={`${group.label} 순서 편집 목록`}>
              {orderedItems.map((item, index) => {
                const isDragging = dragging?.groupKey === group.key && dragging.id === item.id;
                const showTopDropLine = index === 0 && effectiveDropGap === 0;
                const showBottomDropLine = effectiveDropGap === index + 1;

                return (
                  <li
                    key={item.id}
                    data-reorder-id={item.id}
                    onPointerDown={canReorderGroup ? (event) => startDrag(group.key, item.id, event) : undefined}
                    className={cn(
                      'relative flex min-h-11 items-center justify-between gap-2 bg-card px-3 py-2.5 transition-opacity select-none',
                      canReorderGroup && 'cursor-grab active:cursor-grabbing',
                      isDragging && 'bg-muted/35 opacity-45',
                      item.inactive && 'bg-muted/25 opacity-75'
                    )}
                  >
                    {showTopDropLine ? <span aria-hidden="true" data-drop-line="top" className="pointer-events-none absolute inset-x-0 top-0 z-10 h-[3px] bg-primary" /> : null}
                    {showBottomDropLine ? <span aria-hidden="true" data-drop-line="bottom" className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-[3px] bg-primary" /> : null}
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
