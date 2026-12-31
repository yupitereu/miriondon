import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { LandingFamilySection } from './LandingFamilySection';
import { LandingFeatures, LandingFunds } from './LandingFeatures';
import { LandingSplitBillSimulator } from './LandingSplitBillSimulator';

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('여행 경비에서 휴대폰을 제외하고 선택한 금액을 실제 계산기에 적용한다', () => {
  render(<LandingFeatures />);
  const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
  expect(screen.queryByRole('button', { name: '계산기 열기' })).toBeNull();
  click('화면에서 금액 선택');
  fireEvent.click(screen.getByText('128,000원'));
  fireEvent.click(screen.getByText('55,000원'));
  expect(screen.getByText('2건 · 합계 183,000')).toBeTruthy();

  fireEvent.click(screen.getByText('55,000원'));
  fireEvent.click(screen.getByText('46,500원'));
  fireEvent.click(screen.getByText('32,000원'));
  expect(screen.getByText('3건 · 합계 206,500')).toBeTruthy();
  click('선택한 금액 적용');
  expect(screen.getByRole('status').textContent).toBe('206,500');
  click('계산 결과');
  click('÷');
  click('2');
  click('계산 결과');
  expect(screen.getByRole('status').textContent).toBe('103,250');
  click('AC');
  expect(screen.getByRole('status').textContent).toBe('0');
});

it('이체하면 생활비 통장의 이체 예정액만 빠지고 남을 돈과 카드 청구액은 유지된다', () => {
  render(<LandingFunds />);
  expect(screen.getByText('460,000원')).toBeTruthy();
  expect(screen.getByText('결제 통장으로 옮길 마트값')).toBeTruthy();
  expect(screen.getByText('340,000원')).toBeTruthy();
  const living = screen.getByRole('button', { name: /생활비 통장.*출금 후 남을 돈.*340,000원/ });
  fireEvent.click(living);
  expect(living.getAttribute('aria-expanded')).toBe('false');
  expect(screen.getByText('340,000원')).toBeTruthy();
  fireEvent.click(living);
  expect(screen.getByText('60,000원 부족')).toBeTruthy();
  const payment = screen.getByRole('button', { name: /결제 통장.*출금 후 남을 돈.*−60,000원/ });
  fireEvent.click(payment);
  expect(payment.getAttribute('aria-expanded')).toBe('false');
  fireEvent.click(screen.getByRole('button', { name: '결제 통장에 6만 원 옮겨 보기' }));
  expect(screen.getAllByText('260,000원', { selector: 'strong' })).toHaveLength(2);
  expect(screen.getByRole('button', { name: /결제 통장.*출금 후 남을 돈 *0원/ })).toBe(payment);
  expect(screen.getAllByText('충분')).toHaveLength(2);
  expect(screen.getByText('740,000원')).toBeTruthy();
  expect(screen.getByRole('button', { name: /생활비 통장.*400,000원/ })).toBeTruthy();
  expect(screen.queryByText('결제 통장으로 옮길 마트값')).toBeNull();
  expect(screen.getByText('340,000원')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '이체 예시 되돌리기' }));
  expect(screen.getByText('800,000원')).toBeTruthy();
  expect(screen.getByText('460,000원')).toBeTruthy();
  expect(screen.getByText('340,000원')).toBeTruthy();
});

it('통신비 결제 전후를 비교하면 결제 금액·인정 실적·목표까지 남은 금액이 함께 바뀐다', () => {
  render(<LandingFeatures />);
  const forecast = screen.getByRole('button', { name: /통신비 결제 후 예상 실적.*270,000원/ });
  expect(forecast.getAttribute('aria-pressed')).toBe('true');
  expect(screen.getByText('370,000원')).toBeTruthy();
  expect(screen.getByText('실적 제외')).toBeTruthy();
  expect(screen.getByText('상품권 100,000원')).toBeTruthy();
  expect(screen.getByText('1단계까지 30,000원 남음')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: /현재 실적.*215,000원/ }));
  expect(screen.getByText('315,000원')).toBeTruthy();
  expect(screen.getByText('1단계까지 85,000원 남음')).toBeTruthy();
  expect(forecast.getAttribute('aria-pressed')).toBe('false');
  fireEvent.click(forecast);
  expect(screen.getByText('1단계까지 30,000원 남음')).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: '미리 생활카드 카드 혜택 보기' }));
  expect(screen.getByText('1월 실적 반영 지출')).toBeTruthy();
  expect(screen.getByText('인정 실적 합계')).toBeTruthy();
});

it('친구별로 회수를 완료하고 되돌려도 내 식비와 카드 결제액은 유지된다', () => {
  render(<LandingSplitBillSimulator />);
  const toggle = (name: string) => fireEvent.click(screen.getByRole('button', { name: new RegExp(name) }));
  expect(screen.getByText('59,000원')).toBeTruthy();
  expect(screen.getByText('41,000원')).toBeTruthy();
  toggle('수진');
  expect(screen.getByText('43,000원')).toBeTruthy();
  expect(screen.getByText('57,000원')).toBeTruthy();
  expect(screen.getByText('5명 중 3명 회수 완료')).toBeTruthy();
  expect(screen.getByRole('button', { name: /민준.*미회수/ })).toBeTruthy();
  toggle('민준');
  toggle('유나');
  expect(screen.getByText('0원')).toBeTruthy();
  expect(screen.getByText('100,000원')).toBeTruthy();
  toggle('수진');
  expect(screen.getByText('84,000원')).toBeTruthy();
  expect(screen.getByText('내 식비').parentElement?.textContent).toContain('20,000원');
  expect(screen.getByText('카드 결제액 120,000원')).toBeTruthy();
});

it('가족 화면을 바꿔도 식비는 공유하고 비공개 통장은 지우에게만 표시한다', () => {
  render(<LandingFamilySection />);
  expect(screen.getByText('내 비상금 통장')).toBeTruthy();
  expect(screen.getByText('500,000원')).toBeTruthy();
  fireEvent.click(screen.getByText('과일값 15,000원 기록하기'));
  fireEvent.click(screen.getByRole('button', { name: /민준 화면/ }));
  expect(screen.getByText('165,000원')).toBeTruthy();
  expect(screen.queryByText('내 비상금 통장')).toBeNull();
  expect(screen.queryByText('500,000원')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /지우 화면/ }));
  expect(screen.getByText('내 비상금 통장')).toBeTruthy();
  expect(screen.getByText('165,000원')).toBeTruthy();
});
