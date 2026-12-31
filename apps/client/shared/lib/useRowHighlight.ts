'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

export const SAVED_FEEDBACK_DURATION_MS = 6000;
export const SAVED_TOAST_DURATION_MS = 3000;
export const SAVED_ROW_HIGHLIGHT_CLASS = 'bg-primary-tint/70 ring-1 ring-inset ring-primary/25';

/** 저장 직후 목록에서 방금 추가·수정한 행을 일정 시간 강조한다. */
export const useRowHighlight = (durationMs = SAVED_FEEDBACK_DURATION_MS) => {
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    },
    []
  );

  const highlight = useCallback(
    (id: string) => {
      setHighlightedId(id);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        setHighlightedId((current) => (current === id ? null : current));
      }, durationMs);
    },
    [durationMs]
  );

  return { highlightedId, highlight };
};
