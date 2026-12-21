import { cleanup, render } from '@testing-library/react';
import { AxiosError } from 'axios';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { Providers } from './providers';

import { apiClient } from '@/shared/api';
import { useOnboardingDraftStore } from '@/views/onboarding';

vi.mock('@/features/ledger-invitation', () => ({ InvitationDialog: () => null }));

const originalAdapter = apiClient.defaults.adapter;
const storageKey = 'miriondon-onboarding-draft';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/' }));

describe('logout draft cleanup', () => {
  afterEach(() => {
    cleanup();
    apiClient.defaults.adapter = originalAdapter;
    useOnboardingDraftStore.getState().resetDraft();
  });

  it('clears the in-memory and stored draft after a successful logout', async () => {
    render(
      <Providers>
        <span>content</span>
      </Providers>
    );
    useOnboardingDraftStore.getState().setLedgerName('임시 가계부');
    expect(sessionStorage.getItem(storageKey)).toContain('임시 가계부');
    apiClient.defaults.adapter = async (config) => ({ data: null, status: 204, statusText: 'No Content', headers: {}, config });

    await apiClient.post('/auth/logout');

    expect(sessionStorage.getItem(storageKey)).toBeNull();
    expect(useOnboardingDraftStore.getState().ledgerName).toBe('');
  });

  it('keeps the draft if logout fails', async () => {
    render(
      <Providers>
        <span>content</span>
      </Providers>
    );
    useOnboardingDraftStore.getState().setLedgerName('보관할 초안');
    apiClient.defaults.adapter = async (config) => {
      throw new AxiosError('forbidden', 'ERR_BAD_REQUEST', config, undefined, { data: {}, status: 403, statusText: 'Forbidden', headers: {}, config });
    };

    await expect(apiClient.post('/auth/logout')).rejects.toThrow();

    expect(sessionStorage.getItem(storageKey)).toContain('보관할 초안');
    expect(useOnboardingDraftStore.getState().ledgerName).toBe('보관할 초안');
  });
});
