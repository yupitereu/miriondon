import { dialog } from '@repo/ui-composition';
import axios from 'axios';

declare module 'axios' {
  interface AxiosRequestConfig {
    session?: 'optional';
    networkRetryCount?: number;
    errorNotice?: 'handled';
  }
}

const apiServerUrl = process.env.NEXT_PUBLIC_API_SERVER_URL ?? 'http://localhost:8000';
const DEMO_SESSION_STORAGE_KEY = 'miriondon:demo-session';

export type DemoSessionState = {
  sessionId: string;
  keySecret: string;
  ledgerId: string;
  expiresAt: string;
};

export const getDemoSession = (): DemoSessionState | null => {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(DEMO_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DemoSessionState>;
    if (!parsed || typeof parsed.sessionId !== 'string' || typeof parsed.keySecret !== 'string' || typeof parsed.ledgerId !== 'string' || typeof parsed.expiresAt !== 'string') {
      window.sessionStorage.removeItem(DEMO_SESSION_STORAGE_KEY);
      return null;
    }
    return parsed as DemoSessionState;
  } catch {
    return null;
  }
};

export const isDemoMode = () => Boolean(getDemoSession());

export const setDemoSession = (session: DemoSessionState) => {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(DEMO_SESSION_STORAGE_KEY, JSON.stringify(session));
    window.dispatchEvent(new Event('miriondon:demo-session-change'));
  } catch {
    // sessionStorage가 차단된 환경에서는 저장을 건너뛴다.
  }
};

export const clearDemoSession = () => {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(DEMO_SESSION_STORAGE_KEY);
    window.dispatchEvent(new Event('miriondon:demo-session-change'));
  } catch {
    // 무시한다.
  }
};

export const apiClient = axios.create({
  baseURL: apiServerUrl,
  withCredentials: true
});

apiClient.interceptors.request.use((config) => {
  const demo = getDemoSession();
  if (demo) {
    config.headers.set('X-Demo-Session', demo.sessionId);
    config.headers.set('X-Demo-Key', demo.keySecret);
  }
  return config;
});

/** API 응답에서 받은 내부 경로를 프로필 이미지 요청에 사용할 절대 URL로 바꾼다. */
export const apiAssetUrl = (src?: string | null) => {
  if (!src) return undefined;
  if (src.startsWith('blob:')) return src;

  try {
    const url = new URL(src, apiServerUrl);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : undefined;
  } catch {
    return undefined;
  }
};

let sessionNoticeOpen = false;
let serverNoticeOpen = false;
let sessionTransition: 'active' | 'ending' | 'ended' = 'active';

export const setSessionTransition = (state: typeof sessionTransition) => {
  sessionTransition = state;
};

apiClient.interceptors.response.use(undefined, async (error: unknown) => {
  if (typeof window === 'undefined' || !axios.isAxiosError(error) || axios.isCancel(error)) return Promise.reject(error);

  const status = error.response?.status;
  const config = error.config;
  if (!status && error.code === 'ERR_NETWORK' && config && ['get', 'head'].includes(config.method?.toLowerCase() ?? 'get') && (config.networkRetryCount ?? 0) < 2 && !config.signal?.aborted) {
    config.networkRetryCount = (config.networkRetryCount ?? 0) + 1;
    await new Promise((resolve) => setTimeout(resolve, 700));
    if (config.signal?.aborted) return Promise.reject(new axios.CanceledError());
    return apiClient.request(config);
  }
  if (status === 401 && sessionTransition === 'active' && error.config?.session !== 'optional' && window.location.pathname !== '/auth') {
    if (isDemoMode()) {
      if (!sessionNoticeOpen) {
        sessionNoticeOpen = true;
        clearDemoSession();
        void dialog.alert({ title: '체험 세션이 만료되었어요', description: '홈으로 돌아가 다시 체험하거나 무료로 가입해 이용해 보세요.' }).then(() => {
          window.location.assign('/');
        });
      }
      return Promise.reject(error);
    }
    if (!sessionNoticeOpen) {
      sessionNoticeOpen = true;
      void dialog.alert({ title: '로그인이 필요해요', description: '로그인 상태가 만료되었거나 확인되지 않았어요. 다시 로그인해 주세요.' }).then(async () => {
        try {
          await apiClient.post('/auth/clear-invalid-session', undefined, { session: 'optional', errorNotice: 'handled' });
          window.location.assign('/auth');
        } catch (cleanupError) {
          if (axios.isAxiosError(cleanupError) && cleanupError.response?.status === 409) {
            window.location.reload();
          } else {
            sessionNoticeOpen = false;
            await dialog.alert({ title: '로그인 상태를 정리하지 못했어요', description: '잠시 후 다시 시도해 주세요.' });
          }
        }
      });
    }
  } else if (
    config?.errorNotice !== 'handled' &&
    !serverNoticeOpen &&
    ((error.code === 'ERR_NETWORK' && status === undefined) || (status === 503 && error.response?.data?.code === 'KMS_UNAVAILABLE'))
  ) {
    serverNoticeOpen = true;
    void dialog.alert({ title: status === 503 ? '일시적으로 데이터를 처리할 수 없어요' : '서버에 연결할 수 없어요', description: '잠시 후 다시 시도해 주세요.' }).finally(() => {
      serverNoticeOpen = false;
    });
  }

  return Promise.reject(error);
});
