import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';

import { LandingFeatures } from './LandingFeatures';

it('연간 실적과 목표를 각각 선택하고 축약 금액을 원 단위로 합산한다', () => {
  render(<LandingFeatures />);
  const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
  click('계산기 열기');
  click('화면에서 금액 선택');
  fireEvent.click(screen.getByText('4,250,000'));
  fireEvent.click(screen.getByText('6,000,000원'));
  expect(screen.getByText('2건 · 합계 10,250,000')).toBeTruthy();

  fireEvent.click(screen.getByText('6,000,000원'));
  fireEvent.click(screen.getAllByText('50만')[0]!);
  fireEvent.click(screen.getAllByText('4', { selector: '[data-calculator-value]' })[0]!);
  expect(screen.getByText('3건 · 합계 4,750,004')).toBeTruthy();
  click('선택한 금액 적용');
  expect(screen.getByRole('status').textContent).toBe('4,750,004');
  click('계산기 닫기');
});
