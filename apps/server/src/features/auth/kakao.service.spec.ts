import { ConfigService } from '@nestjs/config';

import { KakaoService } from './kakao.service';

describe('KakaoService', () => {
  const values: Record<string, string> = { KAKAO_REST_API_KEY: 'key', KAKAO_CLIENT_SECRET: 'secret', KAKAO_REDIRECT_URI: 'http://localhost:8000/auth/kakao/callback' };
  const service = new KakaoService({ get: (key: string) => values[key] } as ConfigService);
  afterEach(() => jest.restoreAllMocks());

  it('requests Kakao reauthentication only for explicit account switching', () => {
    expect(new URL(service.authorizationUrl('state')).searchParams.has('prompt')).toBe(false);
    expect(new URL(service.authorizationUrl('state', true)).searchParams.get('prompt')).toBe('login');
  });

  it('keeps a Kakao member number above JavaScript safe integer precision', async () => {
    jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce({ ok: true, json: async () => ({ access_token: 'token' }) } as Response)
      .mockResolvedValueOnce({ ok: true, text: async () => '{"id":9223372036854775807,"kakao_account":{"profile":{"nickname":"가명"}}}' } as Response);
    expect(await service.getProfile('code')).toEqual({ id: '9223372036854775807', nickname: '가명', email: null });
  });

  it('rejects a failed token exchange without requesting the profile', async () => {
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue({ ok: false } as Response);
    await expect(service.getProfile('code')).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('rejects malformed token responses without requesting the profile', async () => {
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValueOnce({ ok: true, json: async () => ({ access_token: 123 }) } as Response);
    await expect(service.getProfile('code')).rejects.toThrow('Invalid Kakao token');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('ignores malformed optional profile fields without losing the identifier', async () => {
    jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce({ ok: true, json: async () => ({ access_token: 'token' }) } as Response)
      .mockResolvedValueOnce({ ok: true, text: async () => '{"id":123,"kakao_account":{"email":123,"profile":{"nickname":false}}}' } as Response);
    await expect(service.getProfile('code')).resolves.toEqual({ id: '123', nickname: null, email: null });
  });

  it('rejects a malformed profile identifier', async () => {
    jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce({ ok: true, json: async () => ({ access_token: 'token' }) } as Response)
      .mockResolvedValueOnce({ ok: true, text: async () => '{"id":0}' } as Response);
    await expect(service.getProfile('code')).rejects.toThrow('Invalid Kakao user identifier');
  });
});
