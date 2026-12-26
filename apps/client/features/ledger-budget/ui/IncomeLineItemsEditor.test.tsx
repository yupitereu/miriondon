import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

import { createDefaultIncomeLines, restoreEmploymentPayments } from '../model/income-templates';

import { IncomeLineItemsEditor } from './IncomeLineItemsEditor';

afterEach(cleanup);

it('직접 입력 시 기본급은 비워 두고 나머지 기본 항목만 0으로 안내한다', () => {
  const lines = createDefaultIncomeLines('근로소득');
  const props = { ...lines, kind: '근로소득' as const, taxEnabled: false, onChange: vi.fn() };
  const { rerender } = render(<IncomeLineItemsEditor {...props} manualEntry />);
  for (const line of [...lines.payments, ...lines.deductions]) {
    const input = screen.getByLabelText(line.label + ' 금액') as HTMLInputElement;
    expect(input.value).toBe('');
    expect(input.placeholder).toBe(line.templateCode === 'base-pay' ? '' : '0');
    expect(line.amount).toBeNull();
  }
  rerender(<IncomeLineItemsEditor {...props} manualEntry={false} />);
  expect(screen.getByLabelText('식대 금액').getAttribute('placeholder')).toBe('금액 (원)');
});

it('기존 근로소득에서 같은 수당은 기본 칸에 모으고 비과세와 복합 수당은 보존한다', () => {
  const row = { itemType: 'payment' as const, templateCode: null, taxClass: 'taxable' as const, amount: 1000 };
  const payments = restoreEmploymentPayments([
    { ...row, id: 'a', label: '연장근로' },
    { ...row, id: 'b', label: '연장 근로 수당' },
    { ...row, id: 'c', label: '야간근무수당', taxClass: 'non_taxable' },
    { ...row, id: 'd', label: '휴일야간수당' }
  ]);
  expect(payments.slice(0, 4).map((line) => line.label)).toEqual(['기본급', '연장근로수당', '야간근로수당', '휴일근로수당']);
  expect(payments[1]?.amount).toBe(2000);
  expect(payments.filter((line) => !line.templateCode).map((line) => line.id)).toEqual(['c', 'd']);
});
