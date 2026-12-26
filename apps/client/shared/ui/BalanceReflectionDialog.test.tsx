import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BalanceReflectionDialog, type BalanceReflectionItem } from './BalanceReflectionDialog';

const mockConfirm = vi.fn();

vi.mock('@repo/ui-composition', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@repo/ui-composition')>()),
  dialog: {
    confirm: (...args: unknown[]) => mockConfirm(...args)
  }
}));

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
});

afterEach(() => {
  vi.unstubAllGlobals();
  cleanup();
  mockConfirm.mockReset();
});

describe('BalanceReflectionDialog', () => {
  it.each([375, 767, 768, 1280])('%i px 화면에서 모바일만 바텀시트로 열고 취소한다', (width) => {
    vi.stubGlobal('innerWidth', width);
    const onClose = vi.fn();
    render(<BalanceReflectionDialog items={[]} onConfirm={vi.fn()} onClose={onClose} />);
    expect(screen.getByRole('dialog').classList.contains('bottom-0')).toBe(width < 768);
    fireEvent.click(screen.getByRole('button', { name: '취소' }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('계좌 전체 선택 해제 후 개별 선택한 계좌만 반영한다', () => {
    const onConfirm = vi.fn();
    const items = ['a', 'b'].map((id) => ({ id, title: id, amount: 1000, defaultChecked: true, preview: { accountId: id, accountName: id, before: 0, delta: 1000 } }));
    render(<BalanceReflectionDialog items={items} selectAllLabel="계좌 전체 선택" onClose={vi.fn()} onConfirm={onConfirm} />);
    fireEvent.click(screen.getByRole('checkbox', { name: '계좌 전체 선택' }));
    fireEvent.click(screen.getAllByRole('checkbox', { name: '계좌 잔액에 바로 반영' })[1]!);
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    expect(onConfirm).toHaveBeenCalledWith(['b'], [], {});
  });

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
