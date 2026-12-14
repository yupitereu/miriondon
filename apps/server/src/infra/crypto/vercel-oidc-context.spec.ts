import { getVercelOidcToken as getLocalToken } from '@vercel/oidc';

import { getVercelOidcToken, runWithVercelOidcToken } from './vercel-oidc-context';

jest.mock('@vercel/oidc', () => ({ getVercelOidcToken: jest.fn() }));

describe('KMS subject tokens', () => {
  const local = jest.mocked(getLocalToken);
  beforeEach(() => {
    jest.replaceProperty(process, 'env', { ...process.env, VERCEL: '', VERCEL_ENV: 'development', NODE_ENV: 'test', VERCEL_OIDC_TOKEN: 'stale' });
    local.mockReset();
  });
  afterEach(() => jest.restoreAllMocks());

  it('shares only pending refreshes and checks freshness again on the next exchange', async () => {
    local.mockResolvedValueOnce('fresh').mockResolvedValueOnce('next');
    await expect(Promise.all([getVercelOidcToken(), getVercelOidcToken()])).resolves.toEqual(['fresh', 'fresh']);
    expect(local).toHaveBeenCalledTimes(1);
    expect(local).toHaveBeenCalledWith({ expirationBufferMs: 40_500_000 });
    await expect(getVercelOidcToken()).resolves.toBe('next');
  });

  it('allows recovery after a failed local refresh', async () => {
    local.mockRejectedValueOnce(new Error('private')).mockResolvedValueOnce('fresh');
    await expect(getVercelOidcToken()).rejects.toThrow('OIDC_LOCAL_REFRESH_FAILED');
    await expect(getVercelOidcToken()).resolves.toBe('fresh');
  });

  it.each(['production', 'preview'])('isolates concurrent %s requests and rejects missing headers', async (env) => {
    process.env.VERCEL_ENV = env;
    const read = (token: string) =>
      runWithVercelOidcToken(token, async () => {
        await Promise.resolve();
        return getVercelOidcToken();
      });
    await expect(Promise.all([read('a'), read('b')])).resolves.toEqual(['a', 'b']);
    await expect(getVercelOidcToken()).rejects.toThrow('OIDC_HEADER_MISSING');
    expect(local).not.toHaveBeenCalled();
  });
});
