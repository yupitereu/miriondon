'use client';

import { dialog, toast } from '@repo/ui-composition';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { useRouter } from 'next/navigation';
import { useSyncExternalStore } from 'react';

import { useLedgerSelection } from '@/entities/ledger';
import { apiClient, clearDemoSession, getDemoSession, setDemoSession, setSessionTransition, type DemoSessionState } from '@/shared/api';

const subscribeDemoSession = (callback: () => void) => {
  if (typeof window === 'undefined') return () => {};
  const handler = () => callback();
  window.addEventListener('miriondon:demo-session-change', handler);
  window.addEventListener('storage', handler);
  return () => {
    window.removeEventListener('miriondon:demo-session-change', handler);
    window.removeEventListener('storage', handler);
  };
};

let cachedRaw: string | null = null;
let cachedSnapshot: DemoSessionState | null = null;

const getClientSnapshot = (): DemoSessionState | null => {
  if (typeof window === 'undefined') return null;
  const current = getDemoSession();
  const raw = current ? JSON.stringify(current) : null;
  if (raw === cachedRaw) return cachedSnapshot;
  cachedRaw = raw;
  cachedSnapshot = current;
  return cachedSnapshot;
};

const getServerSnapshot = (): DemoSessionState | null => null;

type DemoPendingKind = 'start' | 'reset' | null;

let pendingKind: DemoPendingKind = null;
const pendingListeners = new Set<() => void>();

const setPendingKind = (next: DemoPendingKind) => {
  if (pendingKind === next) return;
  pendingKind = next;
  pendingListeners.forEach((listener) => listener());
};

const subscribePending = (callback: () => void) => {
  pendingListeners.add(callback);
  return () => {
    pendingListeners.delete(callback);
  };
};

export const useDemoPendingKind = () =>
  useSyncExternalStore(
    subscribePending,
    () => pendingKind,
    () => null
  );

export const useDemoSessionState = () => useSyncExternalStore(subscribeDemoSession, getClientSnapshot, getServerSnapshot);

export const useDemoActions = () => {
  const queryClient = useQueryClient();
  const router = useRouter();

  const startDemo = useMutation({
    mutationFn: async () => {
      setPendingKind('start');
      const { data } = await apiClient.post<DemoSessionState>('/demo/session', undefined, {
        session: 'optional',
        errorNotice: 'handled'
      });
      return data;
    },
    onSuccess: (session) => {
      setSessionTransition('active');
      setDemoSession(session);
      queryClient.clear();
      useLedgerSelection.getState().selectLedger(session.ledgerId);
      router.push('/settlement/monthly');
    },
    onError: (error: unknown) => {
      const message = axios.isAxiosError<{ message?: string }>(error) ? error.response?.data?.message : undefined;
      void dialog.alert({
        title: '체험을 시작하지 못했어요',
        description: message ?? '잠시 후 다시 시도해 주세요.'
      });
    },
    onSettled: () => {
      setPendingKind(null);
    }
  });

  const resetDemo = useMutation({
    mutationFn: async () => {
      setPendingKind('reset');
      const { data } = await apiClient.post<DemoSessionState>('/demo/session', undefined, {
        session: 'optional',
        errorNotice: 'handled'
      });
      return data;
    },
    onSuccess: (session) => {
      setSessionTransition('active');
      setDemoSession(session);
      queryClient.clear();
      useLedgerSelection.getState().selectLedger(session.ledgerId);
      toast({ title: '체험 가계부를 처음 상태로 되돌렸어요', description: 'AI 크레딧 잔액은 기존 그대로 유지돼요.' });
      router.replace('/settlement/monthly');
      router.refresh();
    },
    onError: (error: unknown) => {
      const message = axios.isAxiosError<{ message?: string }>(error) ? error.response?.data?.message : undefined;
      void dialog.alert({
        title: '초기화하지 못했어요',
        description: message ?? '잠시 후 다시 시도해 주세요.'
      });
    },
    onSettled: () => {
      setPendingKind(null);
    }
  });

  const exitDemo = useMutation({
    mutationFn: async (destination: '/' | '/auth' | '/settlement/monthly' = '/') => {
      setSessionTransition('ending');
      try {
        await apiClient.delete('/demo/session', { session: 'optional', errorNotice: 'handled' });
      } catch {
        // 이미 만료된 경우에도 로컬 체험 상태는 정리한다.
      }
      return destination;
    },
    onSettled: (destination) => {
      clearDemoSession();
      queryClient.clear();
      useLedgerSelection.getState().selectLedger(null);
      setSessionTransition('active');
      router.replace(destination ?? '/');
    }
  });

  return { startDemo, resetDemo, exitDemo };
};
