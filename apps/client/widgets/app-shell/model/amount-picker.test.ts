// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';

import { startAmountPicker } from './amount-picker';

describe('amount-picker', () => {
  it('선택 가능한 금액 클릭만 차단하고 고유 위치 키와 금액을 전달한다', () => {
    const root = document.createElement('div');
    root.innerHTML = '<button><span>12,300원</span></button><button>저장</button><div>5,000P</div>';
    document.body.append(root);
    const onPick = vi.fn();
    const stop = startAmountPicker(root, onPick);
    const amount = root.querySelector('span')!;
    const click = new MouseEvent('click', { bubbles: true, cancelable: true });

    amount.dispatchEvent(click);
    expect(click.defaultPrevented).toBe(true);
    expect(onPick).toHaveBeenCalledWith(12300, amount);
    expect(amount.getAttribute('data-amount-picker-active')).toBe('true');
    amount.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(amount.hasAttribute('data-amount-picker-active')).toBe(false);
    expect(root.querySelector('button')?.textContent).toBe('12,300원');

    const saveClick = new MouseEvent('click', { bubbles: true, cancelable: true });
    root.querySelectorAll('button')[1]!.dispatchEvent(saveClick);
    expect(saveClick.defaultPrevented).toBe(false);
    expect(onPick).toHaveBeenCalledTimes(2);
    stop();
    expect(amount.hasAttribute('data-amount-picker-active')).toBe(false);
  });

  it('계산기와 입력 컨트롤의 금액은 무시하고 음수 포인트 금액은 전달한다', () => {
    const root = document.createElement('div');
    root.innerHTML = '<div data-calculator><span>99,000원</span></div><input value="8,000원"><p>-2,500 포인트</p>';
    document.body.append(root);
    const onPick = vi.fn();
    const stop = startAmountPicker(root, onPick);

    root.querySelector('[data-calculator] span')!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    root.querySelector('input')!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    const amount = root.querySelector('p')!;
    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    amount.dispatchEvent(click);

    expect(onPick).toHaveBeenCalledTimes(1);
    expect(onPick).toHaveBeenCalledWith(-2500, amount);
    expect(click.defaultPrevented).toBe(true);
    stop();
  });
});
