'use client';

import { dialog, toast } from '@repo/ui-composition';
import { Button } from '@repo/ui-core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';

import { apiClient } from '@/shared/api';
import type { AuthMeResponseDto, ProfileSettingsDto } from '@/shared/types';

export const AUTH_ME_QUERY_KEY = ['auth', 'me'] as const;
export const PROFILE_QUERY_KEY = ['profile'] as const;
export const TAX_PROFILE_QUERY_KEY = ['onboarding', 'tax-profile'] as const;

const fetchSession = async () => (await apiClient.get<AuthMeResponseDto>('/auth/me', { session: 'optional' })).data;
const fetchLedgerProfile = async () => (await apiClient.get<ProfileSettingsDto>('/profile')).data;

export const useSession = () =>
  useQuery({
    queryKey: AUTH_ME_QUERY_KEY,
    staleTime: 0,
    refetchOnMount: 'always',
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

export const useLedgerProfile = (enabled: boolean) =>
  useQuery({
    queryKey: PROFILE_QUERY_KEY,
    enabled,
    retry: false,
    queryFn: fetchLedgerProfile
  });

export const useCachedLedgerProfile = (enabled = true) =>
  useQuery({
    queryKey: PROFILE_QUERY_KEY,
    enabled,
    staleTime: Infinity,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
    queryFn: fetchLedgerProfile
  });

export const useLogout = (options?: { onSuccess?: () => void }) => {
  const queryClient = useQueryClient();
  const logout = useMutation({
    mutationFn: async () => {
      await apiClient.post('/auth/logout', undefined, { session: 'optional', errorNotice: 'handled' });
    },
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: AUTH_ME_QUERY_KEY });
      queryClient.removeQueries({ queryKey: PROFILE_QUERY_KEY });
      queryClient.removeQueries({ queryKey: TAX_PROFILE_QUERY_KEY });
      toast({ title: '로그아웃했어요' });
      options?.onSuccess?.();
    },
    onError: () => {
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

export const AuthGuard = ({ children }: { children: ReactNode }) => {
  const router = useRouter();
  const session = useSession();
  const unauthorized = axios.isAxiosError(session.error) && session.error.response?.status === 401;

  useEffect(() => {
    if (unauthorized && !session.isFetching) router.replace('/auth');
  }, [router, session.isFetching, unauthorized]);

  if (session.isSuccess && !session.isFetching) return children;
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
  return <main className="flex min-h-dvh items-center justify-center text-sm text-muted-foreground">로그인 상태를 확인하고 있어요.</main>;
};
