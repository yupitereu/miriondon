'use client';

import { cn } from '@repo/ui-core';
import { useLayoutEffect, useRef, type ReactNode } from 'react';

type AnimatedCollapseProps = {
  open: boolean;
  className?: string;
  children: ReactNode;
};

/**
 * 첫 펼침부터 Chromium/WebKit의 `grid-template-rows: 0fr -> 1fr` 스냅 현상 없이
 * `scrollHeight` 기반 높이 전환 애니메이션을 보장하는 접기·펼치기 래퍼.
 */
export const AnimatedCollapse = ({ open, className, children }: AnimatedCollapseProps) => {
  const ref = useRef<HTMLDivElement>(null);
  const mountedRef = useRef(false);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;

    if (!mountedRef.current) {
      mountedRef.current = true;
      el.style.height = open ? 'auto' : '0px';
      el.style.opacity = open ? '1' : '0';
      return;
    }

    const prefersReduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      el.style.height = open ? 'auto' : '0px';
      el.style.opacity = open ? '1' : '0';
      return;
    }

    if (open) {
      const targetHeight = el.scrollHeight;
      el.style.height = '0px';
      el.style.opacity = '0';
      // 강제 리플로우로 첫 프레임 시작 높이(0px)를 확정해 첫 클릭에서도 애니메이션이 실행되게 한다.
      void el.offsetHeight;
      el.style.height = `${targetHeight}px`;
      el.style.opacity = '1';
      return;
    }

    el.style.height = `${el.scrollHeight}px`;
    el.style.opacity = '1';
    void el.offsetHeight;
    el.style.height = '0px';
    el.style.opacity = '0';
  }, [open]);

  const handleTransitionEnd = (event: React.TransitionEvent<HTMLDivElement>) => {
    if (event.target !== ref.current || event.propertyName !== 'height') return;
    if (open && ref.current) {
      ref.current.style.height = 'auto';
    }
  };

  return (
    <div
      ref={ref}
      aria-hidden={!open}
      inert={!open || undefined}
      onTransitionEnd={handleTransitionEnd}
      className={cn(
        'overflow-hidden transition-[height,opacity] duration-200 ease-out motion-reduce:transition-none',
        className
      )}
    >
      {children}
    </div>
  );
};
