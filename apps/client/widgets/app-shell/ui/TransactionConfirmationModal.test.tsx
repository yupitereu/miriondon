import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { TransactionConfirmationModal } from './TransactionConfirmationModal';

import type { FundConfirmationsDto, LedgerMemberProfileDto } from '@/shared/types';

Object.defineProperty(window, 'matchMedia', {
  writable: true,
  configurable: true,
  value: () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })
});

afterEach(() => {
  cleanup();
});

describe('TransactionConfirmationModal', () => {
  it('카드 결제대금은 미리보기와 상세 내역(실사용자 프로필 포함)을 제공하고 상태 변경은 섹션 공통 안내로 표시한다', () => {
    const memberProfiles: LedgerMemberProfileDto[] = [
      { id: 'member-1', name: '아내', email: 'wife@example.com', avatarColor: 'rose', avatarSrc: null, isNonMember: false },
      { id: 'member-2', name: '남편', email: 'husband@example.com', avatarColor: 'sky', avatarSrc: null, isNonMember: false },
      { id: 'owner-1', name: '카드소유자', email: 'owner@example.com', avatarColor: 'mint', avatarSrc: null, isNonMember: false }
    ];
    const data: FundConfirmationsDto = {
      accounts: [{ id: 'acc-1', name: '생활비 통장', kind: 'bank_account', subtype: 'checking', isCash: false, balance: '1000000', version: '1' }],
      items: [
        {
          token: 'tok-card',
          kind: 'expense',
          date: '2026-12-15',
          title: '현대카드MM 결제대금',
          amount: '150000',
          accountId: 'acc-1',
          ownerMemberId: 'owner-1',
          preparationCount: 1,
          pendingCount: 1,
          details: [
            { id: 'occ-2', title: '쿠팡', date: '2026-11-25', amount: '100000', status: 'needs_preparation', installmentNo: 2, memo: '생활용품', userMemberId: 'member-1' },
            { id: 'occ-1', title: '스타벅스', date: '2026-11-20', amount: '50000', status: 'pending', installmentNo: null, memo: null, userMemberId: 'member-2' }
          ]
        },
        {
          token: 'tok-direct',
          kind: 'expense',
          date: '2026-12-10',
          title: '관리비',
          amount: '200000',
          accountId: 'acc-1',
          preparationCount: 0,
          pendingCount: 1,
          details: [{ id: 'occ-3', title: '관리비', date: '2026-12-05', amount: '200000', status: 'pending', installmentNo: null, memo: '12월 아파트', userMemberId: 'member-2' }]
        }
      ]
    };

    render(<TransactionConfirmationModal selectAll={false} data={data} memberProfiles={memberProfiles} pending={false} onClose={vi.fn()} onSave={vi.fn()} />);

    expect(screen.getByText('선택 출금 (0건)')).toBeTruthy();
    expect(screen.getByRole('checkbox', { name: '출금 전체 선택' })).toBeTruthy();
    expect(screen.getByRole('img', { name: '납부 준비 1건' })).toBeTruthy();
    expect(screen.getByText('카드소유자')).toBeTruthy();
    expect(screen.getAllByText('남편').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('사용 12.05 · 12월 아파트')).toBeTruthy();

    const toggleButton = screen.getByRole('button', { name: '쿠팡 외 1건 · 상세 보기' });
    expect(toggleButton.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('list', { name: '현대카드MM 결제대금 상세 내역' })).toBeNull();

    fireEvent.click(toggleButton);

    const detailsList = screen.getByRole('list', { name: '현대카드MM 결제대금 상세 내역' });
    expect(within(detailsList).getByText('쿠팡')).toBeTruthy();
    expect(within(detailsList).getByText('아내')).toBeTruthy();
    expect(within(detailsList).getByText('2회차')).toBeTruthy();
    expect(within(detailsList).getByRole('img', { name: '납부 준비' })).toBeTruthy();
    expect(within(detailsList).getByText('생활용품')).toBeTruthy();
    expect(within(detailsList).getByText('100,000원')).toBeTruthy();
    expect(within(detailsList).getByText('스타벅스')).toBeTruthy();
    expect(within(detailsList).getByText('50,000원')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '상세 내역 접기 (2건)' }));
    expect(screen.queryByRole('list', { name: '현대카드MM 결제대금 상세 내역' })).toBeNull();
  });
});
