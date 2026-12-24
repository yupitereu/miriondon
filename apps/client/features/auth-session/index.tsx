'use client';

import { dialog, toast } from '@repo/ui-composition';
import { Button } from '@repo/ui-core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { Loader2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { createContext, useContext, useEffect, type ReactNode } from 'react';

import { ASSET_STATES_QUERY_KEY } from '@/entities/asset';
import { useLedgerSelection } from '@/entities/ledger';
import { apiClient, setSessionTransition } from '@/shared/api';
import { clearChatFiles, identifyAnalyticsUser, parseProfileHint, resetAnalyticsUser, type ProfileHint } from '@/shared/lib';
import type { AuthMeResponseDto, ProfileSettingsDto } from '@/shared/types';

export const AUTH_ME_QUERY_KEY = ['auth', 'me'] as const;
export const PROFILE_QUERY_KEY = ['profile'] as const;
export const TAX_PROFILE_QUERY_KEY = ['profile', 'tax'] as const;
export { TermsConsentDialog } from './TermsConsentDialog';

const ProfileAvatarHintsContext = createContext<{ profileHint?: ProfileHint }>({});

/** 인증 보호 레이아웃에서 읽은 단일 프로필 표시 힌트를 공통 앱 셸에 전달한다. */
export const useProfileAvatarHints = () => useContext(ProfileAvatarHintsContext);

const SESSION_HINT_COOKIE = 'session_hint';
const PROFILE_HINT_COOKIE = 'profile_hint';
const LEGACY_SESSION_HINT_COOKIE = 'miriondon_session_hint';
const LEGACY_PROFILE_AVATAR_COLOR_COOKIE = 'miriondon_profile_avatar_color';
const LEGACY_PROFILE_AVATAR_IMAGE_COOKIE = 'miriondon_profile_avatar_image';

const profileHintSharedDomain = () => {
  const hostname = window.location.hostname;
  return hostname === 'miriondon.com' || hostname.endsWith('.miriondon.com') ? '; Domain=.miriondon.com' : '';
};

const writeUiCookie = (name: string, value: string, maxAge: number, sharedDomain = false) => {
  if (typeof document === 'undefined') return;
  const secure = window.location.protocol === 'https:' ? '; Secure' : '';
  const domain = sharedDomain ? profileHintSharedDomain() : '';
  document.cookie = `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${maxAge}; SameSite=Lax${secure}${domain}`;
};

const clearUiCookie = (name: string, sharedDomain = false) => {
  if (typeof document === 'undefined') return;
  const secure = window.location.protocol === 'https:' ? '; Secure' : '';
  const domain = sharedDomain ? profileHintSharedDomain() : '';
  document.cookie = `${name}=; Path=/; Max-Age=0; SameSite=Lax${secure}${domain}`;
};

const profileHintMaxAge = (avatarSrc?: string) => {
  const maximum = 60 * 60 * 24 * 7;
  if (!avatarSrc) return maximum;
  try {
    const url = new URL(avatarSrc);
    const date = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(url.searchParams.get('X-Amz-Date') ?? '');
    const expiresIn = Number(url.searchParams.get('X-Amz-Expires'));
    if (!date || !Number.isInteger(expiresIn) || expiresIn < 1 || expiresIn > maximum) return maximum;
    const expiresAt = Date.UTC(Number(date[1]), Number(date[2]) - 1, Number(date[3]), Number(date[4]), Number(date[5]), Number(date[6])) + expiresIn * 1000;
    return Math.max(0, Math.min(maximum, Math.floor((expiresAt - Date.now()) / 1000)));
  } catch {
    return maximum;
  }
};

/** 인증 정보가 아닌 화면 초기화용 힌트만 쿠키에 기록한다. */
export const markSessionPresent = () => {
  clearUiCookie(LEGACY_SESSION_HINT_COOKIE);
  writeUiCookie(SESSION_HINT_COOKIE, '1', 60 * 60 * 24 * 7);
};

export const clearSessionHint = () => {
  clearUiCookie(SESSION_HINT_COOKIE);
  clearUiCookie(LEGACY_SESSION_HINT_COOKIE);
};

export const clearProfileHint = () => {
  clearUiCookie(PROFILE_HINT_COOKIE);
  clearUiCookie(PROFILE_HINT_COOKIE, true);
  clearUiCookie(LEGACY_PROFILE_AVATAR_COLOR_COOKIE);
  clearUiCookie(LEGACY_PROFILE_AVATAR_IMAGE_COOKIE);
};

const readProfileHintFromDocument = () => {
  if (typeof document === 'undefined') return undefined;
  const cookie = document.cookie.split('; ').find((item) => item.startsWith(`${PROFILE_HINT_COOKIE}=`));
  if (!cookie) return undefined;
  try {
    return parseProfileHint(decodeURIComponent(cookie.slice(PROFILE_HINT_COOKIE.length + 1)));
  } catch {
    return undefined;
  }
};

