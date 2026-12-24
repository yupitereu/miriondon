'use client';

import { ArrowRight } from 'lucide-react';
import { useRef } from 'react';

import { FloatingCalculator } from '@/widgets/app-shell';

export const LandingCalculatorButton = () => {
  const triggerRef = useRef<(() => void) | null>(null);

  return (
    <>
      <button
        type="button"
        data-calculator=""
        onClick={() => triggerRef.current?.()}
        className="inline-flex min-h-11 cursor-pointer items-center gap-1 text-xs font-bold text-primary transition-colors hover:underline"
      >
        <span>계산기 열기</span>
        <ArrowRight aria-hidden="true" className="size-3.5" />
      </button>
      <FloatingCalculator scope="landing" trigger={triggerRef} />
    </>
  );
};
