'use client';

import { toast } from '@repo/ui-composition';
import { useCallback, useState, useSyncExternalStore } from 'react';

import {
  buildKakaoExternalBrowserUrl,
  detectPwaInstallEnvironment,
  dismissPwaBanner,
  isPwaBannerDismissed,
  type PwaInstallEnvironment
} from './pwa-install';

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
let dismissedInSession = false;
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

const computeClientSnapshot = (): PwaSnapshot => {
  if (typeof window === 'undefined') return SERVER_SNAPSHOT;
  const env = detectPwaInstallEnvironment({
    userAgent: window.navigator.userAgent,
    maxTouchPoints: window.navigator.maxTouchPoints ?? 0,
    isCoarsePointer: readIsCoarsePointer(),
    referrer: readInAppReferrer(),
    isStandalone: readIsStandalone(),
    hasNativePrompt: Boolean(deferredPromptEvent)
  });
  const dismissed = dismissedInSession || isPwaBannerDismissed(window.localStorage);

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
  const handleMediaChange = () => notifyStoreListeners();
  standaloneQuery?.addEventListener?.('change', handleMediaChange);
  coarsePointerQuery?.addEventListener?.('change', handleMediaChange);

  return () => {
    storeListeners.delete(listener);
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
  dismissedInSession = false;
  serviceWorkerRegistered = false;
  cachedSnapshot = SERVER_SNAPSHOT;
};

export const usePwaInstall = () => {
  const snapshot = useSyncExternalStore(subscribePwaStore, computeClientSnapshot, () => SERVER_SNAPSHOT);
  const [installing, setInstalling] = useState(false);

  const dismiss = useCallback(() => {
    dismissedInSession = true;
    dismissPwaBanner(typeof window !== 'undefined' ? window.localStorage : null);
    notifyStoreListeners();
  }, []);

  const triggerNativeInstall = useCallback(async (): Promise<'accepted' | 'dismissed' | 'unavailable'> => {
    const promptEvent = deferredPromptEvent;
    if (!promptEvent) return 'unavailable';
    setInstalling(true);
    try {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      if (choice.outcome === 'accepted') {
        deferredPromptEvent = null;
        installedInSession = true;
        notifyStoreListeners();
        toast({ title: '홈 화면에 추가했어요', description: '이제 앱 아이콘으로 바로 열 수 있어요.' });
      }
      return choice.outcome;
    } catch {
      return 'unavailable';
    } finally {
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
