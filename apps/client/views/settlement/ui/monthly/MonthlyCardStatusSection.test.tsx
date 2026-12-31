import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, it, expect, vi } from 'vitest';

import { MonthlyCardStatusSection } from './MonthlyCardStatusSection';

vi.mock('@/entities/ledger', () => ({
  resolveInstitutionLogoCode: () => null,
  hasMultipleLedgerMembers: () => false,
  useLedgerMemberProfiles: () => ({}),
  ledgerSettingsQueryOptions: () => ({ queryKey: ['settings'], queryFn: vi.fn() })
}));
vi.mock('@/features/ledger-assets', () => ({ CardEditDialog: () => null }));
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
});
const tiers = [{ step: 1, threshold: 300000, benefits: [] }];
const card = {
  id: 'card',
  name: '생활카드',
  issuer: '테스트',
  lastFour: '1234',
  cardType: 'debit' as const,
  ownerMemberId: 'user',
  needsReview: false,
  currentPerformance: 270000,
  previousPerformance: 310000,
  bills: [],
  merchantBenefits: [],
  tiers,
  performanceItems: [
    { occurrenceId: '2', transactionDate: '2026-12-25', merchant: '통신비', planned: true, payableAmount: 55000, performanceAmount: 55000 },
    { occurrenceId: '1', transactionDate: '2026-12-01', merchant: '마트', planned: false, payableAmount: 220000, performanceAmount: 215000 }
  ],
  rules: [
    { id: 'month', title: '월간 실적', currentAmount: 270000, amountThroughToday: 215000, applied: { title: '12월 적용 혜택', basisLabel: '11월 인정 실적', amount: 310000 }, tiers },
    { id: 'quarter', title: '분기 실적', currentAmount: 470000, amountThroughToday: 415000, tiers }
  ]
};
const mount = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MonthlyCardStatusSection
        ledgerId="ledger"
        visibleCards={[card]}
        cardCompanyOptions={[]}
        cardCompanies={new Set()}
        onChangeCardCompanies={vi.fn()}
        periodMonth={{ year: 2026, month: 12 }}
        previousMonth={{ year: 2026, month: 11 }}
      />
    </QueryClientProvider>
  );
it('예정 지출 전환 시 월간 및 분기 실적만 변경하고 카드별 기준을 저장한다', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  mount();
  const toggle = screen.getAllByRole('switch', { name: '생활카드 예정 지출 포함' })[0]!;
  expect(toggle.getAttribute('aria-checked')).toBe('true');
  expect(screen.getAllByText('270,000원').length).toBeGreaterThan(0);
  expect(screen.getAllByText(/30,000원 남음/).length).toBeGreaterThan(0);
  fireEvent.click(toggle);
  expect(screen.getAllByText('215,000원').length).toBeGreaterThan(0);
  expect(screen.getAllByText('415,000원').length).toBeGreaterThan(0);
  expect(screen.getAllByText(/85,000원 남음/).length).toBeGreaterThan(0);
  expect(screen.getAllByText(/310,000원/).length).toBeGreaterThan(0);
  cleanup();
  mount();
  expect(screen.getAllByRole('switch', { name: '생활카드 예정 지출 포함' })[0]!.getAttribute('aria-checked')).toBe('false');
});

it.each([true, false])('같은 실적 목록에서 예정 거래를 표시하거나 제외한다 (%s)', async (include) => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  mount();
  if (!include) fireEvent.click(screen.getAllByRole('switch', { name: '생활카드 예정 지출 포함' })[0]!);
  fireEvent.click(screen.getAllByRole('button', { name: '생활카드 카드 혜택 보기' })[0]!);
  fireEvent.click(await screen.findByRole('button', { name: /합계/ }));
  expect(screen.getByText('마트')).toBeTruthy();
  expect(Boolean(screen.queryByText('통신비'))).toBe(include);
  expect(Boolean(screen.queryByText('예정'))).toBe(include);
});
