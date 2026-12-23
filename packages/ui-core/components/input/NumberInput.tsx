'use client';

import { useRef, useState, type ChangeEvent, type ClipboardEvent, type FocusEvent, type InputEvent, type KeyboardEvent, type MouseEvent } from 'react';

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
  const normalized = raw.trimStart().replace(/^−/, '-');
  const isNegative = allowNegative && normalized.startsWith('-');
  const digits = normalized.replace(/[^0-9]/g, '');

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

const NumberInput = ({ value, defaultValue, onValueChange, allowNegative = false, formatThousands = true, className, onFocus, onMouseUp, onBlur, onKeyDown, onBeforeInput, onPaste, ...props }: NumberInputProps) => {
  const isControlled = value !== undefined;
  const [uncontrolledValue, setUncontrolledValue] = useState<number | null>(defaultValue ?? null);
  const [pendingMinus, setPendingMinus] = useState(false);
  const selectAllOnMouseUpRef = useRef(false);
  const startedWithZeroRef = useRef(false);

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
    const inputType = (e.nativeEvent as globalThis.InputEvent | undefined)?.inputType;
    if (inputType === 'insertFromPaste' || inputType === 'insertFromDrop') return;
    const data = e.data;
    if (!data) return;

    if (/^[0-9]+$/.test(data)) return;
    if (data === '-' && canInsertMinus(e.currentTarget)) return;
    e.preventDefault();
  };

  const applyRawValue = (raw: string) => {
    const { displayDigits, parsed } = parseNumericInput(raw, allowNegative);
    setPendingMinus(displayDigits === '-');

    if (!isControlled) {
      setUncontrolledValue(parsed);
    }
    onValueChange?.(parsed);
  };

  const handlePaste = (e: ClipboardEvent<HTMLInputElement>) => {
    onPaste?.(e);
    if (e.defaultPrevented) return;

    const pasted = e.clipboardData.getData('text');
    if (!pasted) return;

    const trimmed = pasted.trim();
    // 쉼표·공백·원화 표기·유니코드 마이너스(−) 등이 섞인 숫자 포맷 붙여넣기를 허용하고 정규화한다.
    const hasDigit = /[0-9]/.test(trimmed);
    const isMinusOnly = allowNegative && /^[-−]$/.test(trimmed);
    if (!hasDigit && !isMinusOnly) {
      e.preventDefault();
      return;
    }

    e.preventDefault();
    const target = e.currentTarget;
    const start = target.selectionStart ?? target.value.length;
    const end = target.selectionEnd ?? target.value.length;
    const merged = target.value.slice(0, start) + pasted + target.value.slice(end);
    applyRawValue(merged);
  };

  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    applyRawValue(e.target.value);
  };

  const handleFocus = (e: FocusEvent<HTMLInputElement>) => {
    onFocus?.(e);
    const isZero = currentNumber === 0 && !pendingMinus;
    startedWithZeroRef.current = isZero;
    if (isZero) {
      e.currentTarget.select();
      selectAllOnMouseUpRef.current = true;
    }
  };

  const handleMouseUp = (e: MouseEvent<HTMLInputElement>) => {
    onMouseUp?.(e);
    if (selectAllOnMouseUpRef.current) {
      e.preventDefault();
      selectAllOnMouseUpRef.current = false;
    }
  };

  const handleBlur = (e: FocusEvent<HTMLInputElement>) => {
    selectAllOnMouseUpRef.current = false;
    const shouldRestoreZero = startedWithZeroRef.current && currentNumber === null;
    startedWithZeroRef.current = false;
    if (pendingMinus) {
      setPendingMinus(false);
    }
    if (shouldRestoreZero) {
      if (!isControlled) {
        setUncontrolledValue(0);
      }
      onValueChange?.(0);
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
      onPaste={handlePaste}
      onChange={handleChange}
      onFocus={handleFocus}
      onMouseUp={handleMouseUp}
      onBlur={handleBlur}
      className={cn('text-right tabular-nums', className)}
      {...props}
    />
  );
};

export { NumberInput };
