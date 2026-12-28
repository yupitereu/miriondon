'use client';

import { useLayoutEffect, useRef, useState, type ChangeEvent, type ClipboardEvent, type FocusEvent, type InputEvent, type KeyboardEvent, type MouseEvent } from 'react';

import { cn } from '../../lib/utils';

import { Input, type InputProps } from './Input';

export interface NumberInputProps extends Omit<InputProps, 'type' | 'inputMode' | 'value' | 'defaultValue' | 'onChange'> {
  value?: number | null;
  defaultValue?: number | null;
  onValueChange?: (value: number | null) => void;
  allowNegative?: boolean;
  formatThousands?: boolean;
  showKoreanHint?: boolean;
}

/** 금액을 숫자+한글 단위 혼합형으로 포맷한다 (예: 12500000 → "1,250만원"). 1만원 미만은 null 반환. */
export const formatKoreanWon = (val: number | null | undefined): string | null => {
  if (val === null || val === undefined || !Number.isFinite(val)) return null;
  const truncated = Math.trunc(val);
  const abs = Math.abs(truncated);
  if (abs < 10_000) return null;

  const jo = Math.floor(abs / 1_0000_0000_0000);
  const eok = Math.floor((abs % 1_0000_0000_0000) / 1_0000_0000);
  const man = Math.floor((abs % 1_0000_0000) / 10_000);
  const won = abs % 10_000;

  const parts: string[] = [];
  if (jo > 0) parts.push(`${jo.toLocaleString('ko-KR')}조`);
  if (eok > 0) parts.push(`${eok.toLocaleString('ko-KR')}억`);
  if (man > 0) parts.push(`${man.toLocaleString('ko-KR')}만`);
  if (won > 0) parts.push(won.toLocaleString('ko-KR'));

  return `${truncated < 0 ? '−' : ''}${parts.join(' ')}원`;
};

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

const countDigitsAndMinus = (text: string, allowNegative: boolean): number => {
  const normalized = text.replace(/−/g, '-');
  let count = 0;
  for (let i = 0; i < normalized.length; i += 1) {
    const ch = normalized[i]!;
    if (ch >= '0' && ch <= '9') count += 1;
    else if (allowNegative && ch === '-' && count === 0) count += 1;
  }
  return count;
};

const caretIndexForCount = (formatted: string, targetCount: number, allowNegative: boolean): number => {
  if (targetCount <= 0) return 0;
  let count = 0;
  for (let i = 0; i < formatted.length; i += 1) {
    const ch = formatted[i]!;
    if ((ch >= '0' && ch <= '9') || (allowNegative && ch === '-' && count === 0)) {
      count += 1;
      if (count >= targetCount) return i + 1;
    }
  }
  return formatted.length;
};

const NumberInput = ({
  value,
  defaultValue,
  onValueChange,
  allowNegative = false,
  formatThousands = true,
  showKoreanHint,
  wrapperClassName,
  className,
  onFocus,
  onMouseUp,
  onBlur,
  onKeyDown,
  onBeforeInput,
  onPaste,
  ...props
}: NumberInputProps) => {
  const isControlled = value !== undefined;
  const [uncontrolledValue, setUncontrolledValue] = useState<number | null>(defaultValue ?? null);
  const [pendingMinus, setPendingMinus] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const pendingCaretRef = useRef<number | null>(null);
  const selectAllOnMouseUpRef = useRef(false);
  const startedWithZeroRef = useRef(false);

  const currentNumber = isControlled ? (value ?? null) : uncontrolledValue;
  const displayValue = pendingMinus && currentNumber === null ? '-' : formatNumericDisplay(currentNumber, formatThousands);

  useLayoutEffect(() => {
    const targetCount = pendingCaretRef.current;
    if (targetCount === null) return;
    pendingCaretRef.current = null;
    const el = inputRef.current;
    if (!el || document.activeElement !== el) return;
    const nextPos = caretIndexForCount(displayValue, targetCount, allowNegative);
    el.setSelectionRange(nextPos, nextPos);
  }, [displayValue, allowNegative]);
  const hintEnabled = showKoreanHint ?? props.suffix === '원';
  const koreanHint = hintEnabled && isFocused ? formatKoreanWon(currentNumber) : null;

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

  const applyRawValue = (raw: string, caretPosition?: number | null) => {
    if (caretPosition !== undefined && caretPosition !== null) {
      pendingCaretRef.current = countDigitsAndMinus(raw.slice(0, caretPosition), allowNegative);
    } else {
      pendingCaretRef.current = null;
    }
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
    inputRef.current = target;
    const start = target.selectionStart ?? target.value.length;
    const end = target.selectionEnd ?? target.value.length;
    const merged = target.value.slice(0, start) + pasted + target.value.slice(end);
    applyRawValue(merged, start + pasted.length);
  };

  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    inputRef.current = e.currentTarget;
    applyRawValue(e.target.value, e.target.selectionStart);
  };

  const handleFocus = (e: FocusEvent<HTMLInputElement>) => {
    setIsFocused(true);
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
    setIsFocused(false);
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

  if (!hintEnabled) {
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
        wrapperClassName={wrapperClassName}
        className={cn('text-right tabular-nums', className)}
        {...props}
      />
    );
  }

  return (
    <div className={cn('relative', wrapperClassName)}>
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
      {koreanHint ? (
        <span
          aria-live="polite"
          className="pointer-events-none absolute right-0 bottom-[calc(100%+2px)] z-30 rounded border border-border bg-popover px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap text-muted-foreground shadow-sm tabular-nums"
        >
          {koreanHint}
        </span>
      ) : null}
    </div>
  );
};

export { NumberInput };
