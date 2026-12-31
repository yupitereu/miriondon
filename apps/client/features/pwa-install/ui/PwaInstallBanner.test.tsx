import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { getEndOfKstDayMs, PWA_INSTALL_DISMISSED_UNTIL_KEY, buildKakaoExternalBrowserUrl, detectPwaInstallEnvironment, dismissPwaBanner, isPwaBannerDismissed } from '../model/pwa-install';
import { resetPwaInstallPromptStateForTest } from '../model/usePwaInstall';

import { PwaInstallBanner } from './PwaInstallBanner';
import { PwaInstallMenuButton } from './PwaInstallMenuButton';

const { toast } = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock('@repo/ui-composition', () => ({ toast }));

const setUserAgent = (value: string) => {
  Object.defineProperty(window.navigator, 'userAgent', { value, configurable: true });
};

const setStandalone = (standalone: boolean) => {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: query === '(display-mode: standalone)' ? standalone : false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn()
    }))
  });
};

describe('pwa-install environment detection', () => {
  it('classifies desktop, standalone, in-app, ios, and android environments', () => {
    expect(
      detectPwaInstallEnvironment({
        userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/130.0.0.0',
        isStandalone: false,
        hasNativePrompt: false
      }).mode
    ).toBe('unsupported');

    expect(
      detectPwaInstallEnvironment({
        userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1',
        isStandalone: true,
        hasNativePrompt: false
      }).mode
    ).toBe('installed');

    expect(
      detectPwaInstallEnvironment({
        userAgent: 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 KAKAOTALK 11.0.0',
        isStandalone: false,
        hasNativePrompt: false
      })
    ).toEqual({ mode: 'in-app-browser', platform: 'android', inAppBrowser: 'kakao', isIosChrome: false });

    expect(
      detectPwaInstallEnvironment({
        userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/130.0.0.0',
        isStandalone: false,
        hasNativePrompt: true
      })
    ).toEqual({ mode: 'native-prompt', platform: 'other', inAppBrowser: null, isIosChrome: false });

    expect(
      detectPwaInstallEnvironment({
        userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 CriOS/130.0.0.0 Mobile/15E148 Safari/604.1',
        isStandalone: false,
        hasNativePrompt: false
      })
    ).toEqual({ mode: 'ios-guide', platform: 'ios', inAppBrowser: null, isIosChrome: true });

    expect(
      detectPwaInstallEnvironment({
        userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',
        isStandalone: false,
        hasNativePrompt: false
      })
    ).toEqual({ mode: 'in-app-browser', platform: 'ios', inAppBrowser: 'other', isIosChrome: false });

    expect(
      detectPwaInstallEnvironment({
        userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36',
        referrer: 'android-app://com.google.android.gm/',
        isStandalone: false,
        hasNativePrompt: false
      })
    ).toEqual({ mode: 'in-app-browser', platform: 'android', inAppBrowser: 'mail', isIosChrome: false });

    expect(
      detectPwaInstallEnvironment({
        userAgent: 'Mozilla/5.0 (Linux; Android 14) Chrome/130.0.0.0 Mobile Safari/537.36',
        isStandalone: false,
        hasNativePrompt: true
      }).mode
    ).toBe('native-prompt');

    expect(
      detectPwaInstallEnvironment({
        userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15',
        maxTouchPoints: 1,
        isCoarsePointer: true,
        isStandalone: false,
        hasNativePrompt: false
      }).mode
    ).toBe('ios-guide');

    expect(
      detectPwaInstallEnvironment({
        userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36',
        maxTouchPoints: 5,
        isCoarsePointer: true,
        isStandalone: false,
        hasNativePrompt: false
      }).mode
    ).toBe('android-guide');

    expect(
      detectPwaInstallEnvironment({
        userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1',
        isStandalone: false,
        hasNativePrompt: false
      }).mode
    ).toBe('ios-guide');
  });

  it('persists dismissal until the end of the KST day and validates external browser URL scheme', () => {
    const now = Date.parse('2026-12-20T17:26:55+09:00');
    const endOfDay = Date.parse('2026-12-21T00:00:00+09:00');
    const store = new Map<string, string>();
    const storage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      }
    };
    expect(getEndOfKstDayMs(now)).toBe(endOfDay);
    expect(isPwaBannerDismissed(storage, now)).toBe(false);
    dismissPwaBanner(storage, now);
    expect(store.get(PWA_INSTALL_DISMISSED_UNTIL_KEY)).toBe(String(endOfDay));
    expect(isPwaBannerDismissed(storage, Date.parse('2026-12-20T23:59:59+09:00'))).toBe(true);
    expect(isPwaBannerDismissed(storage, endOfDay)).toBe(false);

    expect(buildKakaoExternalBrowserUrl('https://miriondon.com/settlement/monthly')).toBe('kakaotalk://web/openExternal?url=https%3A%2F%2Fmiriondon.com%2Fsettlement%2Fmonthly');
    expect(buildKakaoExternalBrowserUrl('javascript:alert(1)')).toBeNull();
  });
});

