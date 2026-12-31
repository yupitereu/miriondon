export type PwaPlatform = 'ios' | 'android' | 'other';

export type InAppBrowserKind = 'kakao' | 'naver' | 'line' | 'instagram' | 'facebook' | 'mail' | 'other' | null;

export type PwaInstallMode = 'installed' | 'unsupported' | 'in-app-browser' | 'native-prompt' | 'ios-guide' | 'android-guide';

export type PwaInstallEnvironment = {
  mode: PwaInstallMode;
  platform: PwaPlatform;
  inAppBrowser: InAppBrowserKind;
  isIosChrome: boolean;
};

export const PWA_INSTALL_DISMISSED_UNTIL_KEY = 'miriondon-pwa-install-dismissed-until';
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export const getEndOfKstDayMs = (now = Date.now()): number => {
  const kstDayIndex = Math.floor((now + KST_OFFSET_MS) / DAY_MS);
  return (kstDayIndex + 1) * DAY_MS - KST_OFFSET_MS;
};

const IN_APP_PATTERNS: ReadonlyArray<{ kind: Exclude<InAppBrowserKind, null>; pattern: RegExp }> = [
  { kind: 'kakao', pattern: /KAKAOTALK/i },
  { kind: 'naver', pattern: /NAVER\(inapp|NAVER\//i },
  { kind: 'line', pattern: /\bLine\//i },
  { kind: 'instagram', pattern: /Instagram/i },
  { kind: 'facebook', pattern: /FBAN|FBAV/i },
  { kind: 'mail', pattern: /Gmail|Outlook|NaverMail|DaumMail|YahooMail|MailRu/i },
  { kind: 'other', pattern: /DaumApps|Karrot|Everytime|Threads|GSA\/|\bwv\)|; wv\b/i }
];

const STANDALONE_IOS_BROWSER_PATTERN = /Safari\/|CriOS\/|FxiOS\/|EdgiOS\/|OPiOS\/|Whale\//i;

const ANDROID_BROWSER_PACKAGES = new Set([
  'com.android.chrome',
  'com.chrome.beta',
  'com.chrome.dev',
  'com.chrome.canary',
  'com.sec.android.app.sbrowser',
  'com.naver.whale',
  'org.mozilla.firefox',
  'com.microsoft.emmx',
  'com.brave.browser',
  'com.opera.browser'
]);

const ANDROID_MAIL_PACKAGES = /(google\.android\.gm|mail|outlook|k9|spark|bluemail|edison)/i;

export const detectInAppReferrer = (referrer = ''): InAppBrowserKind => {
  if (!referrer.startsWith('android-app://')) return null;
  const pkg = referrer.slice('android-app://'.length).split('/')[0]?.toLowerCase() ?? '';
  if (!pkg || ANDROID_BROWSER_PACKAGES.has(pkg)) return null;
  if (pkg.includes('kakao')) return 'kakao';
  if (ANDROID_MAIL_PACKAGES.test(pkg)) return 'mail';
  if (pkg.includes('nhn.android.search')) return 'naver';
  if (pkg.includes('instagram')) return 'instagram';
  if (pkg.includes('facebook') || pkg.includes('katana')) return 'facebook';
  if (pkg.includes('line')) return 'line';
  return 'other';
};

export const detectInAppBrowser = (userAgent: string, platform: PwaPlatform = detectMobilePlatform(userAgent), referrer = ''): InAppBrowserKind => {
  for (const item of IN_APP_PATTERNS) {
    if (item.pattern.test(userAgent)) return item.kind;
  }
  const fromReferrer = detectInAppReferrer(referrer);
  if (fromReferrer) return fromReferrer;
  // iOS WKWebView 기반 인앱 브라우저(메일 앱 등)는 AppleWebKit을 포함하지만 Safari/ 또는 독립 브라우저 토큰이 없다.
  if (platform === 'ios' && /AppleWebKit/i.test(userAgent) && !STANDALONE_IOS_BROWSER_PATTERN.test(userAgent)) {
    return 'other';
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
  platformHint,
  maxTouchPoints = 0,
  isCoarsePointer = false,
  referrer = '',
  isStandalone,
  hasNativePrompt
}: {
  userAgent: string;
  platformHint?: string;
  maxTouchPoints?: number;
  isCoarsePointer?: boolean;
  referrer?: string;
  isStandalone: boolean;
  hasNativePrompt: boolean;
}): PwaInstallEnvironment => {
  const platform = platformHint === 'Android' ? 'android' : detectMobilePlatform(userAgent, maxTouchPoints, isCoarsePointer);
  const inAppBrowser = detectInAppBrowser(userAgent, platform, referrer);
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
    case 'mail':
      return '메일 앱';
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
    storage.setItem(PWA_INSTALL_DISMISSED_UNTIL_KEY, String(getEndOfKstDayMs(now)));
  } catch {
    // 저장소 접근이 제한된 브라우저 환경에서는 현재 세션 상태로만 숨긴다.
  }
};
