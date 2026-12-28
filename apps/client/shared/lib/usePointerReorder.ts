'use client';

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';

type DragState = { groupKey: string; id: string; height: number; offsetY: number };
type DropState = { groupKey: string; gapIndex: number };

/**
 * 드래그 중인 항목을 기준으로 각 행이 실시간으로 비켜줘야 할 Y 오프셋(px)을 계산한다.
 */
export const getReorderShiftY = (index: number, sourceIndex: number, gapIndex: number | null, dragHeight: number): number => {
  if (gapIndex === null || sourceIndex < 0 || dragHeight <= 0 || index === sourceIndex) return 0;
  if (gapIndex > sourceIndex + 1 && index > sourceIndex && index < gapIndex) return -dragHeight;
  if (gapIndex < sourceIndex && index >= gapIndex && index < sourceIndex) return dragHeight;
  return 0;
};

/**
 * 마우스와 모바일 터치(Pointer Events) 모두에서 동작하는 리스트 순서 드래그 훅.
 * - 터치 기기에서는 핸들(`touch-none`)에서 시작하고, 마우스는 행 전체(버튼 제외)에서 드래그를 시작한다.
 * - 드래그 중인 항목은 포인터 Y 오프셋을 따라 이동하고, 주변 항목은 스냅샷 중앙선 기준으로 미리 자리를 비켜준다.
 */
export const usePointerReorder = ({ draftIdsByGroup, onMove }: { draftIdsByGroup: Record<string, readonly string[]>; onMove: (groupKey: string, fromIndex: number, toIndex: number) => void }) => {
  const [dragging, setDragging] = useState<DragState | null>(null);
  const [dropTarget, setDropTarget] = useState<DropState | null>(null);
  const listRefs = useRef(new Map<string, HTMLUListElement>());
  const midpointsRef = useRef<number[]>([]);
  const startYRef = useRef(0);
  const dropTargetRef = useRef<DropState | null>(null);
  const draftIdsRef = useRef(draftIdsByGroup);
  const onMoveRef = useRef(onMove);

  useEffect(() => {
    draftIdsRef.current = draftIdsByGroup;
    onMoveRef.current = onMove;
  });

  const setListRef = (groupKey: string) => (node: HTMLUListElement | null) => {
    if (node) listRefs.current.set(groupKey, node);
    else listRefs.current.delete(groupKey);
  };

  const startDrag = (groupKey: string, id: string, event: ReactPointerEvent, { handleOnly = false }: { handleOnly?: boolean } = {}) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (!handleOnly && event.pointerType !== 'mouse') return;
    if ((event.target as HTMLElement | null)?.closest('button')) return;
    event.preventDefault();
    event.stopPropagation();

    const listEl = listRefs.current.get(groupKey);
    const items = listEl ? Array.from(listEl.querySelectorAll<HTMLLIElement>(':scope > li[data-reorder-id]')) : [];
    const sourceEl = items.find((el) => el.dataset.reorderId === id);
    const height = sourceEl ? sourceEl.getBoundingClientRect().height : 0;
    midpointsRef.current = items.map((el) => {
      const rect = el.getBoundingClientRect();
      return rect.top + rect.height / 2;
    });
    startYRef.current = event.clientY;

    const initialGap = (draftIdsRef.current[groupKey] ?? []).indexOf(id);
    const initialDrop = initialGap >= 0 ? { groupKey, gapIndex: initialGap } : null;
    dropTargetRef.current = initialDrop;
    setDropTarget(initialDrop);
    setDragging({ groupKey, id, height, offsetY: 0 });
  };

  const dragGroupKey = dragging?.groupKey ?? null;
  const dragId = dragging?.id ?? null;

  useEffect(() => {
    if (!dragGroupKey || !dragId) return;

    const getGapIndex = (clientY: number) => {
      const midpoints = midpointsRef.current;
      const gapIndex = midpoints.findIndex((midpoint) => clientY < midpoint);
      return gapIndex < 0 ? midpoints.length : gapIndex;
    };

    const handlePointerMove = (event: PointerEvent) => {
      const offsetY = event.clientY - startYRef.current;
      const nextGap = getGapIndex(event.clientY);
      setDragging((prev) => (prev ? { ...prev, offsetY } : null));
      if (dropTargetRef.current?.groupKey !== dragGroupKey || dropTargetRef.current.gapIndex !== nextGap) {
        const nextDrop = { groupKey: dragGroupKey, gapIndex: nextGap };
        dropTargetRef.current = nextDrop;
        setDropTarget(nextDrop);
      }
    };

    const finishDrag = (event: PointerEvent) => {
      const currentDrop = { groupKey: dragGroupKey, gapIndex: getGapIndex(event.clientY) };
      if (currentDrop && currentDrop.groupKey === dragGroupKey) {
        const ids = draftIdsRef.current[dragGroupKey] ?? [];
        const fromIndex = ids.indexOf(dragId);
        const targetIndex = fromIndex < currentDrop.gapIndex ? currentDrop.gapIndex - 1 : currentDrop.gapIndex;
        if (fromIndex >= 0 && targetIndex >= 0 && fromIndex !== targetIndex) {
          onMoveRef.current(dragGroupKey, fromIndex, targetIndex);
        }
      }
      midpointsRef.current = [];
      dropTargetRef.current = null;
      setDropTarget(null);
      setDragging(null);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', finishDrag);
    window.addEventListener('pointercancel', finishDrag);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', finishDrag);
      window.removeEventListener('pointercancel', finishDrag);
    };
  }, [dragGroupKey, dragId]);

  return { dragging, dropTarget, setListRef, startDrag };
};
