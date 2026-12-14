import { AsyncLocalStorage } from 'node:async_hooks';

import { getVercelOidcToken as getLocalToken } from '@vercel/oidc';

const oidcTokenContext = new AsyncLocalStorage<string | undefined>();
let localRefresh: Promise<string> | undefined;

export const runWithVercelOidcToken = <T>(token: string | undefined, next: () => T) => oidcTokenContext.run(token, next);

export const getVercelOidcToken = async () => {
  if (process.env.VERCEL === '1' || process.env.VERCEL_ENV === 'production' || process.env.VERCEL_ENV === 'preview' || process.env.NODE_ENV === 'production') {
    const token = oidcTokenContext.getStore();
    if (!token) throw new Error('OIDC_HEADER_MISSING');
    return token;
  }

  // 로컬 JWT는 12시간 유효하지만 Google 교환에는 발급 후 45분 이내인 토큰을 사용한다.
  localRefresh ??= getLocalToken({ expirationBufferMs: (12 * 60 - 45) * 60_000 })
    .catch(() => {
      throw new Error('OIDC_LOCAL_REFRESH_FAILED');
    })
    .finally(() => {
      localRefresh = undefined;
    });
  return localRefresh;
};
