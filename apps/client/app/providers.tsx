'use client';

import { QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useState, type ReactNode } from 'react';

import { AnalyticsTracker } from './AnalyticsTracker';

import { TermsConsentDialog } from '@/features/auth-session';
import { DemoModeBanner } from '@/features/demo-session';
import { InvitationDialog } from '@/features/ledger-invitation';
import { initPwaInstall } from '@/features/pwa-install';
import { apiClient, createQueryClient, extractMutatedLedgerId, setupLedgerTabSync } from '@/shared/api';
import { readThemeMode, syncDocumentTheme } from '@/shared/lib';
import { UnsavedChangesProvider } from '@/shared/ui';
import { useOnboardingDraftStore } from '@/views/onboarding';

export const Providers = ({ children }: { children: ReactNode }) => {
  const [queryClient] = useState(createQueryClient);

  useEffect(() => {
    initPwaInstall();
  }, []);

  useEffect(() => {
    syncDocumentTheme(readThemeMode());
    if (typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = () => {
      if (readThemeMode() === 'system') syncDocumentTheme('system');
    };
    media.addEventListener('change', handleChange);
    return () => media.removeEventListener('change', handleChange);
  }, []);

  useEffect(() => {
    const tabSync = setupLedgerTabSync(queryClient);
    const interceptor = apiClient.interceptors.response.use((response) => {
      const url = new URL(response.config.url ?? '', response.config.baseURL ?? window.location.origin);
      if (response.config.method?.toLowerCase() === 'post' && url.origin === new URL(response.config.baseURL ?? window.location.origin).origin && url.pathname === '/auth/logout') {
        useOnboardingDraftStore.getState().resetDraft();
      }
      const mutatedLedgerId = extractMutatedLedgerId(response.config.method, response.config.url, response.config.baseURL);
      if (mutatedLedgerId) {
        tabSync.notifyLedgerChanged(mutatedLedgerId);
      }
      return response;
    });
    return () => {
      apiClient.interceptors.response.eject(interceptor);
      tabSync.cleanup();
    };
  }, [queryClient]);

  return (
    <QueryClientProvider client={queryClient}>
      <AnalyticsTracker />
      <UnsavedChangesProvider>
        <DemoModeBanner />
        {children}
        <InvitationDialog />
        <TermsConsentDialog />
      </UnsavedChangesProvider>
    </QueryClientProvider>
  );
};
