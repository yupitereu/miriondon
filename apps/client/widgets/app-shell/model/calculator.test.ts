import { describe, expect, it } from 'vitest';

import { calculate, formatCalculation } from './calculator';

describe('calculator', () => {
  it('연산자 우선순위와 괄호를 적용한다', () => {
    expect(calculate('2+3*4')).toBe(14);
    expect(calculate('(2+3)*4')).toBe(20);
  });

  it('음수, 소수, 후위 퍼센트를 계산한다', () => {
    expect(calculate('-2.5*4')).toBe(-10);
    expect(calculate('50%+0.25')).toBe(0.75);
    expect(calculate('200%%')).toBe(0.02);
  });

  it('부동소수점 오차를 줄이고 천 단위로 표시한다', () => {
    expect(calculate('0.1+0.2')).toBe(0.3);
    expect(formatCalculation(1234567.5)).toBe('1,234,567.5');
  });

  it('불완전하거나 잘못된 식과 0 나눗셈을 거부한다', () => {
    expect(calculate('1+')).toBeNull();
    expect(calculate('(1+2')).toBeNull();
    expect(calculate('1/0')).toBeNull();
    expect(calculate('1+alert(1)')).toBeNull();
  });
});
