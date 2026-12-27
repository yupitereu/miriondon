import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

import { MonthlyCalendarModal } from './MonthlyCalendarModal';

const { get, push } = vi.hoisted(() => ({ get: vi.fn(), push: vi.fn() }));
vi.mock('@/shared/api', () => ({ apiClient: { get }, apiAssetUrl: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it.each([390, 1024])('%ipx에서 수입과 지출 수정을 닫아도 캘린더의 선택 날짜와 목록이 유지된다', async (width) => {
  vi.stubGlobal('innerWidth', width);
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  const date = '2026-11-04';
  const member = { id: 'm', taxProfile: null };
  get.mockImplementation(async (path: string) => {
    if (path.endsWith('/assets/state')) return { data: [] };
    return {
      data: {
        members: [member],
        profiles: [{ ...member, name: '가족' }],
        recurringRules: [],
        createdMonthKeys: ['2026-11'],
        myMemberId: 'm',
        accounts: [],
        cards: [],
        categories: [],
        depositAccounts: [],
        relatedAssets: [],
        incomes: [
          { id: 'later', title: '다른 날짜', paymentDate: '2026-11-20', payments: [], deductions: [] },
          {
            id: 'in',
            version: '1',
            title: '수당',
            ownerMemberId: 'm',
            incomeType: 'other_receipt',
            paymentDate: date,
            budgetMonth: '2026-11',
            attributionMonth: '2026-11',
            status: 'received',
            payments: [{ id: 'p', label: '수당', amount: '50000', itemType: 'payment' }],
            deductions: []
          }
        ],
        expenses: [
          {
            id: 'out',
            expenseId: 'e',
            version: '1',
            expenseVersion: '1',
            merchant: '점심',
            transactionDate: date,
            scheduledOn: date,
            budgetMonth: '2026-11',
            userMemberId: 'm',
            ownerMemberId: 'm',
            status: 'paid',
            approvedAmount: '8000',
            splits: [{ id: 's', grossAmount: '8000', discountAmount: '0', feeAmount: '0', receivableShare: '0' }],
            recoveries: []
          }
        ]
      }
    };
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MonthlyCalendarModal ledgerId="ledger" periodMonth={{ year: 2026, month: 11 }} selectedOwnerMemberIds={null} />
    </QueryClientProvider>
  );
  fireEvent.click(screen.getByRole('button', { name: /수입·지출 캘린더/ }));
  const day = await screen.findByRole('button', { name: /11월 4일,/ });
  fireEvent.click(day);
  const list = screen.getByRole('list');
  list.scrollTop = 48;
  for (const [name, title] of [
    ['수당', '수입 수정'],
    ['점심', '지출 수정']
  ] as const) {
    fireEvent.click(within(list).getByText(name));
    const editor = await screen.findByRole('dialog', { name: title });
    expect(list.isConnected).toBe(true);
    fireEvent.click(within(editor).getByRole('button', { name: '닫기' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: title })).toBeNull());
    expect(screen.getByRole('list')).toBe(list);
    expect(list.scrollTop).toBe(48);
    expect(day.getAttribute('aria-pressed')).toBe('true');
  }
  expect(push).not.toHaveBeenCalled();
});
