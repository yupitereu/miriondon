export type PwaPlatform = 'ios' | 'android' | 'other';

export type InAppBrowserKind = 'kakao' | 'naver' | 'line' | 'instagram' | 'facebook' | 'other' | null;

export type PwaInstallMode = 'installed' | 'unsupported' | 'in-app-browser' | 'native-prompt' | 'ios-guide' | 'android-guide';

export type PwaInstallEnvironment = {
  mode: PwaInstallMode;
  platform: PwaPlatform;
  inAppBrowser: InAppBrowserKind;
  isIosChrome: boolean;
};

export const PWA_INSTALL_DISMISSED_UNTIL_KEY = 'miriondon-pwa-install-dismissed-until';
export const PWA_DISMISS_DURATION_MS = 7 * 24 * 60 * 60 * 1000;

const IN_APP_PATTERNS: ReadonlyArray<{ kind: Exclude<InAppBrowserKind, null>; pattern: RegExp }> = [
  { kind: 'kakao', pattern: /KAKAOTALK/i },
  { kind: 'naver', pattern: /NAVER\(inapp|NAVER\//i },
  { kind: 'line', pattern: /\bLine\//i },
  { kind: 'instagram', pattern: /Instagram/i },
  { kind: 'facebook', pattern: /FBAN|FBAV/i },
  { kind: 'other', pattern: /DaumApps|Karrot|Everytime|Threads|wv\)/i }
];

export const detectInAppBrowser = (userAgent: string): InAppBrowserKind => {
  for (const item of IN_APP_PATTERNS) {
    if (item.pattern.test(userAgent)) return item.kind;
  }
  return null;
};

export const detectMobilePlatform = (userAgent: string, maxTouchPoints = 0, isCoarsePointer = false): PwaPlatform => {
  if (/iPhone|iPad|iPod/i.test(userAgent)) return 'ios';
  if (/Macintosh/i.test(userAgent) && (maxTouchPoints > 0 || isCoarsePointer)) return 'ios';
  if (/Android/i.test(userAgent)) return 'android';
  if (/Linux/i.test(userAgent) && (maxTouchPoints > 0 || isCoarsePointer)) return 'android';
  return 'other';
};

export const detectPwaInstallEnvironment = ({
  userAgent,
  maxTouchPoints = 0,
  isCoarsePointer = false,
  isStandalone,
  hasNativePrompt
}: {
  userAgent: string;
  maxTouchPoints?: number;
  isCoarsePointer?: boolean;
  isStandalone: boolean;
  hasNativePrompt: boolean;
}): PwaInstallEnvironment => {
  const platform = detectMobilePlatform(userAgent, maxTouchPoints, isCoarsePointer);
  const inAppBrowser = detectInAppBrowser(userAgent);
  const isIosChrome = platform === 'ios' && /CriOS/i.test(userAgent);

  if (isStandalone) {
    return { mode: 'installed', platform, inAppBrowser, isIosChrome };
  }

  if (platform === 'other') {
    if (hasNativePrompt) {
      return { mode: 'native-prompt', platform, inAppBrowser: null, isIosChrome: false };
    }
    return { mode: 'unsupported', platform, inAppBrowser, isIosChrome: false };
  }

  if (inAppBrowser) {
    return { mode: 'in-app-browser', platform, inAppBrowser, isIosChrome };
  }

  if (hasNativePrompt) {
    return { mode: 'native-prompt', platform, inAppBrowser: null, isIosChrome };
  }

  if (platform === 'ios') {
    return { mode: 'ios-guide', platform, inAppBrowser: null, isIosChrome };
  }

  return { mode: 'android-guide', platform, inAppBrowser: null, isIosChrome: false };
};

export const getInAppBrowserLabel = (kind: InAppBrowserKind): string => {
  switch (kind) {
    case 'kakao':
      return '카카오톡';
    case 'naver':
      return '네이버';
    case 'line':
      return '라인';
    case 'instagram':
      return '인스타그램';
    case 'facebook':
      return '페이스북';
    default:
      return '인앱';
  }
};

export const buildKakaoExternalBrowserUrl = (href: string): string | null => {
  try {
    const parsed = new URL(href);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return `kakaotalk://web/openExternal?url=${encodeURIComponent(parsed.toString())}`;
  } catch {
    return null;
  }
};

export const isPwaBannerDismissed = (storage: Pick<Storage, 'getItem'> | null | undefined, now = Date.now()): boolean => {
  if (!storage) return false;
  try {
    const raw = storage.getItem(PWA_INSTALL_DISMISSED_UNTIL_KEY);
    if (!raw) return false;
    const until = Number(raw);
    return Number.isFinite(until) && until > now;
  } catch {
    return false;
  }
};

export const dismissPwaBanner = (storage: Pick<Storage, 'setItem'> | null | undefined, now = Date.now()): void => {
  if (!storage) return;
  try {
    storage.setItem(PWA_INSTALL_DISMISSED_UNTIL_KEY, String(now + PWA_DISMISS_DURATION_MS));
  } catch {
    // 저장소 접근이 제한된 브라우저 환경에서는 현재 세션 상태로만 숨긴다.
  }
};
