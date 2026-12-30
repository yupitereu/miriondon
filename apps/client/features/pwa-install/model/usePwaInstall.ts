'use client';

import { toast } from '@repo/ui-composition';
import { useCallback, useState, useSyncExternalStore } from 'react';

import { buildKakaoExternalBrowserUrl, detectPwaInstallEnvironment, dismissPwaBanner, getEndOfKstDayMs, isPwaBannerDismissed, type PwaInstallEnvironment } from './pwa-install';

interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
  prompt: () => Promise<void>;
}

type PwaSnapshot = PwaInstallEnvironment & {
  dismissed: boolean;
};

type StoreListener = () => void;

const SERVER_SNAPSHOT: PwaSnapshot = {
  mode: 'unsupported',
  platform: 'other',
  inAppBrowser: null,
  isIosChrome: false,
  dismissed: true
};

let deferredPromptEvent: BeforeInstallPromptEvent | null = null;
let installedInSession = false;
let dismissedUntil = 0;
let globalListenersBound = false;
let serviceWorkerRegistered = false;
let cachedSnapshot: PwaSnapshot = SERVER_SNAPSHOT;
const storeListeners = new Set<StoreListener>();

const readIsStandalone = (): boolean => {
  if (typeof window === 'undefined') return false;
  const mediaStandalone = typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches;
  const iosStandalone = Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone);
  return mediaStandalone || iosStandalone || installedInSession;
};

const readIsCoarsePointer = (): boolean => {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(pointer: coarse)').matches;
};

const IN_APP_REFERRER_SESSION_KEY = 'miriondon-pwa-inapp-referrer';

const readInAppReferrer = (): string => {
  if (typeof window === 'undefined' || typeof document === 'undefined') return '';
  const current = document.referrer ?? '';
  if (current.startsWith('android-app://')) {
    try {
      window.sessionStorage.setItem(IN_APP_REFERRER_SESSION_KEY, current);
    } catch {
      // sessionStorage 접근 제한 시 현재 referrer만 사용한다.
    }
    return current;
  }
  try {
    return window.sessionStorage.getItem(IN_APP_REFERRER_SESSION_KEY) ?? '';
  } catch {
    return '';
  }
};

const bannerStorage = () => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

const computeClientSnapshot = (): PwaSnapshot => {
  if (typeof window === 'undefined') return SERVER_SNAPSHOT;
  // 데스크톱 사이트 요청 등으로 UA에 Android가 없는 경우 Chrome의 플랫폼 힌트도 확인한다.
  const hints = (window.navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData;
  const env = detectPwaInstallEnvironment({
    platformHint: hints?.platform,
    userAgent: window.navigator.userAgent,
    maxTouchPoints: window.navigator.maxTouchPoints ?? 0,
    isCoarsePointer: readIsCoarsePointer(),
    referrer: readInAppReferrer(),
    isStandalone: readIsStandalone(),
    hasNativePrompt: Boolean(deferredPromptEvent)
  });
  const dismissed = Date.now() < dismissedUntil || isPwaBannerDismissed(bannerStorage());

  if (
    cachedSnapshot.mode === env.mode &&
    cachedSnapshot.platform === env.platform &&
    cachedSnapshot.inAppBrowser === env.inAppBrowser &&
    cachedSnapshot.isIosChrome === env.isIosChrome &&
    cachedSnapshot.dismissed === dismissed
  ) {
    return cachedSnapshot;
  }

  cachedSnapshot = { ...env, dismissed };
  return cachedSnapshot;
};

const notifyStoreListeners = () => {
  computeClientSnapshot();
  storeListeners.forEach((listener) => listener());
};

const bindGlobalPromptListeners = () => {
  if (globalListenersBound || typeof window === 'undefined') return;
  globalListenersBound = true;

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredPromptEvent = event as BeforeInstallPromptEvent;
    notifyStoreListeners();
  });

  window.addEventListener('appinstalled', () => {
    deferredPromptEvent = null;
    installedInSession = true;
    notifyStoreListeners();
  });
};

