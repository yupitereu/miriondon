import { NumberInput } from '@repo/ui-core';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';

afterEach(() => {
  cleanup();
});

const ControlledNumberInput = ({ allowNegative = false }: { allowNegative?: boolean }) => {
  const [value, setValue] = useState<number | null>(null);
  return <NumberInput aria-label="금액" allowNegative={allowNegative} value={value} onValueChange={setValue} />;
};

describe('NumberInput paste', () => {
  it('천 단위 쉼표·원화 단위·공백이 포함된 숫자 문자열 붙여넣기를 허용하고 정규화한다', () => {
    render(<ControlledNumberInput />);
    const input = screen.getByLabelText('금액') as HTMLInputElement;

    fireEvent.paste(input, { clipboardData: { getData: () => ' 1,250,000원 ' } });
    expect(input.value).toBe('1,250,000');

    // beforeinput이 insertFromPaste일 때 차단되지 않아야 함
    const pasteEvent = new Event('beforeinput', { bubbles: true, cancelable: true });
    Object.defineProperty(pasteEvent, 'inputType', { value: 'insertFromPaste' });
    Object.defineProperty(pasteEvent, 'data', { value: '50,000' });
    const notCanceled = input.dispatchEvent(pasteEvent);
    expect(notCanceled).toBe(true);
  });

  it('allowNegative일 때 유니코드 마이너스(−)와 쉼표가 포함된 음수 붙여넣기를 허용한다', () => {
    render(<ControlledNumberInput allowNegative />);
    const input = screen.getByLabelText('금액') as HTMLInputElement;

    fireEvent.paste(input, { clipboardData: { getData: () => '−35,000원' } });
    expect(input.value).toBe('-35,000');
  });

  it('숫자가 전혀 없는 문자열 붙여넣기는 차단한다', () => {
    render(<ControlledNumberInput />);
    const input = screen.getByLabelText('금액') as HTMLInputElement;

    fireEvent.paste(input, { clipboardData: { getData: () => 'abc' } });
    expect(input.value).toBe('');
  });
});
