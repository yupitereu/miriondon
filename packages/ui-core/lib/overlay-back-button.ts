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
let pendingNavigation: { href: string; timer: number } | null = null;
let overlayNavigator: ((href: string) => void) | null = null;
let listenerAttached = false;

const isIOSDevice = () => {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/i.test(ua)) return true;
  return navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
};

const shouldUseOverlayHistory = () => {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  // iOS Safari는 물리 뒤로가기 버튼이 없고 엣지 스와이프가 페이지 이동과 충돌하므로 제외한다.
  if (isIOSDevice()) return false;
  return Boolean(window.matchMedia('(max-width: 1023px), (pointer: coarse)')?.matches);
};

const pushOverlayState = (id: number) => {
  const currentState = window.history.state && typeof window.history.state === 'object' ? (window.history.state as Record<string, unknown>) : {};
  window.history.pushState({ ...currentState, [OVERLAY_HISTORY_KEY]: id }, '');
};

const readActiveOverlayId = () =>
  window.history.state && typeof window.history.state === 'object' ? (window.history.state as Record<string, unknown>)[OVERLAY_HISTORY_KEY] : undefined;

const flushPendingNavigation = (defer = false) => {
  if (!pendingNavigation) return;
  const { href, timer } = pendingNavigation;
  pendingNavigation = null;
  window.clearTimeout(timer);
  const navigate = () => {
    if (overlayNavigator) {
      overlayNavigator(href);
    } else {
      window.location.assign(href);
    }
  };
  // Next.js App Router의 자체 popstate 복원 처리와 겹쳐 router.push가 무시되는 경합을 피한다.
  if (defer) window.setTimeout(navigate, 0);
  else navigate();
};

const clearPendingCleanup = () => {
  pendingCleanup = false;
  if (pendingCleanupTimer !== null) {
    window.clearTimeout(pendingCleanupTimer);
    pendingCleanupTimer = null;
  }
};

const popOverlayState = () => {
  if (pendingCleanup) return;
  pendingCleanup = true;
  if (pendingCleanupTimer !== null) window.clearTimeout(pendingCleanupTimer);
  // 안드로이드 WebView/저사양 기기에서는 저장 직후 리렌더와 겹쳐 popstate가 180ms보다 늦게 도착할 수 있다.
  pendingCleanupTimer = window.setTimeout(() => {
    clearPendingCleanup();
    flushPendingNavigation();
  }, 600);
  window.history.back();
};

const handleGlobalPopState = () => {
  if (pendingCleanup) {
    clearPendingCleanup();
    flushPendingNavigation(true);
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

const handleDocumentClick = (event: MouseEvent) => {
  if (stack.length === 0 || !overlayNavigator || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  if (!(event.target instanceof Element)) return;
  const anchor = event.target.closest<HTMLAnchorElement>('a[href]');
  if (!anchor || anchor.target || anchor.hasAttribute('download')) return;
  const top = stack[stack.length - 1];
  if (!top || readActiveOverlayId() !== top.id) return;
  try {
    const destination = new URL(anchor.href, window.location.href);
    const current = new URL(window.location.href);
    if (destination.origin !== current.origin) return;
    if (destination.pathname === current.pathname && destination.search === current.search && destination.hash === current.hash) return;
    const href = `${destination.pathname}${destination.search}${destination.hash}`;
    // 임시 오버레이 엔트리를 먼저 history.back()으로 정리한 뒤 라우트를 이동해 스택 잔여 엔트리를 방지한다.
    event.preventDefault();
    event.stopPropagation();
    if (pendingNavigation) window.clearTimeout(pendingNavigation.timer);
    pendingNavigation = { href, timer: window.setTimeout(flushPendingNavigation, 180) };
    top.closedByPopState = true;
    popOverlayState();
  } catch {
    // 잘못된 URL은 무시한다.
  }
};

const ensureListener = () => {
  if (listenerAttached || typeof window === 'undefined') return;
  window.addEventListener('popstate', handleGlobalPopState);
  document.addEventListener('click', handleDocumentClick, true);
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

      if (!entry.closedByPopState && !pendingCleanup && readActiveOverlayId() === id) {
        popOverlayState();
      }
    };
  }, [active]);
};

/** 모달 자체 닫기 처리 또는 열린 오버레이의 뒤로가기 닫기로 발생한 임시 히스토리 이동인지 반환한다. */
export const isOverlayHistoryCleanup = (event?: { state?: unknown }) => {
  if (pendingCleanup) return true;
  if (!event || stack.length === 0) return false;
  const top = stack[stack.length - 1];
  if (!top) return false;
  const nextOverlayId = event.state && typeof event.state === 'object' ? (event.state as Record<string, unknown>)[OVERLAY_HISTORY_KEY] : undefined;
  return nextOverlayId !== top.id;
};

/** 오버레이 히스토리 정리 후 SPA 라우트 이동에 사용할 네비게이터를 등록한다. */
export const setOverlayNavigator = (navigator: ((href: string) => void) | null) => {
  overlayNavigator = navigator;
};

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
