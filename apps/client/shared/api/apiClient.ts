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

export const apiClient = axios.create({
  baseURL: apiServerUrl,
  withCredentials: true
});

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
  } else if (error.code === 'ERR_NETWORK' && status === undefined && error.config?.errorNotice !== 'handled' && !serverNoticeOpen) {
    serverNoticeOpen = true;
    void dialog.alert({ title: '서버에 연결할 수 없어요', description: '잠시 후 다시 시도해 주세요.' }).finally(() => {
      serverNoticeOpen = false;
    });
  }

  return Promise.reject(error);
});
