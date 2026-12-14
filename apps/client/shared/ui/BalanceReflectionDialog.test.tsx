import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { BalanceReflectionDialog, type BalanceReflectionItem } from './BalanceReflectionDialog';

const mockConfirm = vi.fn();

vi.mock('@repo/ui-composition', () => ({
  dialog: {
    confirm: (...args: unknown[]) => mockConfirm(...args)
  }
}));

afterEach(() => {
  cleanup();
  mockConfirm.mockReset();
});

describe('BalanceReflectionDialog', () => {
  it('supports switching between balance, adjustment, and none modes', () => {
    const onConfirm = vi.fn();
    const items: BalanceReflectionItem[] = [
      {
        id: 'expense-body',
        title: '노트북 할부',
        defaultChecked: true,
        amount: 20000,
        previews: [
          { accountId: 'asset-fund', accountName: '생활비 통장', before: 500000, delta: -20000 },
          { accountId: 'asset-pay', accountName: '카드 결제 계좌', before: 100000, delta: 20000 }
        ],
        adjustmentOption: {
          previews: [{ assetId: 'asset-pay', accountName: '카드 결제 계좌', sourceAccountName: '생활비 통장', adjustmentsBySourceId: { 'asset-fund': 0 }, delta: 20000 }]
        }
      }
    ];

    render(<BalanceReflectionDialog items={items} onClose={vi.fn()} onConfirm={onConfirm} />);

    expect(screen.getByText('자산 현황에 어떻게 반영할까요?')).toBeTruthy();

    fireEvent.click(screen.getByText('추후 옮길 준비 금액만 조정'));
    fireEvent.click(screen.getByRole('button', { name: '저장' }));

    expect(onConfirm).toHaveBeenCalledWith([], ['expense-body'], {});
  });

  it('asks confirmation before saving when a balance goes negative and cancels when declined', async () => {
    const onConfirm = vi.fn();
    mockConfirm.mockResolvedValueOnce(false).mockResolvedValueOnce(true);

    const items: BalanceReflectionItem[] = [
      {
        id: 'item-1',
        title: '대형 가전',
        defaultChecked: true,
        amount: 120000,
        previews: [{ accountId: 'asset-fund', accountName: '생활비 통장', before: 50000, delta: -120000 }]
      }
    ];

    render(<BalanceReflectionDialog items={items} onClose={vi.fn()} onConfirm={onConfirm} />);

    expect(screen.getByText('차감 후 잔액이 마이너스가 되는 계좌가 있어요. 반드시 확인 후 반영해 주세요.')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() => expect(mockConfirm).toHaveBeenCalledTimes(1));
    expect(onConfirm).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() => expect(onConfirm).toHaveBeenCalledWith(['item-1'], [], {}));
  });

  it('renders combined account balance summary when showCombinedSummary is enabled for multiple items', () => {
    const items: BalanceReflectionItem[] = [
      {
        id: 'item-1',
        title: '지출 1',
        defaultChecked: true,
        amount: 30000,
        previews: [{ accountId: 'asset-fund', accountName: '생활비 통장', before: 200000, delta: -30000 }]
      },
      {
        id: 'item-2',
        title: '지출 2',
        defaultChecked: true,
        amount: 20000,
        previews: [{ accountId: 'asset-fund', accountName: '생활비 통장', before: 200000, delta: -20000 }]
      }
    ];

    render(<BalanceReflectionDialog items={items} showCombinedSummary onClose={vi.fn()} onConfirm={vi.fn()} />);

    expect(screen.getByText('동일 계좌 합산 예상 잔액')).toBeTruthy();
    expect(screen.getByText('200,000원 → 150,000원')).toBeTruthy();
  });
});
