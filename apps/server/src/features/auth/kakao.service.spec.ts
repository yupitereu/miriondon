import { ConfigService } from '@nestjs/config';

import { KakaoService } from './kakao.service';

describe('KakaoService', () => {
  const values: Record<string, string> = { KAKAO_REST_API_KEY: 'key', KAKAO_CLIENT_SECRET: 'secret', KAKAO_REDIRECT_URI: 'http://localhost:8000/auth/kakao/callback' };
  const service = new KakaoService({ get: (key: string) => values[key] } as ConfigService);
  afterEach(() => jest.restoreAllMocks());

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
});
