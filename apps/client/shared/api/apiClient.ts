import { dialog } from '@repo/ui-composition';
import axios from 'axios';

declare module 'axios' {
  interface AxiosRequestConfig {
    session?: 'optional';
  }
}

const apiServerUrl = process.env.NEXT_PUBLIC_API_SERVER_URL ?? 'http://localhost:8000';

export const apiClient = axios.create({
  baseURL: apiServerUrl,
  withCredentials: true
});

let sessionNoticeOpen = false;
let serverNoticeOpen = false;

apiClient.interceptors.response.use(undefined, (error: unknown) => {
  if (typeof window === 'undefined' || !axios.isAxiosError(error) || axios.isCancel(error)) return Promise.reject(error);

  const status = error.response?.status;
  if (status === 401 && error.config?.session !== 'optional' && window.location.pathname !== '/auth') {
    if (!sessionNoticeOpen) {
      sessionNoticeOpen = true;
      void dialog.alert({ title: '로그인이 필요해요', description: '로그인 상태가 만료되었거나 확인되지 않았어요. 다시 로그인해 주세요.' }).then(async () => {
        try {
          await apiClient.post('/auth/clear-invalid-session', undefined, { session: 'optional' });
          window.location.assign('/auth');
        } catch (cleanupError) {
          if (axios.isAxiosError(cleanupError) && cleanupError.response?.status === 409) {
            window.location.reload();
          } else {
            sessionNoticeOpen = false;
            if (!axios.isAxiosError(cleanupError) || (cleanupError.response && cleanupError.response.status < 500)) {
              await dialog.alert({ title: '로그인 상태를 정리하지 못했어요', description: '잠시 후 다시 시도해 주세요.' });
            }
          }
        }
      });
    }
  } else if ((status === undefined || status >= 500) && !serverNoticeOpen) {
    serverNoticeOpen = true;
    void dialog.alert({ title: '서비스에 연결하지 못했어요', description: '잠시 후 다시 시도해 주세요.' }).finally(() => {
      serverNoticeOpen = false;
    });
  }

  return Promise.reject(error);
});