describe('PwaInstallBanner and PwaInstallMenuButton', () => {
  beforeEach(() => {
    localStorage.clear();
    resetPwaInstallPromptStateForTest();
    setStandalone(false);
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('shows iOS guide banner, dismisses it for today, and keeps settings entry visible', async () => {
    setUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1');
    render(
      <>
        <PwaInstallBanner />
        <PwaInstallMenuButton variant="sheet" />
      </>
    );

    expect(screen.getByRole('region', { name: '앱 설치 안내' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '방법 보기' }));
    expect(await screen.findByLabelText('공유 아이콘')).toBeTruthy();
    expect(screen.getByLabelText('홈 화면에 추가 아이콘')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '확인했어요' }));

    fireEvent.click(screen.getByRole('button', { name: '오늘 하루 앱 설치 안내 닫기' }));
    expect(screen.queryByRole('region', { name: '앱 설치 안내' })).toBeNull();
    expect(localStorage.getItem(PWA_INSTALL_DISMISSED_UNTIL_KEY)).not.toBeNull();
    expect(screen.getByText('홈 화면에 앱 추가')).toBeTruthy();
  });

  it('설치 이벤트 없는 Android Chrome에서도 배너와 전체 메뉴를 표시하고 다음 날 배너를 복구한다', () => {
    setUserAgent('Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 Chrome/135.0.0.0 Mobile Safari/537.36');
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2026-12-30T23:59:59+09:00'));
      render(
        <>
          <PwaInstallBanner />
          <PwaInstallMenuButton variant="sheet" />
        </>
      );
      expect(screen.getByText('방법 보기')).toBeTruthy();
      fireEvent.click(screen.getByLabelText('오늘 하루 앱 설치 안내 닫기'));
      expect(screen.queryByText('방법 보기')).toBeNull();
      expect(screen.getByText('홈 화면에 앱 추가')).toBeTruthy();
      act(() => {
        vi.advanceTimersByTime(1100);
      });
      expect(screen.getByText('방법 보기')).toBeTruthy();
    } finally {
      cleanup();
      vi.useRealTimers();
    }
  });

  it('Android 플랫폼 힌트가 있으면 데스크톱 UA에서도 설치 방법을 표시한다', () => {
    expect(detectPwaInstallEnvironment({ userAgent: 'Mozilla/5.0 (X11; Linux x86_64) Chrome/135', platformHint: 'Android', isStandalone: false, hasNativePrompt: false }).mode).toBe('android-guide');
  });

  it('모바일 전체 메뉴는 기기를 판별할 수 없어도 설치 가이드로 연결한다', () => {
    setUserAgent('Unknown');
    render(<PwaInstallMenuButton variant="sheet" />);
    expect(screen.getByRole('link', { name: '앱 설치 방법' }).getAttribute('href')).toBe('/guides/install');
  });

  it('shows in-app browser guidance with external browser button for Android KakaoTalk', async () => {
    setUserAgent('Mozilla/5.0 (Linux; Android 14; SM-S928N) AppleWebKit/537.36 KAKAOTALK 11.0.0');
    render(<PwaInstallBanner />);

    expect(screen.getByText('외부 브라우저로 열어 주세요')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '열기 안내' }));
    expect(await screen.findByRole('button', { name: '외부 브라우저로 열기' })).toBeTruthy();
  });

  it('triggers native install prompt on Android when beforeinstallprompt is captured', async () => {
    setUserAgent('Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/130.0.0.0 Mobile Safari/537.36');
    render(<PwaInstallBanner />);

    const prompt = vi.fn().mockResolvedValue(undefined);
    const event = Object.assign(new Event('beforeinstallprompt'), {
      platforms: ['web'],
      prompt,
      userChoice: Promise.resolve({ outcome: 'accepted' as const, platform: 'web' })
    });
    act(() => {
      window.dispatchEvent(event);
    });

    fireEvent.click(await screen.findByRole('button', { name: '설치' }));
    await waitFor(() => expect(prompt).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByRole('region', { name: '앱 설치 안내' })).toBeNull());
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: '홈 화면에 추가했어요' }));
  });

  it('hides both banner and menu entry when running in standalone mode', () => {
    setUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1');
    setStandalone(true);
    render(
      <>
        <PwaInstallBanner />
        <PwaInstallMenuButton variant="sheet" />
      </>
    );

    expect(screen.queryByRole('region', { name: '앱 설치 안내' })).toBeNull();
    expect(screen.queryByText('홈 화면에 앱 추가')).toBeNull();
  });

  it('shows desktop sidebar install button without banner when beforeinstallprompt is captured', async () => {
    setUserAgent('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/130.0.0.0 Safari/537.36');
    render(
      <>
        <PwaInstallBanner />
        <PwaInstallMenuButton variant="sidebar" />
      </>
    );

    expect(screen.queryByRole('button', { name: '앱으로 설치' })).toBeNull();

    const prompt = vi.fn().mockResolvedValue(undefined);
    const event = Object.assign(new Event('beforeinstallprompt'), {
      platforms: ['web'],
      prompt,
      userChoice: Promise.resolve({ outcome: 'accepted' as const, platform: 'web' })
    });
    act(() => {
      window.dispatchEvent(event);
    });

    expect(screen.queryByRole('region', { name: '앱 설치 안내' })).toBeNull();
    fireEvent.click(await screen.findByRole('button', { name: '앱으로 설치' }));
    await waitFor(() => expect(prompt).toHaveBeenCalledTimes(1));
  });

  it('shows Chrome address bar share guidance on iOS Chrome', async () => {
    setUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 CriOS/130.0.0.0 Mobile/15E148 Safari/604.1');
    render(<PwaInstallBanner />);

    fireEvent.click(screen.getByRole('button', { name: '방법 보기' }));
    expect(await screen.findByText(/Chrome의 공유/)).toBeTruthy();
  });
});
