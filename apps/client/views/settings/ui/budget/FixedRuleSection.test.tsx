import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { FixedRuleSection } from './FixedRuleSection';

import type { LedgerSettingsResponseDto } from '@/shared/types';

vi.mock('@/entities/ledger', () => ({
  MemberAvatar: ({ memberId }: { memberId: string }) => <span>{memberId === 'm1' ? '영희' : '철수'}</span>
}));

type Rule = LedgerSettingsResponseDto['recurringRules'][number];

const makeRule = (overrides: Partial<Rule>): Rule => ({
  id: 'r1',
  kind: 'expense',
  title: '넷플릭스',
  payer: '넷플릭스 코리아',
  amount: '17000',
  ownerMemberId: 'm1',
  personId: null,
  cardId: 'c1',
  assetId: null,
  categoryId: 'cat1',
  day: 10,
  monthOffset: 0,
  incomeType: null,
  status: 'active',
  sortOrder: 0,
  version: '1',
  items: [],
  ...overrides
});

const rules: Rule[] = [
  makeRule({ id: 'r1', title: '넷플릭스', payer: '넷플릭스', categoryId: 'cat1', ownerMemberId: 'm1', cardId: 'c1', assetId: null }),
  makeRule({ id: 'r2', title: '관리비', payer: '아파트관리사무소', categoryId: 'cat2', ownerMemberId: 'm2', cardId: null, assetId: 'a1' })
];

describe('FixedRuleSection filters', () => {
  afterEach(() => cleanup());

  it('filters rules by text query and resets filters when empty', () => {
    render(
      <FixedRuleSection
        ledgerId="l1"
        kind="expense"
        rules={rules}
        resolveMember={(id) => ({ id, name: id === 'm1' ? '영희' : '철수' })}
        resolveBadgeLabel={(rule) => (rule.categoryId === 'cat1' ? '구독' : '주거')}
        resolveMethodLabel={(rule) => (rule.cardId === 'c1' ? '현대카드' : '국민통장')}
        onAdd={vi.fn()}
        onEdit={vi.fn()}
      />
    );

    const searchInput = screen.getByLabelText('고정 지출 검색');
    fireEvent.change(searchInput, { target: { value: '관리비' } });

    expect(screen.getAllByText('관리비').length).toBeGreaterThan(0);
    expect(screen.queryByText('넷플릭스')).toBeNull();

    fireEvent.change(searchInput, { target: { value: '없는항목' } });
    expect(screen.getByText('조건에 맞는 고정 지출이 없어요')).toBeTruthy();

    fireEvent.click(screen.getAllByRole('button', { name: '필터 초기화' })[0]!);
    expect(screen.getAllByText('넷플릭스').length).toBeGreaterThan(0);
    expect(screen.getAllByText('관리비').length).toBeGreaterThan(0);
  });

  it('filters rules by category, member, and payment method in detail sheet', () => {
    render(
      <FixedRuleSection
        ledgerId="l1"
        kind="expense"
        rules={rules}
        resolveMember={(id) => ({ id, name: id === 'm1' ? '영희' : '철수' })}
        resolveBadgeLabel={(rule) => (rule.categoryId === 'cat1' ? '구독' : '주거')}
        resolveMethodLabel={(rule) => (rule.cardId === 'c1' ? '현대카드' : '국민통장')}
        onAdd={vi.fn()}
        onEdit={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: '고정 지출 상세 검색' }));
    fireEvent.click(screen.getByRole('button', { name: '구독' }));
    fireEvent.click(screen.getByRole('button', { name: '1건 보기' }));

    expect(screen.getAllByText('넷플릭스').length).toBeGreaterThan(0);
    expect(screen.queryByText('관리비')).toBeNull();
  });

  it('displays net amount after discount for fixed expenses', () => {
    render(
      <FixedRuleSection
        ledgerId="l1"
        kind="expense"
        rules={[makeRule({ id: 'r-disc', title: '통신비', amount: '50000', discountAmount: '12000' })]}
        resolveMember={(id) => ({ id, name: '영희' })}
        resolveBadgeLabel={() => '통신'}
        resolveMethodLabel={() => '현대카드'}
        onAdd={vi.fn()}
        onEdit={vi.fn()}
      />
    );

    expect(screen.getAllByText('38,000원').length).toBeGreaterThan(0);
    expect(screen.getAllByText('할인 -12,000원').length).toBeGreaterThan(0);
  });

  it('orders payment method filter options by methodOrder instead of alphabetical order', () => {
    const orderedRules: Rule[] = [
      makeRule({ id: 'r1', title: '관리비', cardId: null, assetId: 'a1' }),
      makeRule({ id: 'r2', title: '넷플릭스', cardId: 'c1', assetId: null }),
      makeRule({ id: 'r3', title: '통신비', cardId: 'c2', assetId: null }),
      makeRule({ id: 'r4', title: '미지정', cardId: null, assetId: null })
    ];

    render(
      <FixedRuleSection
        ledgerId="l1"
        kind="expense"
        rules={orderedRules}
        resolveMember={(id) => ({ id, name: '영희' })}
        resolveBadgeLabel={() => '고정'}
        resolveMethodLabel={(rule) => {
          if (rule.cardId === 'c1') return '현대카드';
          if (rule.cardId === 'c2') return '국민카드';
          if (rule.assetId === 'a1') return '가나다통장';
          return '지출 수단 미지정';
        }}
        methodOrder={['card:c1', 'card:c2', 'asset:a1']}
        onAdd={vi.fn()}
        onEdit={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: '고정 지출 상세 검색' }));
    const labels = ['현대카드', '국민카드', '가나다통장', '지출 수단 미지정'];
    const positions = labels.map((label) => screen.getByRole('button', { name: label }));
    for (let i = 0; i < positions.length - 1; i += 1) {
      expect(positions[i]!.compareDocumentPosition(positions[i + 1]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
  });

  it('hides member filter, column, and avatars when showMember is false', () => {
    render(
      <FixedRuleSection
        ledgerId="l1"
        kind="expense"
        rules={[rules[0]!]}
        resolveMember={(id) => ({ id, name: '영희' })}
        resolveBadgeLabel={() => '구독'}
        resolveMethodLabel={() => '현대카드'}
        onAdd={vi.fn()}
        onEdit={vi.fn()}
        showMember={false}
      />
    );

    expect(screen.queryByRole('columnheader', { name: '실사용자' })).toBeNull();
    expect(screen.queryByText('영희')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '고정 지출 상세 검색' }));
    expect(screen.queryByText('실사용자')).toBeNull();
  });
});
