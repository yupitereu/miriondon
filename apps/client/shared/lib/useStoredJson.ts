'use client';

import { useCallback, useMemo, useSyncExternalStore } from 'react';

const STORAGE_EVENT_PREFIX = 'miriondon:storage:';

const subscribeKey = (key: string) => (onStoreChange: () => void) => {
  const handleStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === key) onStoreChange();
  };
  const customEvent = STORAGE_EVENT_PREFIX + key;
  window.addEventListener('storage', handleStorage);
  window.addEventListener(customEvent, onStoreChange);
  return () => {
    window.removeEventListener('storage', handleStorage);
    window.removeEventListener(customEvent, onStoreChange);
  };
};

const readKey = (key: string): string | null => {
  if (!key) return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
};

const writeKey = (key: string, value: string) => {
  if (!key) return;
  try {
    window.localStorage.setItem(key, value);
    window.dispatchEvent(new Event(STORAGE_EVENT_PREFIX + key));
  } catch {
    // localStorage 차단 환경 무시
  }
};

/**
 * SSR 하이드레이션 안전한 localStorage 기반 상태 훅.
 * - 초기 SSR 렌더는 fallback을 사용하고, 클라이언트에서 저장 값을 복구한다.
 * - 같은 탭·다른 탭 변경을 모두 동기화한다.
 */
export const useStoredJson = <T,>(key: string, fallback: T, parse: (parsed: unknown) => T | null) => {
  const subscribe = useMemo(() => subscribeKey(key), [key]);
  const raw = useSyncExternalStore(
    subscribe,
    () => readKey(key),
    () => null
  );

  const value = useMemo<T>(() => {
    if (raw === null) return fallback;
    try {
      const parsed = JSON.parse(raw) as unknown;
      return parse(parsed) ?? fallback;
    } catch {
      return fallback;
    }
  }, [raw, fallback, parse]);

  const setValue = useCallback(
    (next: T | ((prev: T) => T)) => {
      const resolved = typeof next === 'function' ? (next as (prev: T) => T)(value) : next;
      writeKey(key, JSON.stringify(resolved));
    },
    [key, value]
  );

  return [value, setValue] as const;
};