const writeProfileHint = (hint: ProfileHint) => {
  clearUiCookie(LEGACY_PROFILE_AVATAR_COLOR_COOKIE);
  clearUiCookie(LEGACY_PROFILE_AVATAR_IMAGE_COOKIE);
  const sharedDomain = Boolean(profileHintSharedDomain());
  if (sharedDomain) clearUiCookie(PROFILE_HINT_COOKIE);
  writeUiCookie(PROFILE_HINT_COOKIE, JSON.stringify(hint), profileHintMaxAge(hint.avatarSrc), sharedDomain);
};

export const setProfileIdentityHint = (name?: string | null, email?: string | null) => {
  const current = readProfileHintFromDocument();
  writeProfileHint({ ...current, name: name?.trim() || '내 정보', email: email ?? '' });
};

/** 프로필 이미지 경로나 색상을 기존 이름·이메일 힌트와 함께 저장한다. */
export const setProfileHint = (avatarSrc: string | null, color: string, name?: string, email?: string) => {
  const current = readProfileHintFromDocument();
  writeProfileHint({
    ...(name !== undefined || current?.name ? { name: name?.trim() || current?.name || '내 정보' } : {}),
    ...(email !== undefined || current?.email ? { email: email ?? current?.email ?? '' } : {}),
    ...(avatarSrc ? { avatarSrc, hasAvatarImage: true } : { avatarColor: color, hasAvatarImage: false })
  });
};

const DEMO_SESSION_STORAGE_KEY = 'miriondon:demo-session';

const hasActiveDemoSession = () => {
  if (typeof window === 'undefined') return false;
  try {
    return Boolean(window.sessionStorage.getItem(DEMO_SESSION_STORAGE_KEY));
  } catch {
    return false;
  }
};

const clearStoredDemoSession = () => {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(DEMO_SESSION_STORAGE_KEY);
    window.dispatchEvent(new Event('miriondon:demo-session-change'));
  } catch {
    // 무시한다.
  }
};

const fetchSession = async () => {
  try {
    const { data } = await apiClient.get<AuthMeResponseDto>('/auth/me', { session: 'optional' });
    if (!hasActiveDemoSession()) {
      markSessionPresent();
      setProfileIdentityHint(data.displayName, data.email);
      identifyAnalyticsUser(data.id);
    }
    return data;
  } catch (error) {
    if (axios.isAxiosError(error) && error.response?.status === 401) {
      if (hasActiveDemoSession()) {
        clearStoredDemoSession();
      } else {
        clearChatFiles();
        clearSessionHint();
        clearProfileHint();
      }
    }
    throw error;
  }
};

const fetchLedgerProfile = async () => {
  const { data } = await apiClient.get<ProfileSettingsDto>('/profile', { session: 'optional' });
  if (!hasActiveDemoSession()) setProfileHint(data.avatarSrc, data.avatarColor);
  return data;
};

export const useSession = (options?: { enabled?: boolean; staleTime?: number; refetchOnMount?: boolean | 'always' }) =>
  useQuery({
    queryKey: AUTH_ME_QUERY_KEY,
    enabled: options?.enabled ?? true,
    staleTime: options?.staleTime ?? 0,
    refetchOnMount: options?.refetchOnMount ?? 'always',
    retry: false,
    queryFn: fetchSession
  });

export const useCachedSession = (enabled = true) =>
  useQuery({
    queryKey: AUTH_ME_QUERY_KEY,
    enabled,
    staleTime: Infinity,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
    queryFn: fetchSession
  });

const fetchRequiredLedgerProfile = async () => {
  const { data } = await apiClient.get<ProfileSettingsDto>('/profile');
  if (!hasActiveDemoSession()) setProfileHint(data.avatarSrc, data.avatarColor);
  return data;
};

const useHasProfileError = () => useQueryClient().getQueryState(PROFILE_QUERY_KEY)?.status === 'error';

export const useLedgerProfile = (enabled: boolean) => {
  const hasError = useHasProfileError();
  return useQuery({
    queryKey: PROFILE_QUERY_KEY,
    enabled: enabled && !hasError,
    refetchOnMount: true,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
    queryFn: fetchLedgerProfile
  });
};

export const useRequiredLedgerProfile = () => {
  const hasError = useHasProfileError();
  return useQuery({
    queryKey: PROFILE_QUERY_KEY,
    enabled: !hasError,
    staleTime: 60 * 1000,
    refetchOnMount: true,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
    queryFn: fetchRequiredLedgerProfile
  });
};

export const useCachedLedgerProfile = (enabled = true) => {
  const hasError = useHasProfileError();
  return useQuery({
    queryKey: PROFILE_QUERY_KEY,
    enabled: enabled && !hasError,
    staleTime: Infinity,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
    queryFn: fetchLedgerProfile
  });
};

