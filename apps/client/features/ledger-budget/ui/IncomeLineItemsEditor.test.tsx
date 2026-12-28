import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

import { createDefaultIncomeLines, restoreEmploymentPayments } from '../model/income-templates';
import { buildRecurringPayload, createInitialRecurringRuleForm, type RecurringRule } from '../model/recurring-rule';

import { IncomeLineItemsEditor } from './IncomeLineItemsEditor';

import type { LedgerSettingsResponseDto } from '@/shared/types';

afterEach(cleanup);

it('수입 금액 한 칸에서 입력하고 세부 항목을 열면 기본급에 그대로 표시한다', () => {
  const lines = createDefaultIncomeLines('근로소득');
  const onChange = vi.fn();
  const props = { ...lines, kind: '근로소득' as const, taxEnabled: false, manualEntry: true, onChange };
  const { rerender } = render(<IncomeLineItemsEditor {...props} />);
  const amount = screen.getByRole('textbox', { name: '수입 금액' });
  expect(amount).toHaveProperty('value', '');
  expect(screen.queryByLabelText('기본급 금액')).toBeNull();

  fireEvent.change(amount, { target: { value: '1500000' } });
  expect(onChange).toHaveBeenCalledWith('payments', [{ ...lines.payments[0], amount: 1500000 }, ...lines.payments.slice(1)]);
  rerender(<IncomeLineItemsEditor {...props} payments={onChange.mock.lastCall?.[1]} />);
  fireEvent.click(screen.getByRole('button', { name: '세부 항목' }));
  expect(screen.getByLabelText('기본급 금액')).toHaveProperty('value', '1,500,000');
  expect(screen.getByLabelText('식대 금액')).toHaveProperty('value', '');
  expect(screen.queryByLabelText('소득세 금액')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '공제 항목 펼치기' }));
  expect(screen.getByLabelText('소득세 금액')).toHaveProperty('value', '');
});

it('상여금만 기록된 기존 수입에는 상여금과 기본급을 구분해 표시한다', () => {
  const lines = createDefaultIncomeLines('근로소득');
  const payments = lines.payments.map((row) => (row.templateCode === 'bonus' ? { ...row, amount: 500000 } : row));
  render(<IncomeLineItemsEditor {...lines} payments={payments} kind="근로소득" taxEnabled={false} manualEntry={false} onChange={vi.fn()} />);
  expect(screen.queryByRole('textbox', { name: '수입 금액' })).toBeNull();
  expect(screen.getByLabelText('상여금 금액')).toHaveProperty('value', '500,000');
  expect(screen.getByLabelText('기본급 금액')).toHaveProperty('value', '');
});

it('기존 근로소득에서 같은 수당은 기본 칸에 모으고 비과세와 복합 수당은 보존한다', () => {
  const row = { itemType: 'payment' as const, templateCode: null, taxClass: 'taxable' as const, amount: 1000 };
  const payments = restoreEmploymentPayments([
    { ...row, id: 'a', label: '연장근로' },
    { ...row, id: 'b', label: '연장 근로 수당' },
    { ...row, id: 'c', label: '야간근무수당', taxClass: 'non_taxable' },
    { ...row, id: 'd', label: '휴일야간수당' }
  ]);
  expect(payments.slice(0, 3).map((line) => line.label)).toEqual(['기본급', '추가근로수당', '상여금']);
  expect(payments[1]?.amount).toBe(3000);
  expect(payments.filter((line) => !line.templateCode).map((line) => line.id)).toEqual(['c']);
});

it('기존 수당과 성과급의 템플릿을 통합해도 서로 다른 과세 구분의 금액은 그대로 보존한다', () => {
  const row = { itemType: 'payment' as const, taxClass: 'taxable' as const };
  const rule: RecurringRule = {
    id: 'rule-1',
    kind: 'income',
    title: '급여',
    payer: null,
    amount: null,
    ownerMemberId: 'member-1',
    personId: null,
    cardId: null,
    assetId: null,
    categoryId: null,
    day: 25,
    monthOffset: 0,
    incomeType: '근로소득',
    status: 'active',
    sortOrder: 0,
    version: '1',
    items: [
      { ...row, id: 'a', label: '야간근로수당', templateCode: 'night-work-pay', amount: '10000', sortOrder: 0 },
      { ...row, id: 'b', label: '휴일근로수당', templateCode: 'holiday-work-pay', taxClass: 'non_taxable', amount: '20000', sortOrder: 1 },
      { ...row, id: 'c', label: '상여금', templateCode: 'bonus', amount: '30000', sortOrder: 2 },
      { ...row, id: 'd', label: '성과급', templateCode: 'performance-pay', taxClass: 'non_taxable', amount: '40000', sortOrder: 3 }
    ]
  };
  const settings: LedgerSettingsResponseDto = {
    ledger: { id: 'ledger-1', memberId: 'member-1', name: '테스트 가계부', icon: 'home', taxEnabled: false, role: 'owner', version: '1', createdAt: '', firstMonth: null },
    members: [],
    outsiders: [],
    assets: [],
    cards: [],
    categories: [],
    recurringRules: [rule]
  };
  const form = createInitialRecurringRuleForm({ kind: 'income', memberId: 'member-1', rule });
  const payload = buildRecurringPayload(settings, 'income', { ...form, title: '수정한 급여' }, false);

  expect(payload.title).toBe('수정한 급여');
  expect(payload.items?.filter((item) => item.amount !== null)).toEqual([
    { ...row, label: '추가근로수당', amount: '10000', templateCode: 'overtime-pay' },
    { ...row, label: '상여금', amount: '30000', templateCode: 'bonus' },
    { ...row, label: '휴일근로수당', amount: '20000', templateCode: 'holiday-work-pay', taxClass: 'non_taxable' },
    { ...row, label: '성과급', amount: '40000', templateCode: 'performance-pay', taxClass: 'non_taxable' }
  ]);
  expect(restoreEmploymentPayments(form.payments)).toEqual(form.payments);
});
