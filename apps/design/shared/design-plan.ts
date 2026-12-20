'use client';

import { useSyncExternalStore } from 'react';

export type DesignPlan = '무료' | '베이직' | '플러스' | '패밀리';
export type DesignEventCredit = { id: string; title: string; issued: number; remaining: number; expiresAt: string };
export type DesignPaymentMethod = { label: string; last4: string };

type PlanState = {
  plan: DesignPlan;
  trial: boolean;
  monthlyCredits: number;
  eventCredits: DesignEventCredit[];
  chargedCredits: number;
  totalChargedCredits: number;
  nextBillingDate: string | null;
  paymentMethod: DesignPaymentMethod | null;
  scheduledPlan: DesignPlan | null;
  keepMemberId: string | null;
};

export const PLAN_MONTHLY_CREDITS: Record<DesignPlan, number> = { 무료: 0, 베이직: 500, 플러스: 1500, 패밀리: 3500 };
export const PLAN_LIMITS: Record<DesignPlan, number> = { 무료: 1, 베이직: 1, 플러스: 2, 패밀리: 5 };

const formatKstDateAfterDays = (days: number) => {
  const kstDate = new Date(Date.now() + (days * 24 + 9) * 60 * 60 * 1000);
  const year = kstDate.getUTCFullYear();
  const month = String(kstDate.getUTCMonth() + 1).padStart(2, '0');
  const day = String(kstDate.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const formatNextMonthBillingDate = (months = 1) => {
  const kstNow = new Date(Date.now() + 9 * 60 * 60 * 1000);
  const year = kstNow.getUTCFullYear();
  const month = kstNow.getUTCMonth() + 1; // 1-12
  const day = kstNow.getUTCDate();
  const target = new Date(Date.UTC(year, month - 1 + months, 1));
  const targetYear = target.getUTCFullYear();
  const targetMonth = target.getUTCMonth() + 1;
  const lastDay = new Date(Date.UTC(targetYear, targetMonth, 0)).getUTCDate();
  const clampedDay = Math.min(day, lastDay);
  return `${targetYear}.${String(targetMonth).padStart(2, '0')}.${String(clampedDay).padStart(2, '0')}`;
};

const FREE: PlanState = {
  plan: '무료',
  trial: false,
  monthlyCredits: 0,
  eventCredits: [],
  chargedCredits: 0,
  totalChargedCredits: 0,
  nextBillingDate: null,
  paymentMethod: null,
  scheduledPlan: null,
  keepMemberId: null
};
const PLUS: PlanState = {
  plan: '플러스',
  trial: false,
  monthlyCredits: 2100,
  eventCredits: [
    { id: 'event-welcome', title: '이벤트 참여', issued: 500, remaining: 200, expiresAt: '2027-01-15' },
    { id: 'event-bonus', title: '프로모션 혜택', issued: 300, remaining: 300, expiresAt: '2027-02-28' }
  ],
  chargedCredits: 800,
  totalChargedCredits: 1500,
  nextBillingDate: '2026.12.25',
  paymentMethod: { label: '신한카드 Mr.Life', last4: '4821' },
  scheduledPlan: null,
  keepMemberId: null
};

const INITIAL_FREE_CREDITS_EXAMPLE = 300;

let plans: Record<string, PlanState> = { home: PLUS, personal: FREE };
export const getDesignPlan = (ledgerId: string) => plans[ledgerId] ?? FREE;
export const designSignupPass = { months: 1, expiresAt: '2027-01-20T10:00:00+09:00' as string | null };
let trialUsed = false;
const trialLedgers = new Set<string>();
const listeners = new Set<() => void>();
export const useDesignPlan = (ledgerId: string) =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => plans[ledgerId] ?? FREE,
    () => FREE
  );
export const updateDesignPlan = (ledgerId: string, patch: Partial<PlanState>) => {
  plans = { ...plans, [ledgerId]: { ...(plans[ledgerId] ?? FREE), ...patch } };
  listeners.forEach((listener) => listener());
};
export const designPassStatus = () => trialUsed ? '사용 완료' : designSignupPass.expiresAt && Date.parse(designSignupPass.expiresAt) <= Date.now() ? '기간 만료' : '보유 중';
export const canStartDesignTrial = (ledgerId: string) => designPassStatus() === '보유 중' && !trialLedgers.has(ledgerId);
export const startDesignTrial = (ledgerId: string) => {
  if (!canStartDesignTrial(ledgerId)) return false;
  trialUsed = true;
  trialLedgers.add(ledgerId);
  updateDesignPlan(ledgerId, {
    plan: '플러스',
    trial: true,
    monthlyCredits: PLAN_MONTHLY_CREDITS.플러스,
    nextBillingDate: formatNextMonthBillingDate(designSignupPass.months),
    scheduledPlan: null,
    keepMemberId: null
  });
  return true;
};

const PLAN_RANK: Record<DesignPlan, number> = { 무료: 0, 베이직: 1, 플러스: 2, 패밀리: 3 };
export const isPlanUpgrade = (from: DesignPlan, to: DesignPlan) => PLAN_RANK[to] > PLAN_RANK[from];

export const applyDesignPlanChange = (ledgerId: string, targetPlan: DesignPlan, options?: { paymentMethod?: DesignPaymentMethod | null; keepMemberId?: string | null }) => {
  const current = plans[ledgerId] ?? FREE;
  if (targetPlan === current.plan && !current.trial) return;

  if (isPlanUpgrade(current.plan, targetPlan) || (current.trial && targetPlan === '플러스')) {
    updateDesignPlan(ledgerId, {
      plan: targetPlan,
      trial: false,
      monthlyCredits: PLAN_MONTHLY_CREDITS[targetPlan],
      nextBillingDate: current.nextBillingDate ?? formatNextMonthBillingDate(),
      paymentMethod: options?.paymentMethod !== undefined ? options.paymentMethod : current.paymentMethod,
      scheduledPlan: null,
      keepMemberId: null
    });
    return;
  }

  updateDesignPlan(ledgerId, {
    scheduledPlan: targetPlan,
    keepMemberId: targetPlan === '플러스' ? (options?.keepMemberId ?? null) : null
  });
};

let accountFreeCreditAvailableAt = 0;
export const grantLedgerCreationFreeCredits = (ledgerId: string) => {
  const eligible = Date.now() >= accountFreeCreditAvailableAt;
  if (eligible) {
    accountFreeCreditAvailableAt = Date.now() + 14 * 24 * 60 * 60 * 1000;
    const current = plans[ledgerId] ?? FREE;
    updateDesignPlan(ledgerId, {
      eventCredits: [
        ...current.eventCredits,
        {
          id: `initial-free-${ledgerId}`,
          title: '가계부 생성 무료 크레딧',
          issued: INITIAL_FREE_CREDITS_EXAMPLE,
          remaining: INITIAL_FREE_CREDITS_EXAMPLE,
          expiresAt: formatKstDateAfterDays(7)
        }
      ]
    });
  }
  return eligible;
};
export const isDesignEventCreditActive = (credit: DesignEventCredit) => new Date(`${credit.expiresAt}T23:59:59+09:00`).getTime() >= Date.now();
export const availableDesignEventCredits = (plan: PlanState) => plan.eventCredits.filter(isDesignEventCreditActive).reduce((sum, credit) => sum + credit.remaining, 0);
export const availableDesignTotalCredits = (plan: PlanState) => plan.monthlyCredits + availableDesignEventCredits(plan) + plan.chargedCredits;
