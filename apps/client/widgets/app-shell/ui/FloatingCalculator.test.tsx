import { fireEvent, render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { expect, it, vi } from 'vitest';

import { CalculatorButton, FloatingCalculator } from './FloatingCalculator';

it('화면의 적립액만 선택하고 원래 거래 버튼을 실행하지 않으며 메뉴 이동 후에도 결과를 유지한다', () => {
  const trigger = createRef<() => void>();
  const open = vi.fn();
  const view = (
    <>
      <CalculatorButton onClick={() => trigger.current?.()} />
      <FloatingCalculator scope="benefits" trigger={trigger} />
      {['1,300P', '예상 적립 3,286P', '4,050P', '6,000P'].map((label) => (
        <button type="button" key={label} onClick={open}>
          <span>{label}</span>
        </button>
      ))}
    </>
  );
  const first = render(view);
  const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
  click('계산기 열기');
  click('화면에서 금액 선택');
  for (const amount of ['1,300P', '예상 적립 3,286P', '4,050P', '4,050P', '6,000P']) fireEvent.click(screen.getByText(amount));
  expect(open).not.toHaveBeenCalled();
  click('선택한 금액 적용');
  expect(screen.getByText('10,586')).toBeTruthy();
  expect(document.querySelector('[data-amount-picker-active]')).toBeNull();
  click('계산 결과');
  click('계산 기록');
  click('계산기로 돌아가기');
  expect(screen.getByRole('status').textContent).toBe('10,586');
  click('계산기 최소화');
  first.unmount();
  const next = render(view);
  expect(screen.getByRole('button', { name: '계산기 복원' }).textContent).toBe('10,586');
  click('화면에서 금액 선택');
  fireEvent.click(screen.getByText('1,300P'));
  expect(screen.getByText('1건 · 합계 11,886')).toBeTruthy();
  click('금액 선택 취소');
  expect(screen.getByRole('status').textContent).toBe('10,586');
  click('계산기 최소화');
  click('계산기 복원');
  click('화면에서 금액 선택');
  fireEvent.click(screen.getByText('1,300P'));
  click('선택한 금액 적용');
  expect(screen.getByRole('status').textContent).toBe('11,886');
  click('계산기 닫기');
  fireEvent.click(screen.getByText('1,300P'));
  expect(open).toHaveBeenCalledTimes(1);
  next.unmount();
});

it('계산 기록을 가계부별로 복원하고 현재 계산을 유지하면서 선택한 기록만 삭제한다', () => {
  const trigger = createRef<() => void>();
  const mount = (scope: string) =>
    render(
      <>
        <CalculatorButton onClick={() => trigger.current?.()} />
        <FloatingCalculator scope={scope} trigger={trigger} />
      </>
    );
  const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
  const first = mount('test:a');
  for (const key of ['계산기 열기', '1', '+', '2', '계산 결과', '4', '+', '5', '계산 결과', '계산 기록', '1+2 기록 삭제', '계산기로 돌아가기']) click(key);
  expect(screen.getByRole('status').textContent).toBe('9');
  first.unmount();
  const other = mount('test:b');
  click('계산기 열기');
  click('계산 기록');
  expect(screen.getByText('아직 계산 기록이 없어요.')).toBeTruthy();
  other.unmount();
  const restored = mount('test:a');
  click('계산기 열기');
  click('계산 기록');
  expect(screen.queryByText('1+2')).toBeNull();
  click('4+5 기록 삭제');
  expect(screen.getByText('아직 계산 기록이 없어요.')).toBeTruthy();
  expect(sessionStorage.getItem('miriondon:calculator:history:test:a')).toBeNull();
  restored.unmount();
});

it('선택한 금액을 괄호 없이 더하고 쉼표가 있는 수식 중간에 괄호와 곱셈을 넣는다', () => {
  const trigger = createRef<() => void>();
  const view = render(
    <>
      <CalculatorButton onClick={() => trigger.current?.()} />
      <FloatingCalculator scope="edit" trigger={trigger} />
      <span>1,300P</span>
      <span>2,000P</span>
    </>
  );
  const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
  click('계산기 열기');
  click('5');
  click('화면에서 금액 선택');
  fireEvent.click(screen.getByText('1,300P'));
  fireEvent.click(screen.getByText('2,000P'));
  click('선택한 금액 적용');
  const field = screen.getByRole('textbox', { name: '계산식' }) as HTMLInputElement;
  expect(field.value).toBe('5+1,300+2,000');
  field.setSelectionRange(0, 0);
  click('(');
  field.setSelectionRange(8, 8);
  click(')');
  click('×');
  click('2');
  expect(field.value).toBe('(5+1,300)×2+2,000');
  expect(screen.getByRole('status').textContent).toBe('4,610');
  field.setSelectionRange(10, 11);
  fireEvent.keyDown(field, { key: '3' });
  expect(field.value).toBe('(5+1,300)×3+2,000');
  expect(screen.getByRole('status').textContent).toBe('5,915');
  view.unmount();
});

it('크기를 바꿔도 커서와 위치를 유지하고 선택 크기를 복원한다', () => {
  const trigger = createRef<() => void>();
  const mount = (scope: string) =>
    render(
      <>
        <CalculatorButton onClick={() => trigger.current?.()} />
        <FloatingCalculator scope={scope} trigger={trigger} />
      </>
    );
  const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;
  const click = (name: string) => fireEvent.click(button(name));
  const view = mount('sizes');
  click('계산기 열기');
  const panel = screen.getByRole('region', { name: '계산기' });
  expect(panel.style.width).toBe('288px');
  const resize = (width: number) => {
    click('계산기 크기 조절');
    const slider = screen.getByRole('slider', { name: '계산기 너비' });
    fireEvent.change(slider, { target: { value: String(width) } });
    fireEvent.keyDown(slider, { key: 'Escape' });
    expect(screen.queryByRole('slider')).toBeNull();
  };
  resize(384);
  expect(panel.style.width).toBe('384px');
  const position = [panel.style.left, panel.style.top];
  click('1');
  click('2');
  const field = screen.getByLabelText('계산식') as HTMLInputElement;
  field.setSelectionRange(1, 1);
  resize(307);
  expect(panel.style.width).toBe('307px');
  resize(240);
  expect([panel.style.left, panel.style.top]).toEqual(position);
  click('+');
  expect(field.value).toBe('1+2');
  click('계산기 최소화');
  click('계산기 복원');
  expect(panel.style.height).toBe('332px');
  view.unmount();
  const restored = mount('other-size');
  click('계산기 열기');
  expect(screen.getByRole('region', { name: '계산기' }).style.width).toBe('240px');
  restored.unmount();
  localStorage.removeItem('miriondon:calculator:size');
});
