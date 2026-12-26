'use client';

import { createContext, createElement, useCallback, useContext, useEffect, useRef, type ReactNode, type RefObject } from 'react';

const OVERLAY_HISTORY_KEY = '__uiOverlayId';

const OverlayCloseContext = createContext<(() => void) | null>(null);

type StackEntry = {
  id: number;
  closedByPopState: boolean;
  requestClose: () => void;
  isStillOpen: () => boolean;
};

const stack: StackEntry[] = [];
let nextId = 1;
let pendingCleanup = false;
let pendingCleanupTimer: number | null = null;
let listenerAttached = false;

const shouldUseOverlayHistory = () => {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return Boolean(window.matchMedia('(max-width: 1023px), (pointer: coarse)')?.matches);
};

const pushOverlayState = (id: number) => {
  const currentState = window.history.state && typeof window.history.state === 'object' ? (window.history.state as Record<string, unknown>) : {};
  window.history.pushState({ ...currentState, [OVERLAY_HISTORY_KEY]: id }, '');
};

const readActiveOverlayId = () =>
  window.history.state && typeof window.history.state === 'object' ? (window.history.state as Record<string, unknown>)[OVERLAY_HISTORY_KEY] : undefined;

const clearPendingCleanup = () => {
  pendingCleanup = false;
  if (pendingCleanupTimer !== null) {
    window.clearTimeout(pendingCleanupTimer);
    pendingCleanupTimer = null;
  }
};

const popOverlayState = () => {
  pendingCleanup = true;
  if (pendingCleanupTimer !== null) window.clearTimeout(pendingCleanupTimer);
  pendingCleanupTimer = window.setTimeout(clearPendingCleanup, 150);
  window.history.back();
};

const handleGlobalPopState = () => {
  if (pendingCleanup) {
    clearPendingCleanup();
    return;
  }

  const top = stack[stack.length - 1];
  if (!top) return;

  if (readActiveOverlayId() === top.id) return;

  // 정상 닫기 애니메이션 중에도 DOM이 남아 있을 수 있으므로 data-state 등으로 실제 열림 상태를 판별한다.
  top.closedByPopState = true;
  top.requestClose();

  window.setTimeout(() => {
    if (stack[stack.length - 1] === top && top.isStillOpen()) {
      top.closedByPopState = false;
      if (readActiveOverlayId() !== top.id) {
        pushOverlayState(top.id);
      }
    }
  }, 120);
};

const ensureListener = () => {
  if (listenerAttached || typeof window === 'undefined') return;
  window.addEventListener('popstate', handleGlobalPopState);
  listenerAttached = true;
};

const useOverlayStackEntry = (active: boolean, requestClose: () => void, isStillOpen: () => boolean) => {
  const requestCloseRef = useRef(requestClose);
  const isStillOpenRef = useRef(isStillOpen);
  useEffect(() => {
    requestCloseRef.current = requestClose;
  }, [requestClose]);
  useEffect(() => {
    isStillOpenRef.current = isStillOpen;
  }, [isStillOpen]);

  useEffect(() => {
    if (!active || !shouldUseOverlayHistory()) return;
    ensureListener();

    const id = nextId++;
    const entry: StackEntry = {
      id,
      closedByPopState: false,
      requestClose: () => requestCloseRef.current(),
      isStillOpen: () => isStillOpenRef.current()
    };

    let pushed = false;
    const timer = window.setTimeout(() => {
      pushed = true;
      stack.push(entry);
      pushOverlayState(id);
    }, 0);

    return () => {
      window.clearTimeout(timer);
      if (!pushed) return;

      const idx = stack.indexOf(entry);
      if (idx !== -1) stack.splice(idx, 1);

      if (!entry.closedByPopState && readActiveOverlayId() === id) {
        popOverlayState();
      }
    };
  }, [active]);
};

/** 모달 자체 닫기 처리로 발생한 임시 히스토리 popstate인지 반환한다. */
export const isOverlayHistoryCleanup = () => pendingCleanup;

/** Dialog/Sheet 루트의 onOpenChange를 내부 오버레이 닫기 컨텍스트에 연결한다. */
export const OverlayCloseProvider = ({ onOpenChange, children }: { onOpenChange?: (open: boolean) => void; children: ReactNode }) => {
  const close = useCallback(() => {
    onOpenChange?.(false);
  }, [onOpenChange]);

  return createElement(OverlayCloseContext.Provider, { value: onOpenChange ? close : null }, children);
};

/** 커스텀 패널(Dialog/Sheet 외부 구현체)을 공용 물리 뒤로가기 스택에 연결한다. */
export const useOverlayBackButtonCallback = (open: boolean, onClose: () => void) => {
  useOverlayStackEntry(open, onClose, () => open);
};

/**
 * DialogPrimitive.Content / SheetPrimitive.Content 내부에서만 마운트해
 * 닫혀 있는 오버레이가 히스토리 스택에 유령 엔트리를 쌓지 않도록 한다.
 */
export const OverlayBackButton = ({ contentRef }: { contentRef: RefObject<HTMLElement | null> }) => {
  const contextClose = useContext(OverlayCloseContext);

  useOverlayStackEntry(
    true,
    () => {
      if (contextClose) {
        contextClose();
        return;
      }
      const el = contentRef.current;
      if (!el) return;
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    },
    () => {
      const el = contentRef.current;
      return Boolean(el && el.isConnected && el.getAttribute('data-state') !== 'closed');
    }
  );

  return null;
};
