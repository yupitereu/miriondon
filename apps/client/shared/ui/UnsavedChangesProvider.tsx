'use client';

import { dialog } from '@repo/ui-composition';
import { isOverlayHistoryCleanup, setOverlayNavigator } from '@repo/ui-core';
import { useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, type ReactNode } from 'react';

type UnsavedChangesContextValue = {
  register: (id: symbol, isDirty: boolean) => void;
  unregister: (id: symbol) => void;
  confirmNavigation: () => Promise<boolean>;
};

const UnsavedChangesContext = createContext<UnsavedChangesContextValue | null>(null);
const HISTORY_ENTRY_INDEX = '__miriondonHistoryEntryIndex';

type PendingHistoryTraversal = {
  from: number;
  to: number;
  phase: 'restore' | 'confirm' | 'allow';
};

/** 앱 전체에서 편집 중인 폼을 모아 내부 링크와 브라우저 이탈을 보호한다. */
export const UnsavedChangesProvider = ({ children }: { children: ReactNode }) => {
  const router = useRouter();
  const dirtyForms = useRef(new Set<symbol>());
  const confirmation = useRef<Promise<boolean> | null>(null);
  const pendingTraversal = useRef<PendingHistoryTraversal | null>(null);

  const register = useCallback((id: symbol, isDirty: boolean) => {
    if (isDirty) dirtyForms.current.add(id);
    else dirtyForms.current.delete(id);
  }, []);

  const unregister = useCallback((id: symbol) => {
    dirtyForms.current.delete(id);
  }, []);

  const confirmNavigation = useCallback(async () => {
    if (dirtyForms.current.size === 0) return true;
    if (confirmation.current) return confirmation.current;

    confirmation.current = dialog.confirm({
      title: '저장하지 않은 변경사항이 있어요',
      description: '페이지를 이동하면 입력한 내용이 사라져요. 이동할까요?',
      confirmText: '이동',
      cancelText: '계속 작성'
    });

    try {
      return await confirmation.current;
    } finally {
      confirmation.current = null;
    }
  }, []);

  useEffect(() => {
    type BrowserNavigation = EventTarget & { currentEntry: { index: number } | null };
    type BrowserNavigateEvent = Event & {
      navigationType?: string;
      canIntercept?: boolean;
      destination?: { index: number; getState?: () => unknown };
    };

    const navigation = (window as Window & { navigation?: BrowserNavigation }).navigation;
    const readHistoryIndex = (state: unknown) => {
      if (!state || typeof state !== 'object') return null;
      const index = (state as Record<string, unknown>)[HISTORY_ENTRY_INDEX];
      return typeof index === 'number' ? index : null;
    };

    const handleClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      if (!(event.target instanceof Element)) return;

      const anchor = event.target.closest<HTMLAnchorElement>('a[href]');
      if (!anchor || anchor.target || anchor.hasAttribute('download') || anchor.hasAttribute('data-unsaved-changes-ignore')) return;

      const destination = new URL(anchor.href, window.location.href);
      const current = new URL(window.location.href);
      if (destination.origin !== current.origin || (destination.pathname === current.pathname && destination.search === current.search)) return;
      if (dirtyForms.current.size === 0) return;

      event.preventDefault();
      event.stopImmediatePropagation();

      void confirmNavigation().then((confirmed) => {
        if (confirmed) router.push(`${destination.pathname}${destination.search}${destination.hash}`);
      });
    };

    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (dirtyForms.current.size === 0) return;
      event.preventDefault();
      event.returnValue = '';
    };

    document.addEventListener('click', handleClick, true);
    window.addEventListener('beforeunload', handleBeforeUnload);
    setOverlayNavigator((href) => router.push(href));

    if (navigation?.currentEntry) {
      let pendingIndex: number | null = null;
      let allowedIndex: number | null = null;
      const handleNavigate = (rawEvent: Event) => {
        const event = rawEvent as BrowserNavigateEvent;
        const from = navigation.currentEntry?.index;
        const to = event.destination?.index;
        if (event.navigationType !== 'traverse' || from === undefined || from === null || to === undefined || to === from) return;
        if (isOverlayHistoryCleanup({ state: event.destination?.getState?.() })) return;
        if (allowedIndex === to) {
          allowedIndex = null;
          pendingIndex = null;
          return;
        }
        allowedIndex = null;
        if (!event.canIntercept || !event.cancelable || dirtyForms.current.size === 0) return;
        if (pendingIndex !== null) {
          event.preventDefault();
          return;
        }

        event.preventDefault();
        pendingIndex = to;
        void confirmNavigation().then((confirmed) => {
          if (pendingIndex !== to) return;
          pendingIndex = null;
          if (!confirmed) return;
          allowedIndex = to;
          window.history.go(to - from);
        });
      };

      navigation.addEventListener('navigate', handleNavigate as EventListener);
      return () => {
        setOverlayNavigator(null);
        document.removeEventListener('click', handleClick, true);
        window.removeEventListener('beforeunload', handleBeforeUnload);
        navigation.removeEventListener('navigate', handleNavigate as EventListener);
      };
    }

    const addHistoryIndex = (state: unknown, index: number) => ({
      ...(state && typeof state === 'object' ? state : {}),
      [HISTORY_ENTRY_INDEX]: index
    });

    let active = true;
    let currentIndex = readHistoryIndex(window.history.state) ?? 0;
    if (readHistoryIndex(window.history.state) === null) {
      window.history.replaceState(addHistoryIndex(window.history.state, currentIndex), '');
    }

    const originalPushState = window.history.pushState;
    const originalReplaceState = window.history.replaceState;
    window.history.pushState = function (data, unused, url) {
      if (!active) return originalPushState.call(this, data, unused, url);
      const nextIndex = currentIndex + 1;
      const result = originalPushState.call(this, addHistoryIndex(data, nextIndex), unused, url);
      currentIndex = nextIndex;
      return result;
    };
    window.history.replaceState = function (data, unused, url) {
      return originalReplaceState.call(this, active ? addHistoryIndex(data, currentIndex) : data, unused, url);
    };

    const handlePopState = (event: PopStateEvent) => {
      if (isOverlayHistoryCleanup(event)) {
        currentIndex = readHistoryIndex(event.state) ?? currentIndex;
        return;
      }
      const targetIndex = readHistoryIndex(event.state);
      if (targetIndex === null) return;

      const pending = pendingTraversal.current;
      if (pending?.phase === 'restore' && targetIndex === pending.from) {
        currentIndex = targetIndex;
        pending.phase = 'confirm';
        void confirmNavigation().then((confirmed) => {
          if (pendingTraversal.current !== pending) return;
          if (!confirmed) {
            pendingTraversal.current = null;
            return;
          }
          pending.phase = 'allow';
          window.history.go(pending.to - pending.from);
        });
        return;
      }
      if (pending?.phase === 'confirm' && targetIndex === pending.from) {
        currentIndex = targetIndex;
        return;
      }
      if (pending?.phase === 'allow' && targetIndex === pending.to) {
        currentIndex = targetIndex;
        pendingTraversal.current = null;
        return;
      }
      if (pending) {
        event.preventDefault();
        event.stopImmediatePropagation();
        window.history.go(currentIndex - targetIndex);
        return;
      }

      if (dirtyForms.current.size === 0 || targetIndex === currentIndex) {
        currentIndex = targetIndex;
        return;
      }

      event.preventDefault();
      event.stopImmediatePropagation();
      pendingTraversal.current = { from: currentIndex, to: targetIndex, phase: 'restore' };
      window.history.go(currentIndex - targetIndex);
    };

    window.addEventListener('popstate', handlePopState, true);
    return () => {
      active = false;
      setOverlayNavigator(null);
      document.removeEventListener('click', handleClick, true);
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('popstate', handlePopState, true);
    };
  }, [confirmNavigation, router]);

  const contextValue = useMemo(() => ({ register, unregister, confirmNavigation }), [register, unregister, confirmNavigation]);

  return <UnsavedChangesContext.Provider value={contextValue}>{children}</UnsavedChangesContext.Provider>;
};

/** 현재 폼의 실제 변경 여부를 앱 전역 페이지 이탈 보호기에 등록한다. */
export const useUnsavedChanges = (isDirty: boolean) => {
  const context = useContext(UnsavedChangesContext);
  const id = useRef(Symbol('unsaved-form'));

  useEffect(() => {
    if (!context) return;
    const formId = id.current;
    context.register(formId, isDirty);
    return () => context.unregister(formId);
  }, [context, isDirty]);
};

/** 비링크 라우팅 동작이 있는 화면에서 동일한 이탈 확인을 재사용한다. */
export const useConfirmUnsavedNavigation = () => {
  const context = useContext(UnsavedChangesContext);
  return context?.confirmNavigation ?? (() => Promise.resolve(true));
};
