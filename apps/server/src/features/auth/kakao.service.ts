import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

type KakaoProfile = { id: string; nickname: string | null; email: string | null };

@Injectable()
export class KakaoService {
  constructor(private readonly config: ConfigService) {}

  private required(name: string): string {
    const value = this.config.get<string>(name)?.trim();
    if (!value) throw new Error(`${name} is not configured`);
    return value;
  }

  authorizationUrl(state: string): string {
    this.required('KAKAO_CLIENT_SECRET');
    const url = new URL('https://kauth.kakao.com/oauth/authorize');
    url.search = new URLSearchParams({ response_type: 'code', client_id: this.required('KAKAO_REST_API_KEY'), redirect_uri: this.required('KAKAO_REDIRECT_URI'), state }).toString();
    return url.toString();
  }

  async getProfile(code: string): Promise<KakaoProfile> {
    const form = new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: this.required('KAKAO_REST_API_KEY'),
      client_secret: this.required('KAKAO_CLIENT_SECRET'),
      redirect_uri: this.required('KAKAO_REDIRECT_URI'),
      code
    });
    const tokenResponse = await fetch('https://kauth.kakao.com/oauth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=utf-8' },
      body: form,
      signal: AbortSignal.timeout(10000)
    });
    if (!tokenResponse.ok) throw new Error('Kakao token request failed');
    const token: unknown = await tokenResponse.json();
    if (!token || typeof token !== 'object' || !('access_token' in token) || typeof token.access_token !== 'string') throw new Error('Invalid Kakao token');
    const response = await fetch('https://kapi.kakao.com/v2/user/me', { method: 'GET', headers: { Authorization: `Bearer ${token.access_token}` }, signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error('Kakao profile request failed');
    const body = await response.text();
    const profile = JSON.parse(body, (key: string, value: unknown, context?: { source?: string }) => {
      if (key === 'id' && typeof value === 'number' && context?.source && /^\d+$/.test(context.source)) return context.source;
      return value;
    }) as { id?: unknown; kakao_account?: { email?: unknown; profile?: { nickname?: unknown } } };
    if (typeof profile.id !== 'string' || !/^[1-9]\d{0,18}$/.test(profile.id)) throw new Error('Invalid Kakao user identifier');
    return {
      id: profile.id,
      nickname: typeof profile.kakao_account?.profile?.nickname === 'string' ? profile.kakao_account.profile.nickname : null,
      email: typeof profile.kakao_account?.email === 'string' ? profile.kakao_account.email : null
    };
  }
}
