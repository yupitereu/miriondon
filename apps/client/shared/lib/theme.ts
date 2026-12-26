export const THEME_STORAGE_KEY = 'miriondon-theme';
export const LIGHT_THEME_COLOR = '#f8f8f9';
export const DARK_THEME_COLOR = '#0d0f12';

export type ThemeMode = 'system' | 'light' | 'dark';

export const THEME_OPTIONS: ReadonlyArray<{ value: ThemeMode; label: string }> = [
  { value: 'system', label: '시스템' },
  { value: 'light', label: '라이트' },
  { value: 'dark', label: '다크' }
];

export const isThemeMode = (value: string | null | undefined): value is ThemeMode =>
  value === 'system' || value === 'light' || value === 'dark';

export const readThemeMode = (): ThemeMode => {
  if (typeof window === 'undefined') return 'light';
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    return isThemeMode(stored) ? stored : 'light';
  } catch {
    return 'light';
  }
};

export const resolveIsDarkTheme = (mode: ThemeMode): boolean => {
  if (mode === 'dark') return true;
  if (mode === 'light') return false;
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
};

export const syncDocumentTheme = (mode: ThemeMode): boolean => {
  const isDark = resolveIsDarkTheme(mode);
  const root = document.documentElement;
  root.classList.toggle('dark', isDark);
  root.style.colorScheme = isDark ? 'dark' : 'light';
  root.style.backgroundColor = isDark ? DARK_THEME_COLOR : LIGHT_THEME_COLOR;
  if (document.body) {
    document.body.style.backgroundColor = isDark ? DARK_THEME_COLOR : LIGHT_THEME_COLOR;
  }
  const themeMeta = document.querySelector('meta[name="theme-color"]');
  if (themeMeta) {
    themeMeta.setAttribute('content', isDark ? DARK_THEME_COLOR : LIGHT_THEME_COLOR);
  }
  return isDark;
};

export const applyThemeMode = (mode: ThemeMode): boolean => {
  if (typeof window === 'undefined') return false;
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, mode);
  } catch {
    // 저장소 접근이 차단된 환경에서도 현재 세션 테마 전환은 유지한다.
  }
  return syncDocumentTheme(mode);
};

/**
 * 첫 페인트 전 `html.dark`, `color-scheme`, `theme-color`를 즉시 반영해 테마 깜빡임(FOUC)을 방지하는 인라인 스크립트.
 */
export const THEME_INIT_SCRIPT = `(() => {
  try {
    var mode = localStorage.getItem('${THEME_STORAGE_KEY}');
    var isDark = mode === 'dark' || (mode === 'system' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    var root = document.documentElement;
    root.classList.toggle('dark', isDark);
    root.style.colorScheme = isDark ? 'dark' : 'light';
    var bg = isDark ? '${DARK_THEME_COLOR}' : '${LIGHT_THEME_COLOR}';
    root.style.backgroundColor = bg;
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', bg);
  } catch (e) {}
})();`;
