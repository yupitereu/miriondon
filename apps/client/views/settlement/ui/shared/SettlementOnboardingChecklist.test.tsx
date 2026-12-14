import { dialog } from '@repo/ui-composition';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { SettlementOnboardingChecklist } from './SettlementOnboardingChecklist';

import { apiClient } from '@/shared/api';

describe('SettlementOnboardingChecklist', () => {
  it('shows completion alert when checking the 4th step even if legacy extra step ids exist, then hides after alert closes', async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const patchSpy = vi.spyOn(apiClient, 'patch').mockResolvedValue({ data: { ok: true } });

    let resolveAlert!: () => void;
    const alertSpy = vi.spyOn(dialog, 'alert').mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          resolveAlert = resolve;
        })
    );

    render(
      <QueryClientProvider client={queryClient}>
        <SettlementOnboardingChecklist
          ledgerId="ledger-1"
          hasCards
          onboarding={{ checkedSteps: ['members', 'fixed', 'legacy_step'], dismissedAt: null }}
        />
      </QueryClientProvider>
    );

    const budgetCheckbox = screen.getByRole('checkbox', { name: '분류 · 기본 예산 맞추기 완료 여부' });
    fireEvent.click(budgetCheckbox);

    await waitFor(() => {
      expect(alertSpy).toHaveBeenCalledWith({
        title: '가계부 설정이 끝났어요',
        description: '이제 본격적으로 가계부를 활용해 보세요.\n필요한 항목은 언제든 가계부 설정에서 바꿀 수 있어요.'
      });
    });

    expect(patchSpy).toHaveBeenCalledWith('/ledgers/ledger-1/settlement/onboarding', {
      checkedSteps: ['members', 'cards', 'fixed', 'budget'],
      dismissed: true
    });

    // Keeps guide visible until user confirms the alert
    expect(screen.getByRole('region', { name: '가계부 시작 가이드' })).toBeTruthy();

    resolveAlert();
    await waitFor(() => {
      expect(screen.queryByRole('region', { name: '가계부 시작 가이드' })).toBeNull();
    });

    patchSpy.mockRestore();
    alertSpy.mockRestore();
    queryClient.clear();
  });
});
