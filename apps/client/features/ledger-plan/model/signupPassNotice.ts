'use client';

import { useCallback, useSyncExternalStore } from 'react';

import type { ProfilePassDto } from '@/shared/types';

export const SIGNUP_PASS_BANNER_DISMISSED_KEY = 'miriondon-signup-pass-banner-dismissed';
const URGENT_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

export type SignupPassDismissStage = 'initial' | 'urgent';

type DismissRecord = {
  passId: string;
  stage: SignupPassDismissStage;
};

type StoreListener = () => void;

const storeListeners = new Set<StoreListener>();
let dismissedInSession: DismissRecord | null = null;
let cachedRawRecord: string | null | undefined;
let cachedParsedRecord: DismissRecord | null = null;

const subscribeDismissStore = (listener: StoreListener) => {
  storeListeners.add(listener);
  return () => {
    storeListeners.delete(listener);
  };
};

const readStoredDismissRecord = (): DismissRecord | null => {
  if (typeof window === 'undefined') return null;
  if (dismissedInSession) return dismissedInSession;
  try {
    const raw = window.localStorage.getItem(SIGNUP_PASS_BANNER_DISMISSED_KEY);
    if (raw === cachedRawRecord) return cachedParsedRecord;
    cachedRawRecord = raw;
    if (!raw) {
      cachedParsedRecord = null;
      return null;
    }
    const parsed = JSON.parse(raw) as Partial<DismissRecord>;
    if (typeof parsed.passId === 'string' && (parsed.stage === 'initial' || parsed.stage === 'urgent')) {
      cachedParsedRecord = { passId: parsed.passId, stage: parsed.stage };
      return cachedParsedRecord;
    }
    cachedParsedRecord = null;
    return null;
  } catch {
    return null;
  }
};

const getServerDismissRecord = (): DismissRecord | null => null;

const writeDismissRecord = (record: DismissRecord) => {
  dismissedInSession = record;
  cachedParsedRecord = record;
  try {
    if (typeof window !== 'undefined') {
      const serialized = JSON.stringify(record);
      cachedRawRecord = serialized;
      window.localStorage.setItem(SIGNUP_PASS_BANNER_DISMISSED_KEY, serialized);
    }
  } catch {
    // 저장소 접근이 제한된 환경에서도 현재 세션 동안 닫힘 상태를 유지한다.
  }
  storeListeners.forEach((listener) => listener());
};

/** 테스트 간 메모리 캐시를 초기화한다. */
export const resetSignupPassBannerStateForTest = () => {
  dismissedInSession = null;
  cachedRawRecord = undefined;
  cachedParsedRecord = null;
};

export const findAvailableSignupPass = (passes: readonly ProfilePassDto[] | undefined, nowMs = Date.now()): ProfilePassDto | null => {
  if (!passes?.length) return null;
  return (
    passes.find((pass) => {
      if (pass.benefitKind !== 'signup_trial' || pass.status !== 'available') return false;
      if (!pass.expiresAt) return true;
      const expiresMs = Date.parse(pass.expiresAt);
      return Number.isNaN(expiresMs) || expiresMs > nowMs;
    }) ?? null
  );
};

export const isSignupPassUrgent = (expiresAt: string | null, nowMs = Date.now()): boolean => {
  if (!expiresAt) return false;
  const expiresMs = Date.parse(expiresAt);
  if (Number.isNaN(expiresMs)) return false;
  return expiresMs > nowMs && expiresMs - nowMs <= URGENT_WINDOW_MS;
};

export const formatSignupPassExpiryDate = (iso: string): string => {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  const kst = new Date(parsed.getTime() + 9 * 60 * 60 * 1000);
  const year = kst.getUTCFullYear();
  const month = String(kst.getUTCMonth() + 1).padStart(2, '0');
  const day = String(kst.getUTCDate()).padStart(2, '0');
  return `${year}.${month}.${day}`;
};

export const useSignupPassNotice = ({ passes, pathname }: { passes: readonly ProfilePassDto[] | undefined; pathname: string | null }) => {
  const dismissRecord = useSyncExternalStore(subscribeDismissStore, readStoredDismissRecord, getServerDismissRecord);
  const pass = findAvailableSignupPass(passes);
  const isUrgent = pass ? isSignupPassUrgent(pass.expiresAt) : false;
  const currentStage: SignupPassDismissStage = isUrgent ? 'urgent' : 'initial';
  const hiddenByRoute = Boolean(pathname?.startsWith('/settings/ledger') || pathname?.startsWith('/settings/plan'));
  const dismissedForCurrentStage = Boolean(
    pass &&
      dismissRecord &&
      dismissRecord.passId === pass.id &&
      (dismissRecord.stage === 'urgent' || (dismissRecord.stage === 'initial' && currentStage === 'initial'))
  );

  const dismiss = useCallback(() => {
    if (!pass) return;
    writeDismissRecord({ passId: pass.id, stage: currentStage });
  }, [pass, currentStage]);

  return {
    pass,
    isUrgent,
    canShow: Boolean(pass && !hiddenByRoute && !dismissedForCurrentStage),
    dismiss
  };
};
