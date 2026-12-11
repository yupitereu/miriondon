'use client';

import { useState, type ChangeEvent, type FocusEvent, type InputEvent, type KeyboardEvent } from 'react';

import { cn } from '../../lib/utils';

import { Input, type InputProps } from './Input';

export interface NumberInputProps extends Omit<InputProps, 'type' | 'inputMode' | 'value' | 'defaultValue' | 'onChange'> {
  value?: number | null;
  defaultValue?: number | null;
  onValueChange?: (value: number | null) => void;
  allowNegative?: boolean;
  formatThousands?: boolean;
}

const formatNumericDisplay = (val: number | null | undefined, formatThousands: boolean): string => {
  if (val === null || val === undefined || Number.isNaN(val)) {
    return '';
  }
  const truncated = Math.trunc(val);
  return formatThousands ? truncated.toLocaleString('ko-KR') : String(truncated);
};

const parseNumericInput = (raw: string, allowNegative: boolean): { displayDigits: string; parsed: number | null } => {
  const isNegative = allowNegative && raw.trimStart().startsWith('-');
  const digits = raw.replace(/[^0-9]/g, '');

  if (!digits) {
    return {
      displayDigits: isNegative ? '-' : '',
      parsed: null
    };
  }

  const num = Number.parseInt(digits, 10);
  const signed = isNegative ? -num : num;
  return {
    displayDigits: String(signed),
    parsed: signed
  };
};

const NumberInput = ({ value, defaultValue, onValueChange, allowNegative = false, formatThousands = true, className, onBlur, onKeyDown, onBeforeInput, ...props }: NumberInputProps) => {
  const isControlled = value !== undefined;
  const [uncontrolledValue, setUncontrolledValue] = useState<number | null>(defaultValue ?? null);
  const [pendingMinus, setPendingMinus] = useState(false);

  const currentNumber = isControlled ? (value ?? null) : uncontrolledValue;
  const displayValue = pendingMinus && currentNumber === null ? '-' : formatNumericDisplay(currentNumber, formatThousands);

  const canInsertMinus = (target: HTMLInputElement) => {
    if (!allowNegative) return false;
    const start = target.selectionStart ?? 0;
    const end = target.selectionEnd ?? 0;
    const before = target.value.slice(0, start);
    const after = target.value.slice(end);
    return start === 0 && !before.includes('-') && !after.includes('-');
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    onKeyDown?.(e);
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.nativeEvent.isComposing) return;

    if (e.key.length === 1) {
      if (/^[0-9]$/.test(e.key)) return;
      if (e.key === '-' && canInsertMinus(e.currentTarget)) return;
      e.preventDefault();
    }
  };

  const handleBeforeInput = (e: InputEvent<HTMLInputElement>) => {
    onBeforeInput?.(e);
    if (e.defaultPrevented) return;
    const data = e.data;
    if (!data) return;

    if (/^[0-9]+$/.test(data)) return;
    if (data === '-' && canInsertMinus(e.currentTarget)) return;
    e.preventDefault();
  };

  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    const { displayDigits, parsed } = parseNumericInput(e.target.value, allowNegative);
    setPendingMinus(displayDigits === '-');

    if (!isControlled) {
      setUncontrolledValue(parsed);
    }
    onValueChange?.(parsed);
  };

  const handleBlur = (e: FocusEvent<HTMLInputElement>) => {
    if (pendingMinus) {
      setPendingMinus(false);
    }
    onBlur?.(e);
  };

  return (
    <Input
      type="text"
      inputMode={allowNegative ? 'text' : 'numeric'}
      value={displayValue}
      onKeyDown={handleKeyDown}
      onBeforeInput={handleBeforeInput}
      onChange={handleChange}
      onBlur={handleBlur}
      className={cn('text-right tabular-nums', className)}
      {...props}
    />
  );
};

export { NumberInput };
