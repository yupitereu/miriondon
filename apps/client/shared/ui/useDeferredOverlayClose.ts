'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

const DEFAULT_EXIT_DURATION_MS = 200;

/**
 * 조건부 마운트 오버레이가 즉시 언마운트되어 닫기 애니메이션이 생략되는 것을 막는다.
 * 내부 open을 먼저 false로 전환한 뒤 애니메이션 시간 이후 onClose를 호출한다.
 */
export const useDeferredOverlayClose = (onClose: () => void, delayMs = DEFAULT_EXIT_DURATION_MS) => {
  const [open, setOpen] = useState(true);
  const timerRef = useRef<number | null>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(
    () => () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    },
    []
  );

  const requestClose = useCallback(() => {
    if (timerRef.current !== null) return;
    setOpen(false);
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      onCloseRef.current();
    }, delayMs);
  }, [delayMs]);

  return { open, requestClose };
};
