'use client';

import { ResponsiveOverlay, ResponsiveOverlayBody, ResponsiveOverlayContent, ResponsiveOverlayFooter, ResponsiveOverlayHeader, ResponsiveOverlayTitle } from '@repo/ui-composition';
import { Badge, Button, NoticeBox, cn } from '@repo/ui-core';
import { Check } from 'lucide-react';

import { BETA_FREE_MODE, PLAN_OPTIONS, PLAN_RANK, formatDateDots, isPlanDisabled, type LedgerPlanDto, type PlanCode } from '../model/types';

import { MemberSelect, type LedgerMember } from '@/entities/ledger';

export const PlanChangeDialog = ({
  open,
  ledgerId,
  onOpenChange,
  data,
  selectedPlan,
  onSelectPlan,
  keepMemberId,
  onSelectKeepMember,
  nonOwnerParticipants,
  pendingMembersCount,
  isPending,
  onSubmit
}: {
  open: boolean;
  ledgerId: string;
  onOpenChange: (open: boolean) => void;
  data: LedgerPlanDto;
  selectedPlan: PlanCode;
  onSelectPlan: (plan: PlanCode) => void;
  keepMemberId: string;
  onSelectKeepMember: (id: string) => void;
  nonOwnerParticipants: readonly LedgerMember[];
  pendingMembersCount: number;
  isPending: boolean;
  onSubmit: () => void;
}) => {
  const isSelectedUpgrade = PLAN_RANK[selectedPlan] > PLAN_RANK[data.plan] || (data.status === 'trial' && selectedPlan === 'plus');
  const isSelectedCurrentPaid = selectedPlan === data.plan && data.status !== 'trial';
  const isSelectedDowngrade = !isSelectedCurrentPaid && !isSelectedUpgrade;
  const isPaymentDisabled = BETA_FREE_MODE && isSelectedUpgrade;
  const selectedOption = PLAN_OPTIONS.find((item) => item.code === selectedPlan);
  const needsKeepMember = selectedPlan === 'plus' && data.plan === 'family' && nonOwnerParticipants.length > 1;
  const pendingKeepClear = isSelectedDowngrade && nonOwnerParticipants.length + pendingMembersCount > (selectedOption?.seats ?? 1) - 1;

  return (
    <ResponsiveOverlay open={open} onOpenChange={onOpenChange}>
      <ResponsiveOverlayContent aria-describedby={undefined}>
        <ResponsiveOverlayHeader>
          <ResponsiveOverlayTitle>{data.plan === 'free' ? '플랜 업그레이드' : '플랜 변경'}</ResponsiveOverlayTitle>
        </ResponsiveOverlayHeader>
        <ResponsiveOverlayBody sheetClassName="gap-3.5" dialogClassName="flex max-h-[calc(100dvh-11rem)] flex-col gap-3.5">
          <div className="space-y-2" role="radiogroup" aria-label="플랜 선택">
            {PLAN_OPTIONS.map((option) => {
              const isCurrent = option.code === data.plan;
              const isDisabled = isPlanDisabled(option.code);
              const isSelected = !isDisabled && option.code === selectedPlan;
              return (
                <button
                  key={option.code}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  disabled={isDisabled}
                  onClick={() => {
                    if (!isDisabled) onSelectPlan(option.code);
                  }}
                  className={cn(
                    'flex w-full items-center justify-between gap-3 rounded-lg border px-3.5 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30',
                    isDisabled
                      ? 'cursor-not-allowed border-border bg-muted/40 opacity-60'
                      : isSelected
                        ? 'cursor-pointer border-primary bg-primary-tint/70'
                        : 'cursor-pointer border-border bg-card hover:border-border-strong hover:bg-muted/35'
                  )}
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-sm font-bold text-foreground">{option.name}</span>
                      {isCurrent ? (
                        <Badge variant="neutral" size="sm">
                          {data.status === 'trial' ? '체험 중' : '현재'}
                        </Badge>
                      ) : null}
                      {isDisabled ? (
                        <Badge variant="neutral" size="sm">
                          베타 미지원
                        </Badge>
                      ) : null}
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground">{option.summary}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="text-sm font-bold text-foreground tabular-nums">
                      {option.price}
                      <span className="text-xs font-normal text-muted-foreground">/월</span>
                    </span>
                    <span
                      aria-hidden="true"
                      className={cn(
                        'inline-flex size-5 items-center justify-center rounded-full border',
                        isSelected ? 'border-primary bg-primary text-primary-foreground' : 'border-border-strong bg-background'
                      )}
                    >
                      {isSelected ? <Check className="size-3" /> : null}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {!isSelectedCurrentPaid && isSelectedUpgrade ? (
            <div className="rounded-lg border border-border bg-muted/30 p-3 text-xs leading-relaxed text-muted-foreground break-keep">
              {isPaymentDisabled
                ? '베타 테스트 기간에는 무료로 운영되어 유료 결제가 비활성화되어 있어요.'
                : data.plan === 'free' || (data.status === 'trial' && selectedPlan === 'plus')
                  ? `결제하기를 누르면 즉시 ${selectedOption?.name} 플랜 정원(${selectedOption?.seats}명)과 월간 ${selectedOption?.credits.toLocaleString()}C가 적용돼요.`
                  : data.status === 'trial'
                    ? `남은 체험 기간의 ${selectedOption?.name} 일할 요금과 크레딧이 즉시 적용되고 다음 결제일부터 월 ${selectedOption?.price}이 청구돼요.`
                    : `기존 결제 기준일을 유지하며 남은 기간 차액을 일할 계산해 ${selectedOption?.name} 정원과 일할 크레딧이 즉시 적용돼요.`}
            </div>
          ) : null}

          {needsKeepMember ? (
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground" htmlFor="plan-keep-member">
                유지할 참여 구성원 (1명)
              </label>
              <MemberSelect
                ledgerId={ledgerId}
                label="구성원"
                id="plan-keep-member"
                value={keepMemberId}
                placeholder="구성원 선택"
                options={nonOwnerParticipants.map((member) => ({ id: member.id, suffix: member.role }))}
                onChange={onSelectKeepMember}
              />
            </div>
          ) : null}

          {isSelectedDowngrade ? (
            <NoticeBox variant="info">
              {pendingKeepClear
                ? `${data.nextBillingDate ? `${formatDateDots(data.nextBillingDate)} ` : ''}결제 주기 종료 후 ${selectedOption?.name} 플랜으로 전환돼요. 전환 시 대기 초대는 취소되고 정원을 넘는 참여자는 미참여로 전환되며 기록은 보존돼요.`
                : `${data.nextBillingDate ? `${formatDateDots(data.nextBillingDate)}에 ` : '다음 결제일에 '}${selectedOption?.name} 플랜으로 전환돼요.`}
            </NoticeBox>
          ) : null}
        </ResponsiveOverlayBody>
        <ResponsiveOverlayFooter>
          <Button type="button" variant="outline" disabled={isPending} onClick={() => onOpenChange(false)}>
            닫기
          </Button>
          <Button type="button" disabled={isSelectedCurrentPaid || isPlanDisabled(selectedPlan) || isPaymentDisabled || isPending} onClick={onSubmit}>
            {isPending ? '처리 중…' : isSelectedUpgrade ? '결제하기' : isSelectedDowngrade ? '전환 예약' : '적용'}
          </Button>
        </ResponsiveOverlayFooter>
      </ResponsiveOverlayContent>
    </ResponsiveOverlay>
  );
};
