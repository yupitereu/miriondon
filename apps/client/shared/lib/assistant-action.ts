'use client';

import { useEffect, useRef, useSyncExternalStore } from 'react';

import { trackEvent } from './analytics';

import type { AiActionReviewDto } from '@/shared/types';

type SavedRecordLookup = { date: string; title: string; amount?: number | null };
type ReviewAction = AiActionReviewDto & {
  carryovers?: AiActionReviewDto[];
  onCarryoversSaved?: (amounts: Map<string, number>) => void;
  budgetItems?: AiActionReviewDto[];
  onCompleted?: () => void;
  lookup?: SavedRecordLookup;
};
type Request = { ledgerId: string; action: ReviewAction; expires: number };
let pending: Request | null = null;
const listeners = new Set<() => void>();
const subscribe = (notify: () => void) => {
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
  };
};

/** 변경 요청은 현재 탭의 메모리에서만 전달한다. 거래 ID와 입력값이 URL·방문 기록에 남지 않는다. */
export const requestAssistantReview = (ledgerId: string, action: ReviewAction) => {
  trackEvent('ai_action_review_open', { action_kind: action.kind });
  pending = { ledgerId, action, expires: Date.now() + 30000 };
  listeners.forEach((notify) => notify());
};

/** 같은 가계부의 담당 화면이 준비된 시점에 한 번만 소비한다. 콜백은 폼이나 확인 절차를 시작하며 저장은 사용자가 결정한다. */
export const useAssistantReview = (
  ledgerId: string | undefined,
  kinds: readonly AiActionReviewDto['kind'][],
  open: (action: ReviewAction) => void,
  month?: { periodMonth: { year: number; month: number }; setPeriodMonth: (next: { year: number; month: number }) => void }
) => {
  const request = useSyncExternalStore(
    subscribe,
    () => pending,
    () => null
  );
  useEffect(() => {
    if (!request || request !== pending || request.ledgerId !== ledgerId || !kinds.includes(request.action.kind)) return;
    if (request.action.month && month && request.expires > Date.now()) {
      const year = Number(request.action.month.slice(0, 4));
      const targetMonth = Number(request.action.month.slice(5));
      if (year !== month.periodMonth.year || targetMonth !== month.periodMonth.month) {
        month.setPeriodMonth({ year, month: targetMonth });
        return;
      }
    }
    pending = null;
    listeners.forEach((notify) => notify());
    if (request.expires > Date.now() && !request.action.reason) open(request.action);
  }, [request, ledgerId, kinds, open, month]);
};

/** 편집기가 소유한 확인 절차를 한 번만 시작한다. Strict Mode의 효과 재실행이나 취소 후 렌더링으로 재확인하지 않는다. */
export const useAssistantConfirmation = (confirm: (() => void) | undefined) => {
  const started = useRef(false);
  useEffect(() => {
    if (!confirm || started.current) return;
    started.current = true;
    confirm();
  }, [confirm]);
};
