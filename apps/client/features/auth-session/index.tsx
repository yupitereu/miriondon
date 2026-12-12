'use client';

import { dialog, toast } from '@repo/ui-composition';
import { Button } from '@repo/ui-core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { Loader2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';

import { ASSET_STATES_QUERY_KEY } from '@/entities/asset';
import { useLedgerSelection } from '@/entities/ledger';
import { apiClient, setSessionTransition } from '@/shared/api';
import type { AuthMeResponseDto, ProfileSettingsDto } from '@/shared/types';

export const AUTH_ME_QUERY_KEY = ['auth', 'me'] as const;
export const PROFILE_QUERY_KEY = ['profile'] as const;
export const TAX_PROFILE_QUERY_KEY = ['onboarding', 'tax-profile'] as const;

const fetchSession = async () => (await apiClient.get<AuthMeResponseDto>('/auth/me', { session: 'optional' })).data;
const fetchLedgerProfile = async () => (await apiClient.get<ProfileSettingsDto>('/profile')).data;

export const useSession = (options?: { staleTime?: number; refetchOnMount?: boolean | 'always' }) =>
  useQuery({
    queryKey: AUTH_ME_QUERY_KEY,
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
      setSessionTransition('ending');
      await apiClient.post('/auth/logout', undefined, { session: 'optional', errorNotice: 'handled' });
    },
    onSuccess: () => {
      setSessionTransition('ended');
      useLedgerSelection.getState().selectLedger(null);
      queryClient.removeQueries({ queryKey: AUTH_ME_QUERY_KEY });
      queryClient.removeQueries({ queryKey: PROFILE_QUERY_KEY });
      queryClient.removeQueries({ queryKey: TAX_PROFILE_QUERY_KEY });
      queryClient.removeQueries({ queryKey: ASSET_STATES_QUERY_KEY });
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

export const AuthGuard = ({ children, fallback }: { children: ReactNode; fallback?: ReactNode }) => {
  const router = useRouter();
  const session = useSession({ staleTime: 60 * 1000, refetchOnMount: true });
  const unauthorized = axios.isAxiosError(session.error) && session.error.response?.status === 401;

  useEffect(() => {
    if (unauthorized && !session.isFetching) router.replace('/auth');
  }, [router, session.isFetching, unauthorized]);

  if (session.isSuccess) return children;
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
