import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useOnboardingDraftStore } from '../model/useOnboardingDraftStore';

import { OnboardingAssetsView } from './OnboardingAssetsView';

const { alert } = vi.hoisted(() => ({ alert: vi.fn().mockResolvedValue(undefined) }));
vi.mock('@/shared/lib', async (importOriginal) => ({ ...(await importOriginal()), showValidationAlert: alert }));

Object.defineProperty(window, 'matchMedia', { writable: true, value: () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }) });

describe('onboarding asset balance', () => {
  afterEach(() => {
    cleanup();
    useOnboardingDraftStore.getState().resetDraft();
    vi.clearAllMocks();
  });

  it('starts with zero and resets to zero after an asset is added', () => {
    render(<OnboardingAssetsView />);
    const balance = screen.getByLabelText('현재 잔액') as HTMLInputElement;
    expect(balance.value).toBe('0');
    fireEvent.change(screen.getByLabelText('계좌명'), { target: { value: '생활비 계좌' } });
    fireEvent.click(screen.getByRole('button', { name: '추가' }));
    expect(useOnboardingDraftStore.getState().livingAssets[0]?.balance).toBe(0);
    expect(balance.value).toBe('0');
  });

  it('does not silently turn an explicitly cleared balance into zero', () => {
    render(<OnboardingAssetsView />);
    fireEvent.change(screen.getByLabelText('계좌명'), { target: { value: '생활비 계좌' } });
    fireEvent.change(screen.getByLabelText('현재 잔액'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: '추가' }));
    expect(alert).toHaveBeenCalledWith(['현재 잔액을 입력해 주세요.']);
    expect(useOnboardingDraftStore.getState().livingAssets).toHaveLength(0);
  });
});