const subscribePwaStore = (listener: StoreListener) => {
  bindGlobalPromptListeners();
  storeListeners.add(listener);

  const standaloneQuery = typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia('(display-mode: standalone)') : null;
  const coarsePointerQuery = typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia('(pointer: coarse)') : null;
  // 장시간 열어 둔 탭도 복귀 시 오늘 하루 닫기 만료 여부를 다시 확인한다.
  const handleMediaChange = () => notifyStoreListeners();
  let timer: number;
  const checkDay = () => {
    timer = window.setTimeout(
      () => {
        notifyStoreListeners();
        checkDay();
      },
      getEndOfKstDayMs() - Date.now() + 1
    );
  };
  checkDay();
  window.addEventListener('pageshow', handleMediaChange);
  window.addEventListener('storage', handleMediaChange);
  document.addEventListener('visibilitychange', handleMediaChange);
  standaloneQuery?.addEventListener?.('change', handleMediaChange);
  coarsePointerQuery?.addEventListener?.('change', handleMediaChange);

  return () => {
    storeListeners.delete(listener);
    window.clearTimeout(timer);
    window.removeEventListener('pageshow', handleMediaChange);
    window.removeEventListener('storage', handleMediaChange);
    document.removeEventListener('visibilitychange', handleMediaChange);
    standaloneQuery?.removeEventListener?.('change', handleMediaChange);
    coarsePointerQuery?.removeEventListener?.('change', handleMediaChange);
  };
};

export const registerPwaServiceWorker = () => {
  if (serviceWorkerRegistered || typeof window === 'undefined' || !('serviceWorker' in window.navigator)) return;
  if (!window.isSecureContext && window.location.hostname !== 'localhost') return;
  serviceWorkerRegistered = true;
  void window.navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' }).catch(() => {
    serviceWorkerRegistered = false;
  });
};

export const initPwaInstall = () => {
  bindGlobalPromptListeners();
  registerPwaServiceWorker();
};

export const resetPwaInstallPromptStateForTest = () => {
  deferredPromptEvent = null;
  installedInSession = false;
  dismissedUntil = 0;
  serviceWorkerRegistered = false;
  cachedSnapshot = SERVER_SNAPSHOT;
};

export const usePwaInstall = () => {
  const snapshot = useSyncExternalStore(subscribePwaStore, computeClientSnapshot, () => SERVER_SNAPSHOT);
  const [installing, setInstalling] = useState(false);

  const dismiss = useCallback(() => {
    dismissedUntil = getEndOfKstDayMs();
    dismissPwaBanner(bannerStorage());
    notifyStoreListeners();
  }, []);

  const triggerNativeInstall = useCallback(async (): Promise<'accepted' | 'dismissed' | 'unavailable'> => {
    const promptEvent = deferredPromptEvent;
    if (!promptEvent) return 'unavailable';
    // Chrome 설치 이벤트는 한 번만 사용할 수 있어 취소 후에는 수동 안내로 전환한다.
    deferredPromptEvent = null;
    setInstalling(true);
    try {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      if (choice.outcome === 'accepted') {
        installedInSession = true;
        notifyStoreListeners();
        toast({ title: '홈 화면에 추가했어요', description: '이제 앱 아이콘으로 바로 열 수 있어요.' });
      }
      return choice.outcome;
    } catch {
      return 'unavailable';
    } finally {
      notifyStoreListeners();
      setInstalling(false);
    }
  }, []);

  const copyCurrentUrl = useCallback(async () => {
    if (typeof window === 'undefined') return false;
    try {
      await window.navigator.clipboard.writeText(window.location.href);
      toast({ title: '링크를 복사했어요', description: 'Safari나 Chrome 주소창에 붙여넣어 열어 주세요.' });
      return true;
    } catch {
      toast({ title: '링크를 복사하지 못했어요', description: '주소창의 링크를 직접 복사해 주세요.' });
      return false;
    }
  }, []);

  const canOpenKakaoExternal = snapshot.mode === 'in-app-browser' && snapshot.inAppBrowser === 'kakao' && snapshot.platform === 'android';

  const openExternalBrowser = useCallback(() => {
    if (typeof window === 'undefined') return;
    if (canOpenKakaoExternal) {
      const target = buildKakaoExternalBrowserUrl(window.location.href);
      if (target) {
        window.location.assign(target);
        return;
      }
    }
    void copyCurrentUrl();
  }, [canOpenKakaoExternal, copyCurrentUrl]);

  const isEligible = snapshot.mode !== 'installed' && snapshot.mode !== 'unsupported';

  return {
    ...snapshot,
    installing,
    canOpenKakaoExternal,
    canShowBanner: isEligible && snapshot.platform !== 'other' && !snapshot.dismissed,
    canShowMenuEntry: isEligible,
    dismiss,
    triggerNativeInstall,
    openExternalBrowser,
    copyCurrentUrl
  };
};
