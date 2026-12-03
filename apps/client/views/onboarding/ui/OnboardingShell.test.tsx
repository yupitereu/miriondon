import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useOnboardingDraftStore } from '../model/useOnboardingDraftStore';

import { OnboardingShell } from './OnboardingShell';

const { push, alert } = vi.hoisted(() => ({ push: vi.fn(), alert: vi.fn().mockResolvedValue(undefined) }));
vi.mock('next/navigation', () => ({ usePathname: () => '/onboarding/assets', useRouter: () => ({ push }), useSearchParams: () => new URLSearchParams() }));
vi.mock('@repo/ui-composition', () => ({ dialog: { alert } }));
vi.mock('@/shared/ui', () => ({ BrandSymbol: () => null, BrandWordmark: () => null }));

describe('onboarding draft cleanup', () => {
  afterEach(() => {
    cleanup();
    useOnboardingDraftStore.getState().resetDraft();
    vi.clearAllMocks();
  });

  it('clears the draft after the completion confirmation', async () => {
    useOnboardingDraftStore.getState().setLedgerName('임시 가계부');
    useOnboardingDraftStore.getState().setLivingAssets([{ id: 'asset', kind: '현금', name: '현금', owner: '나', balance: 1000 }]);
    render(
      <OnboardingShell>
        <span>content</span>
      </OnboardingShell>
    );

    fireEvent.click(screen.getByRole('button', { name: '가계부 시작하기' }));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/'));

    expect(sessionStorage.getItem('miriondon-onboarding-draft')).toBeNull();
    expect(useOnboardingDraftStore.getState().ledgerName).toBe('우리집 가계부');
    expect(useOnboardingDraftStore.getState().livingAssets).toEqual([]);
  });
});
