'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';

type ParsedAmount = {
  prefix: string;
  value: number;
  suffix: string;
  minusChar: string;
};

const AMOUNT_PATTERN = /^([^0-9+\-−]*?)([+\-−]?)(\d{1,3}(?:,\d{3})*|\d+)(.*)$/;

const parseAmountString = (raw: string): ParsedAmount | null => {
  const match = raw.match(AMOUNT_PATTERN);
  if (!match) return null;
  const [, prefix = '', sign = '', numStr = '', suffix = ''] = match;
  // 소수점이나 추가 숫자가 뒤따르는 복합 문자열은 보간하지 않는다.
  if (/^[.\d]/.test(suffix)) return null;
  const digits = Number(numStr.replaceAll(',', ''));
  if (!Number.isSafeInteger(digits)) return null;
  const isNegative = sign === '-' || sign === '−';
  return {
    prefix: sign === '+' ? `${prefix}+` : prefix,
    value: isNegative ? -digits : digits,
    suffix,
    minusChar: sign === '-' ? '-' : '−'
  };
};

const formatAnimatedAmount = (value: number, template: ParsedAmount): string => {
  const rounded = Math.round(value);
  const absFormatted = Math.abs(rounded).toLocaleString('ko-KR');
  const sign = rounded < 0 ? template.minusChar : '';
  return `${template.prefix}${sign}${absFormatted}${template.suffix}`;
};

const DURATION_MS = 300;

export const SummaryHeroCardValue = ({ value, className }: { value: ReactNode; className?: string }) => {
  const [display, setDisplay] = useState<ReactNode>(value);
  const prevParsedRef = useRef<ParsedAmount | null>(typeof value === 'string' ? parseAmountString(value) : null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    const nextParsed = typeof value === 'string' ? parseAmountString(value) : null;
    const prevParsed = prevParsedRef.current;
    prevParsedRef.current = nextParsed;

    const prefersReducedMotion = typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (!nextParsed || !prevParsed || nextParsed.value === prevParsed.value || nextParsed.suffix !== prevParsed.suffix || prefersReducedMotion) {
      setDisplay(value);
      return;
    }

    const startValue = prevParsed.value;
    const delta = nextParsed.value - startValue;
    const startTime = performance.now();

    const step = (now: number) => {
      const progress = Math.min((now - startTime) / DURATION_MS, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      if (progress < 1) {
        setDisplay(formatAnimatedAmount(startValue + delta * eased, nextParsed));
        rafRef.current = requestAnimationFrame(step);
      } else {
        setDisplay(value);
        rafRef.current = null;
      }
    };

    rafRef.current = requestAnimationFrame(step);
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [value]);

  return <strong className={className}>{display}</strong>;
};