const resetClientSessionState = (queryClient: ReturnType<typeof useQueryClient>) => {
  setSessionTransition('ended');
  clearChatFiles();
  clearSessionHint();
  clearProfileHint();
  resetAnalyticsUser();
  if (typeof window !== 'undefined') {
    for (let i = window.sessionStorage.length - 1; i >= 0; i--) {
      const key = window.sessionStorage.key(i);
      if (key?.startsWith('miriondon-ai-chat:')) window.sessionStorage.removeItem(key);
    }
  }
  useLedgerSelection.getState().selectLedger(null);
  queryClient.removeQueries({ queryKey: AUTH_ME_QUERY_KEY });
  queryClient.removeQueries({ queryKey: PROFILE_QUERY_KEY });
  queryClient.removeQueries({ queryKey: TAX_PROFILE_QUERY_KEY });
  queryClient.removeQueries({ queryKey: ASSET_STATES_QUERY_KEY });
};

export const useLogout = (options?: { onSuccess?: () => void }) => {
  const queryClient = useQueryClient();
  const logout = useMutation({
    mutationFn: async () => {
      setSessionTransition('ending');
      await apiClient.post('/auth/logout', undefined, { session: 'optional', errorNotice: 'handled' });
    },
    onSuccess: () => {
      resetClientSessionState(queryClient);
      toast({ title: '로그아웃했어요' });
      options?.onSuccess?.();
    },
    onError: () => {
      setSessionTransition('active');
      void dialog.alert({ title: '로그아웃하지 못했어요', description: '잠시 후 다시 시도해 주세요.' });
    }
  });

  const confirmAndLogout = async () => {
    const confirmed = await dialog.confirm({
      title: '로그아웃할까요?',
      description: '현재 기기에서 로그아웃해요.',
      confirmText: '로그아웃',
      cancelText: '취소'
    });
    if (confirmed) logout.mutate();
  };

  return { logout, confirmAndLogout };
};

export const useWithdrawAccount = (options?: { onSuccess?: () => void }) => {
  const queryClient = useQueryClient();
  const router = useRouter();
  const withdraw = useMutation({
    mutationFn: async () => {
      setSessionTransition('ending');
      await apiClient.delete('/profile', { errorNotice: 'handled' });
    },
    onSuccess: async () => {
      resetClientSessionState(queryClient);
      options?.onSuccess?.();
      await dialog.alert({ title: '회원 탈퇴가 완료되었어요', description: '그동안 이용해 주셔서 감사해요.' });
      router.replace('/auth');
    },
    onError: (error: unknown) => {
      setSessionTransition('active');
      if (axios.isAxiosError(error) && error.response?.status === 401) return;
      const message = axios.isAxiosError<{ message?: string }>(error) ? error.response?.data?.message : undefined;
      void dialog.alert({
        title: '탈퇴할 수 없어요',
        description: message ?? '잠시 후 다시 시도해 주세요.'
      });
    }
  });

  const confirmAndWithdraw = async () => {
    const phrase = '회원 탈퇴';
    const input = await dialog.prompt({
      title: '정말 탈퇴할까요?',
      description: `확인을 위해 아래에 '${phrase}'를 입력해 주세요.`,
      notice: '탈퇴 시 계정 정보와 개인 프로필은 파기되며, 다른 구성원이 참여 중인 가계부의 소유자는 먼저 가계부를 삭제해야 탈퇴할 수 있어요.',
      label: '탈퇴 확인 문구',
      placeholder: phrase,
      confirmText: '탈퇴',
      variant: 'destructive',
      validate: (value) => (value.trim() === phrase ? null : `'${phrase}'를 정확히 입력해 주세요.`)
    });
    if (input !== null) withdraw.mutate();
  };

  return { withdraw, confirmAndWithdraw };
};

export const AuthGuard = ({ children, fallback, profileHint }: { children: ReactNode; fallback?: ReactNode; profileHint?: ProfileHint }) => {
  const router = useRouter();
  const queryClient = useQueryClient();
  const session = useSession({ staleTime: 60 * 1000, refetchOnMount: true });
  const unauthorized = axios.isAxiosError(session.error) && session.error.response?.status === 401;

  useEffect(() => {
    if (unauthorized || queryClient.getQueryData(PROFILE_QUERY_KEY)) return;
    void queryClient.prefetchQuery({
      queryKey: PROFILE_QUERY_KEY,
      staleTime: 60 * 1000,
      retry: false,
      queryFn: fetchLedgerProfile
    });
  }, [queryClient, unauthorized]);

  useEffect(() => {
    if (unauthorized && !session.isFetching) router.replace('/auth');
  }, [router, session.isFetching, unauthorized]);

  if (session.isSuccess) return <ProfileAvatarHintsContext value={{ profileHint }}>{children}</ProfileAvatarHintsContext>;
  if (session.isError && !unauthorized && !session.isFetching) {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center gap-3 p-5 text-center">
        <p>로그인 상태를 확인하지 못했어요.</p>
        <Button type="button" onClick={() => void session.refetch()}>
          다시 시도
        </Button>
      </main>
    );
  }
  if (fallback !== undefined) return fallback;
  return (
    <main className="flex min-h-dvh items-center justify-center">
      <div role="status" aria-label="불러오는 중">
        <Loader2 aria-hidden="true" className="size-6 animate-spin text-muted-foreground" />
      </div>
    </main>
  );
};
