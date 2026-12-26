'use client';

import { cn } from '@repo/ui-core';
import { RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';

const PULL_START_DEADZONE = 10;
const PULL_DAMPING = 0.52;
const REFRESH_THRESHOLD = 64;
const MAX_PULL_DISTANCE = 104;

const OVERLAY_BLOCKER_SELECTOR = '[role="dialog"], [role="alertdialog"], [data-dialog], [data-radix-popper-content-wrapper]';
const TARGET_EXCLUDE_SELECTOR = '#ai-chat-panel, [data-calculator], [data-calculator-boundary], header, nav, input, textarea, select, [contenteditable="true"]';

type PullGesture = {
  startX: number;
  startY: number;
  lockedAxis: 'y' | null;
};

const isWindowAtTop = () => window.scrollY <= 0 && document.documentElement.scrollTop <= 0 && document.body.scrollTop <= 0;

const canStartPullFromTarget = (target: EventTarget | null): boolean => {
  if (!(target instanceof Element)) return false;
  if (!isWindowAtTop()) return false;
  if (document.querySelector(OVERLAY_BLOCKER_SELECTOR)) return false;
  if (target.closest(TARGET_EXCLUDE_SELECTOR)) return false;

  let node: Element | null = target;
  while (node && node !== document.body && node !== document.documentElement) {
    if (node.classList.contains('touch-none')) return false;

    const style = window.getComputedStyle(node);
    if (style.touchAction === 'none') return false;

    const isScrollableY = style.overflowY === 'auto' || style.overflowY === 'scroll' || style.overflowY === 'overlay';
    if (isScrollableY && node.scrollHeight > node.clientHeight + 1) {
      if (node.scrollTop > 0 || style.overscrollBehaviorY === 'contain' || style.overscrollBehaviorY === 'none') {
        return false;
      }
    }

    node = node.parentElement;
  }

  return true;
};

/**
 * iOS PWA를 포함한 터치 환경에서 페이지 전체 새로고침(`window.location.reload()`)을 실행하는 커스텀 Pull to Refresh 인디케이터.
 * `html, body { overscroll-behavior: none; }`을 유지한 채 본문 리플로우 없이 헤더 아래로 슬라이드 표시한다.
 */
export const PullToRefresh = ({ isSubPage, disabled = false }: { isSubPage: boolean; disabled?: boolean }) => {
  const [pullDistance, setPullDistance] = useState(0);
  const [isPulling, setIsPulling] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const gestureRef = useRef<PullGesture | null>(null);
  const pullDistanceRef = useRef(0);
  const refreshingRef = useRef(false);

  const updatePullDistance = useCallback((next: number) => {
    pullDistanceRef.current = next;
    setPullDistance(next);
  }, []);

  const resetGesture = useCallback(() => {
    gestureRef.current = null;
    setIsPulling(false);
    if (!refreshingRef.current) {
      updatePullDistance(0);
    }
  }, [updatePullDistance]);

  const triggerRefresh = useCallback(() => {
    if (refreshingRef.current) return;
    refreshingRef.current = true;
    setIsPulling(false);
    setIsRefreshing(true);
    updatePullDistance(REFRESH_THRESHOLD);
    window.location.reload();
  }, [updatePullDistance]);

  useEffect(() => {
    if (disabled) return;

    const handleTouchStart = (event: TouchEvent) => {
      if (refreshingRef.current || event.touches.length !== 1) return;
      if (!canStartPullFromTarget(event.target)) return;

      const touch = event.touches[0];
      if (!touch) return;

      gestureRef.current = {
        startX: touch.clientX,
        startY: touch.clientY,
        lockedAxis: null
      };
    };

    const handleTouchMove = (event: TouchEvent) => {
      const gesture = gestureRef.current;
      if (!gesture || refreshingRef.current) return;

      if (event.touches.length !== 1) {
        resetGesture();
        return;
      }

      const touch = event.touches[0];
      if (!touch) return;

      const dx = touch.clientX - gesture.startX;
      const dy = touch.clientY - gesture.startY;

      if (gesture.lockedAxis === null) {
        if (Math.abs(dx) < PULL_START_DEADZONE && Math.abs(dy) < PULL_START_DEADZONE) return;

        if (dy < PULL_START_DEADZONE || dy <= Math.abs(dx) * 1.2 || !isWindowAtTop()) {
          resetGesture();
          return;
        }

        gesture.lockedAxis = 'y';
        setIsPulling(true);
      }

      if (!isWindowAtTop()) {
        resetGesture();
        return;
      }

      const effectiveDelta = dy - PULL_START_DEADZONE;
      if (effectiveDelta <= 0) {
        updatePullDistance(0);
        return;
      }

      if (event.cancelable) {
        event.preventDefault();
      }

      const damped = Math.min(MAX_PULL_DISTANCE, Math.round(effectiveDelta * PULL_DAMPING));
      updatePullDistance(damped);
    };

    const handleTouchEnd = () => {
      const gesture = gestureRef.current;
      if (!gesture) return;

      gestureRef.current = null;
      if (gesture.lockedAxis === 'y' && pullDistanceRef.current >= REFRESH_THRESHOLD && !refreshingRef.current) {
        triggerRefresh();
        return;
      }

      resetGesture();
    };

    window.addEventListener('touchstart', handleTouchStart, { passive: true });
    window.addEventListener('touchmove', handleTouchMove, { passive: false });
    window.addEventListener('touchend', handleTouchEnd, { passive: true });
    window.addEventListener('touchcancel', resetGesture, { passive: true });

    return () => {
      gestureRef.current = null;
      if (!refreshingRef.current) {
        pullDistanceRef.current = 0;
      }
      window.removeEventListener('touchstart', handleTouchStart);
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('touchend', handleTouchEnd);
      window.removeEventListener('touchcancel', resetGesture);
    };
  }, [disabled, resetGesture, triggerRefresh, updatePullDistance]);

  const activePullDistance = disabled && !isRefreshing ? 0 : pullDistance;
  const activeIsPulling = !disabled && isPulling;
  const isVisible = isRefreshing || activePullDistance > 0;
  const isReady = activePullDistance >= REFRESH_THRESHOLD;
  const translateY = isRefreshing
    ? 12
    : activePullDistance > 0
      ? Math.round(-32 + Math.min(activePullDistance / REFRESH_THRESHOLD, 1) * 44 + Math.max(0, activePullDistance - REFRESH_THRESHOLD) * 0.35)
      : -32;
  const opacity = isRefreshing ? 1 : activePullDistance > 0 ? Math.min(1, activePullDistance / 24) : 0;
  const iconRotation = Math.round((activePullDistance / REFRESH_THRESHOLD) * 180);

  return (
    <div
      aria-hidden={!isVisible ? 'true' : undefined}
      className={cn(
        'pointer-events-none sticky z-20 flex h-0 w-full max-w-[1684px] justify-center overflow-visible',
        isSubPage ? 'top-header-mobile md:top-header-desktop' : 'top-12 md:top-header-desktop'
      )}
    >
      <div
        role={isRefreshing ? 'status' : undefined}
        aria-live={isRefreshing ? 'polite' : undefined}
        style={{
          opacity,
          transform: `translate3d(0, ${translateY}px, 0)`
        }}
        className={cn(
          'inline-flex h-8 items-center gap-1.5 rounded-full border bg-card/95 px-3.5 text-xs font-semibold shadow-md backdrop-blur',
          isReady || isRefreshing ? 'border-primary/45 text-primary' : 'border-border-strong/80 text-muted-foreground',
          !activeIsPulling && 'transition-[transform,opacity] duration-200 ease-out motion-reduce:transition-none'
        )}
      >
        <RefreshCw
          aria-hidden="true"
          style={!isRefreshing ? { transform: `rotate(${iconRotation}deg)` } : undefined}
          className={cn('size-3.5 shrink-0 text-primary', isRefreshing && 'animate-spin motion-reduce:animate-none')}
        />
        <span>{isRefreshing ? '새로고침 중' : isReady ? '놓아서 새로고침' : '당겨서 새로고침'}</span>
      </div>
    </div>
  );
};
