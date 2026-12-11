'use client';

import { QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useState, type ReactNode } from 'react';

import { InvitationDialog } from '@/features/ledger-invitation';
import { apiClient, createQueryClient } from '@/shared/api';
import { UnsavedChangesProvider } from '@/shared/ui';
import { useOnboardingDraftStore } from '@/views/onboarding';

export const Providers = ({ children }: { children: ReactNode }) => {
  const [queryClient] = useState(createQueryClient);

  useEffect(() => {
    const interceptor = apiClient.interceptors.response.use((response) => {
      const url = new URL(response.config.url ?? '', response.config.baseURL ?? window.location.origin);
      if (response.config.method?.toLowerCase() === 'post' && url.origin === new URL(response.config.baseURL ?? window.location.origin).origin && url.pathname === '/auth/logout') {
        useOnboardingDraftStore.getState().resetDraft();
      }
      return response;
    });
    return () => apiClient.interceptors.response.eject(interceptor);
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <UnsavedChangesProvider>
        {children}
        <InvitationDialog />
      </UnsavedChangesProvider>
    </QueryClientProvider>
  );
};
