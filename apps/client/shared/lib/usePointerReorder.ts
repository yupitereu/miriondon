'use client';

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';

type DragState = { groupKey: string; id: string };
type DropState = { groupKey: string; gapIndex: number };

/**
 * 마우스와 모바일 터치(Pointer Events) 모두에서 동작하는 리스트 순서 드래그 훅.
 * - 터치 기기에서는 핸들(`touch-none`)에서 시작하고, 마우스는 행 전체(버튼 제외)에서 드래그를 시작한다.
 */
export const usePointerReorder = ({ draftIdsByGroup, onMove }: { draftIdsByGroup: Record<string, readonly string[]>; onMove: (groupKey: string, fromIndex: number, toIndex: number) => void }) => {
  const [dragging, setDragging] = useState<DragState | null>(null);
  const [dropTarget, setDropTarget] = useState<DropState | null>(null);
  const listRefs = useRef(new Map<string, HTMLUListElement>());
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
    const initialGap = (draftIdsRef.current[groupKey] ?? []).indexOf(id);
    const initialDrop = initialGap >= 0 ? { groupKey, gapIndex: initialGap } : null;
    dropTargetRef.current = initialDrop;
    setDropTarget(initialDrop);
    setDragging({ groupKey, id });
  };

  useEffect(() => {
    if (!dragging) return;

    const handlePointerMove = (event: PointerEvent) => {
      const listEl = listRefs.current.get(dragging.groupKey);
      if (!listEl) return;
      const items = Array.from(listEl.querySelectorAll<HTMLLIElement>(':scope > li[data-reorder-id]'));
      let nextGap = items.length;
      for (let i = 0; i < items.length; i += 1) {
        const rect = items[i]!.getBoundingClientRect();
        if (event.clientY < rect.top + rect.height / 2) {
          nextGap = i;
          break;
        }
      }
      if (dropTargetRef.current?.groupKey !== dragging.groupKey || dropTargetRef.current.gapIndex !== nextGap) {
        const nextDrop = { groupKey: dragging.groupKey, gapIndex: nextGap };
        dropTargetRef.current = nextDrop;
        setDropTarget(nextDrop);
      }
    };

    const finishDrag = () => {
      const currentDrop = dropTargetRef.current;
      if (currentDrop && currentDrop.groupKey === dragging.groupKey) {
        const ids = draftIdsRef.current[dragging.groupKey] ?? [];
        const fromIndex = ids.indexOf(dragging.id);
        const targetIndex = fromIndex < currentDrop.gapIndex ? currentDrop.gapIndex - 1 : currentDrop.gapIndex;
        if (fromIndex >= 0 && targetIndex >= 0 && fromIndex !== targetIndex) {
          onMoveRef.current(dragging.groupKey, fromIndex, targetIndex);
        }
      }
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
  }, [dragging]);

  return { dragging, dropTarget, setListRef, startDrag };
};
