'use client';

import { dialog } from '@repo/ui-composition';
import { Badge, Button, NoticeBox, Popover, PopoverContent, PopoverTrigger, ProgressBar } from '@repo/ui-core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { CircleHelp, Sparkles } from 'lucide-react';
import { useState } from 'react';

import { fetchLedgerPlan, ledgerPlanQueryKey } from '../api/planQueries';
import { BETA_FREE_MODE, CREDIT_PACK_OPTIONS, PLAN_OPTION_MAP, PLAN_RANK, formatDateDots, isPlanDisabled, type CreditPackCode, type PlanCode } from '../model/types';

import { CreditChargeDialog } from './CreditChargeDialog';
import { CreditTrack } from './CreditTrack';
import { EventCreditsDialog } from './EventCreditsDialog';
import { KeepMemberDialog } from './KeepMemberDialog';
import { PlanChangeDialog } from './PlanChangeDialog';
import { PlusTrialModal } from './PlusTrialModal';

import type { LedgerMember } from '@/entities/ledger';
import { PROFILE_QUERY_KEY } from '@/features/auth-session';
import { apiClient } from '@/shared/api';
import { useAssistantReview } from '@/shared/lib';

const formatTrialPassDeadline = (iso: string) => {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return `${iso} 전까지`;
  const kstMs = parsed.getTime() + 9 * 60 * 60 * 1000;
  const kst = new Date(kstMs);
  if (kst.getUTCHours() === 0 && kst.getUTCMinutes() === 0 && kst.getUTCSeconds() === 0) {
    const prevDay = new Date(kstMs - 24 * 60 * 60 * 1000);
    const y = prevDay.getUTCFullYear();
    const m = String(prevDay.getUTCMonth() + 1).padStart(2, '0');
    const d = String(prevDay.getUTCDate()).padStart(2, '0');
    return `${y}.${m}.${d}까지`;
  }
  return `${parsed.toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })} 전까지 (한국 시간)`;
};

export const LedgerPlanSection = ({ ledgerId, members, isOwner }: { ledgerId: string; members: readonly LedgerMember[]; isOwner: boolean }) => {
  const queryClient = useQueryClient();
  const planQuery = useQuery({
    queryKey: ledgerPlanQueryKey(ledgerId),
    enabled: Boolean(ledgerId),
    queryFn: () => fetchLedgerPlan(ledgerId)
  });

  const [eventDetailsOpen, setEventDetailsOpen] = useState(false);
  const [trialModalOpen, setTrialModalOpen] = useState(false);
  const [planModalOpen, setPlanModalOpen] = useState(false);
  const [selectedPlan, setSelectedPlan] = useState<PlanCode>('plus');
  const [keepMemberId, setKeepMemberId] = useState<string>('');
  const [keepMemberModalOpen, setKeepMemberModalOpen] = useState(false);
  const [draftKeepMemberId, setDraftKeepMemberId] = useState<string>('');
  const [chargeModalOpen, setChargeModalOpen] = useState(false);
  const [selectedPack, setSelectedPack] = useState<CreditPackCode>('500');

  const invalidatePlan = async () => {
    await Promise.all([queryClient.invalidateQueries({ queryKey: ledgerPlanQueryKey(ledgerId) }), queryClient.invalidateQueries({ queryKey: PROFILE_QUERY_KEY })]);
  };

  const handleMutationError = (error: unknown, fallbackTitle: string) => {
    if (axios.isAxiosError(error) && error.response?.status === 401) return;
    const message = axios.isAxiosError(error) ? (error.response?.data as { message?: string } | undefined)?.message : undefined;
    void dialog.alert({ title: fallbackTitle, description: typeof message === 'string' ? message : '잠시 후 다시 시도해 주세요.' });
  };

  const startTrial = useMutation({
    mutationFn: async () => (await apiClient.post(`/ledgers/${ledgerId}/plan/trial`)).data,
    onSuccess: async () => {
      setTrialModalOpen(false);
      await invalidatePlan();
      void dialog.alert({ title: '플러스 무료 체험을 시작했어요', description: '참여 구성원 2명과 월간 1,500C가 바로 적용됐어요.' });
    },
    onError: (error) => handleMutationError(error, '무료 체험을 시작하지 못했어요')
  });

  const changePlan = useMutation({
    mutationFn: async (payload: { targetPlan: PlanCode; retainMemberId?: string | null }) =>
      (await apiClient.post<{ ok: boolean; mode: 'immediate' | 'scheduled'; effectiveDate?: string }>(`/ledgers/${ledgerId}/plan/change`, payload)).data,
    onSuccess: async (result, variables) => {
      await invalidatePlan();
      setPlanModalOpen(false);
      const option = PLAN_OPTION_MAP[variables.targetPlan];
      if (result.mode === 'immediate') {
        void dialog.alert({
          title: `${option.name} 플랜으로 변경됐어요`,
          description: `정원 ${option.seats}명과 월간 AI 크레딧 ${option.credits.toLocaleString()}C가 바로 적용됐어요.`
        });
      } else {
        void dialog.alert({
          title: `${option.name} 플랜 전환을 예약했어요`,
          description: result.effectiveDate ? `${formatDateDots(result.effectiveDate)}에 ${option.name} 플랜으로 전환돼요.` : `다음 결제일에 ${option.name} 플랜이 적용돼요.`
        });
      }
    },
    onError: (error) => handleMutationError(error, '플랜을 변경하지 못했어요')
  });

  const updateKeepMember = useMutation({
    mutationFn: async (retainMemberId: string) => (await apiClient.patch(`/ledgers/${ledgerId}/plan/scheduled`, { retainMemberId })).data,
    onSuccess: async () => {
      await invalidatePlan();
      setKeepMemberModalOpen(false);
    },
    onError: (error) => handleMutationError(error, '유지할 구성원을 변경하지 못했어요')
  });

  const cancelScheduled = useMutation({
    mutationFn: async () => (await apiClient.delete(`/ledgers/${ledgerId}/plan/scheduled`)).data,
    onSuccess: async () => {
      await invalidatePlan();
    },
    onError: (error) => handleMutationError(error, '예약을 취소하지 못했어요')
  });

  const chargeCredits = useMutation({
    mutationFn: async (pack: CreditPackCode) => (await apiClient.post<{ ok: boolean; credits: number }>(`/ledgers/${ledgerId}/plan/credits/charge`, { pack })).data,
    onSuccess: async (result) => {
      await invalidatePlan();
      setChargeModalOpen(false);
      void dialog.alert({ title: '크레딧을 충전했어요', description: `${result.credits.toLocaleString()}C가 바로 추가됐어요.` });
    },
    onError: (error) => handleMutationError(error, '크레딧을 충전하지 못했어요')
  });

  const activeMembers = members.filter((member) => !member.pending);
  const nonOwnerParticipants = activeMembers.filter((member) => member.role !== '소유자');
  const keptMember = planQuery.data?.scheduledChange?.retainMemberId ? nonOwnerParticipants.find((member) => member.id === planQuery.data?.scheduledChange?.retainMemberId) : undefined;
  const confirmTrial = () => {
    setTrialModalOpen(true);
  };
  const openPlanModal = (defaultTarget?: PlanCode) => {
    const candidate = defaultTarget ?? 'plus';
    const initialTarget = isPlanDisabled(candidate) ? 'plus' : candidate;
    setSelectedPlan(initialTarget);
    setKeepMemberId(keptMember?.id ?? nonOwnerParticipants[0]?.id ?? '');
    setPlanModalOpen(true);
  };

  const openKeepMemberModal = () => {
    setDraftKeepMemberId(keptMember?.id ?? nonOwnerParticipants[0]?.id ?? '');
    setKeepMemberModalOpen(true);
  };

  useAssistantReview(isOwner && planQuery.data ? ledgerId : undefined, ['trial', 'planChange', 'planSchedule', 'planCancel', 'charge'], async ({ kind, value }) => {
    if (kind === 'trial') return confirmTrial();
    if (kind === 'charge') {
      if (BETA_FREE_MODE) return;
      const pack = CREDIT_PACK_OPTIONS.find((row) => row.code === value);
      if (pack) setSelectedPack(pack.code);
      return setChargeModalOpen(true);
    }
    if (kind === 'planSchedule') return openKeepMemberModal();
    if (kind === 'planCancel') {
      if (await dialog.confirm({ title: '플랜 전환 예약을 취소할까요?', confirmText: '예약 취소' })) cancelScheduled.mutate();
      return;
    }
    openPlanModal(value === 'free' || value === 'basic' || value === 'plus' || value === 'family' ? value : undefined);
  });

  if (planQuery.isPending) {
    return (
      <section className="rounded-xl border border-border bg-card p-4 sm:p-5" aria-label="플랜과 AI 사용량">
        <h2 className="text-base font-bold">플랜과 AI 사용량</h2>
        <p className="mt-3 text-xs text-muted-foreground">플랜과 크레딧 정보를 불러오는 중이에요.</p>
      </section>
    );
  }
  if (!planQuery.data) {
    return (
      <section className="rounded-xl border border-border bg-card p-4 sm:p-5" aria-label="플랜과 AI 사용량">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold">플랜과 AI 사용량</h2>
          <Button type="button" variant="outline" size="sm" onClick={() => void planQuery.refetch()}>
            다시 불러오기
          </Button>
        </div>
        <p className="mt-3 text-xs text-muted-foreground">플랜과 크레딧 정보를 불러오지 못했어요.</p>
      </section>
    );
  }

  const data = planQuery.data;
  const pendingMembers = members.filter((member) => member.pending);
  const usedSeats = activeMembers.length + pendingMembers.length;

  const currentOption = PLAN_OPTION_MAP[data.plan];
  const hasAiAccess = data.credits.totalAvailable > 0;
  const creditTracks = [
    {
      label: '무료(이벤트)',
      remaining: data.credits.eventRemaining,
      total: data.credits.eventGranted,
      ariaLabel: '무료 크레딧 잔여 비율',
      actionLabel: '상세',
      onAction: () => setEventDetailsOpen(true)
    },
    {
      label: '월간',
      hint: '결제일 초기화',
      remaining: data.credits.monthlyRemaining,
      total: data.credits.monthlyProvided,
      ariaLabel: '월간 크레딧 잔여 비율'
    },
    {
      label: '충전',
      hint: '유효기간 없음',
      remaining: data.credits.chargedRemaining,
      total: data.credits.totalCharged,
      ariaLabel: '충전 크레딧 잔여 비율'
    }
  ].filter((track) => track.total > 0);
  const aiStatusBadge = hasAiAccess ? { variant: 'positive' as const, label: '이용 가능' } : { variant: 'neutral' as const, label: '크레딧 없음' };

  const isSelectedCurrentPaid = selectedPlan === data.plan && data.status !== 'trial';
  const isSelectedUpgrade = PLAN_RANK[selectedPlan] > PLAN_RANK[data.plan] || (data.status === 'trial' && selectedPlan === 'plus');
  const needsKeepMember = selectedPlan === 'plus' && data.plan === 'family' && nonOwnerParticipants.length > 1;

  const submitPlanChange = () => {
    if (isSelectedCurrentPaid) {
      setPlanModalOpen(false);
      return;
    }
    if (needsKeepMember && !keepMemberId) {
      void dialog.alert({ title: '유지할 구성원을 선택해 주세요', description: '플러스 플랜은 소유자 외 1명까지만 참여할 수 있어요.' });
      return;
    }
    if (isSelectedUpgrade || !isSelectedCurrentPaid) {
      changePlan.mutate({ targetPlan: selectedPlan, ...(needsKeepMember ? { retainMemberId: keepMemberId } : {}) });
    }
  };

  return (
    <section className="rounded-xl border border-border bg-card p-4 sm:p-5" aria-label="플랜과 AI 사용량">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1">
          <h2 className="text-base font-bold">플랜과 AI 사용량</h2>
          <Popover>
            <PopoverTrigger asChild>
              <button
                type="button"
                aria-label="플랜과 AI 크레딧 안내"
                className="-my-1 inline-flex size-6 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              >
                <CircleHelp aria-hidden="true" className="size-3.5" />
              </button>
            </PopoverTrigger>
            <PopoverContent align="start" collisionPadding={16} className="w-[min(18rem,calc(100vw-2rem))] space-y-1.5 p-3 text-xs leading-relaxed text-foreground break-keep">
              <p>요금제와 AI 크레딧은 이 가계부 단위로 적용되며 참여 구성원이 함께 사용해요.</p>
              <p className="text-muted-foreground">만료일이 가까운 크레딧부터 사용하고, 유효기간이 없는 크레딧은 마지막에 사용해요.</p>
              <p className="text-muted-foreground">수동 입력과 카드 상품 AI 탐색은 크레딧 없이 무료로 이용할 수 있어요.</p>
            </PopoverContent>
          </Popover>
        </div>
      </div>

      <div className="mt-4 space-y-3">
        <NoticeBox variant="info">
          무료 플랜에서도 가계부·예산·지출·수입·카드 실적·자산 관리와 수동 입력, 카드 상품 AI 탐색을 횟수 제한 없이 계속 무료로 이용할 수 있어요.
        </NoticeBox>
        <div className="space-y-3 rounded-lg border border-border bg-background/60 p-3.5 sm:p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs text-muted-foreground">현재 플랜</p>
              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                <h3 className="text-lg font-bold tracking-tight">{currentOption.name} 플랜</h3>
                {data.status === 'trial' ? (
                  <Badge variant="wine" size="sm">
                    무료 체험 중
                  </Badge>
                ) : data.plan !== 'free' ? (
                  <Badge variant="wine" size="sm">
                    이용 중
                  </Badge>
                ) : (
                  <Badge variant="neutral" size="sm">
                    기본
                  </Badge>
                )}
              </div>
            </div>
            <p className="text-right tabular-nums">
              <span className="text-lg font-extrabold tracking-tight text-foreground">{currentOption.price}</span>
              <span className="ml-0.5 text-xs font-medium text-muted-foreground">/월</span>
            </p>
          </div>

          <div className="divide-y divide-border border-t border-border text-xs">
            <div className="space-y-1.5 py-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">참여 정원</span>
                <span className="font-semibold text-foreground tabular-nums">
                  {usedSeats} / {data.seatLimit}명
                </span>
              </div>
              <ProgressBar value={(usedSeats / data.seatLimit) * 100} variant={usedSeats > data.seatLimit ? 'over' : 'default'} aria-label="참여 정원 사용 비율" />
              <p className="text-[11px] text-muted-foreground tabular-nums">
                참여 {activeMembers.length}명{pendingMembers.length > 0 ? ` · 초대 중 ${pendingMembers.length}명` : ''}
              </p>
            </div>
            <div className="flex items-center justify-between gap-2 py-2.5">
              <span className="text-muted-foreground">월간 AI 크레딧 제공량</span>
              <span className="font-semibold text-foreground tabular-nums">{data.monthlyCreditQuota > 0 ? `${data.monthlyCreditQuota.toLocaleString()}C` : '미제공'}</span>
            </div>
            <div className="flex items-center justify-between gap-2 py-2.5">
              <span className="text-muted-foreground">카드 상품 AI 탐색</span>
              <Badge variant="positive" size="sm">
                무료
              </Badge>
            </div>
            {isOwner && data.trialPassStatus ? (
              <div className="flex items-center justify-between gap-2 py-2.5">
                <span className="text-muted-foreground">내 플러스 {data.trialMonths}개월 이용권</span>
                <span className="font-semibold">{{ available: '보유 중', used: '사용 완료', expired: '기간 만료', revoked: '회수' }[data.trialPassStatus]}</span>
              </div>
            ) : null}
            {data.plan !== 'free' && data.nextBillingDate ? (
              <div className="flex items-center justify-between gap-2 py-2.5">
                <span className="text-muted-foreground">{data.status === 'trial' ? '체험 종료일' : '다음 결제일'}</span>
                <span className="font-semibold text-foreground tabular-nums">
                  {data.status === 'trial' ? (data.trialEndsOn ? formatDateDots(data.trialEndsOn) : '확인 불가') : formatDateDots(data.nextBillingDate)}
                </span>
              </div>
            ) : null}
          </div>

          {data.scheduledChange ? (
            <NoticeBox variant="info">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold">
                    {PLAN_OPTION_MAP[data.scheduledChange.targetPlan].name} 플랜 전환 예약 중 ({formatDateDots(data.scheduledChange.effectiveDate)})
                  </p>
                  {data.scheduledChange.targetPlan === 'plus' && nonOwnerParticipants.length > 1 ? (
                    <p className="mt-0.5">유지할 구성원: {keptMember ? keptMember.name : '미지정 (소유자만 유지)'}</p>
                  ) : null}
                </div>
                {isOwner ? (
                  <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                    {data.scheduledChange.targetPlan === 'plus' && nonOwnerParticipants.length > 1 ? (
                      <Button type="button" size="sm" variant="outline" disabled={cancelScheduled.isPending} onClick={openKeepMemberModal}>
                        구성원 변경
                      </Button>
                    ) : null}
                    <Button type="button" size="sm" variant="outline" disabled={cancelScheduled.isPending} onClick={() => cancelScheduled.mutate()}>
                      예약 취소
                    </Button>
                  </div>
                ) : null}
              </div>
            </NoticeBox>
          ) : null}

          <div>
            {isOwner ? (
              <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:justify-end">
                {data.plan === 'free' && data.trialEligible && data.trialMonths ? (
                  <>
                    {data.trialPassExpiresAt ? (
                      <p className="w-full text-sm text-muted-foreground sm:text-right">이용권 사용 기한 {formatTrialPassDeadline(data.trialPassExpiresAt)}</p>
                    ) : null}
                    <Button type="button" size="lg" className="w-full sm:w-auto" disabled={startTrial.isPending} onClick={confirmTrial}>
                      <Sparkles aria-hidden="true" />
                      플러스 {data.trialMonths}개월 무료 체험
                    </Button>
                    <Button type="button" variant="outline" size="lg" className="w-full sm:w-auto" disabled={BETA_FREE_MODE} onClick={() => openPlanModal('plus')}>
                      플랜 업그레이드
                    </Button>
                  </>
                ) : data.plan === 'free' ? (
                  <Button type="button" size="lg" className="w-full sm:w-auto" disabled={BETA_FREE_MODE} onClick={() => openPlanModal('plus')}>
                    플랜 업그레이드
                  </Button>
                ) : (
                  <Button type="button" variant="outline" size="lg" className="w-full sm:w-auto" onClick={() => openPlanModal(data.plan)}>
                    플랜 변경
                  </Button>
                )}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">플랜 변경과 크레딧은 소유자만 관리할 수 있어요.</p>
            )}
          </div>
        </div>

        <div className="space-y-3 rounded-lg border border-border bg-background/60 p-3.5 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <h3 className="text-sm font-bold">AI 크레딧</h3>
                <Badge variant={aiStatusBadge.variant} size="sm">
                  {aiStatusBadge.label}
                </Badge>
                <span className="text-xs text-muted-foreground">구성원 공동 사용</span>
              </div>
              <p className="mt-1 text-xl font-extrabold tracking-tight text-foreground tabular-nums">잔여 {data.credits.totalAvailable.toLocaleString()}C</p>
            </div>
            {!BETA_FREE_MODE && data.plan !== 'free' && isOwner ? (
              <Button type="button" variant="outline" size="sm" onClick={() => setChargeModalOpen(true)}>
                크레딧 충전
              </Button>
            ) : null}
          </div>

          {creditTracks.length > 0 ? (
            <div className="space-y-3 border-t border-border pt-3">
              {creditTracks.map((track, index) => (
                <CreditTrack key={track.label} order={creditTracks.length > 1 ? index + 1 : undefined} {...track} />
              ))}
              {creditTracks.length > 1 ? <p className="text-xs text-muted-foreground break-keep">유효기간이 짧게 남은 크레딧부터 자동으로 사용돼요.</p> : null}
            </div>
          ) : (
            <p className="border-t border-border pt-2.5 text-xs leading-relaxed text-muted-foreground break-keep">
              사용 가능한 크레딧이 없어요. {data.trialEligible ? '플러스 무료 체험이나 플랜 업그레이드로 월간 AI 크레딧을 이용할 수 있어요.' : '플랜과 크레딧 충전 조건을 확인해 주세요.'}
            </p>
          )}
        </div>
      </div>

      <EventCreditsDialog open={eventDetailsOpen} onOpenChange={setEventDetailsOpen} credits={data.credits} />
      {data.trialMonths ? (
        <PlusTrialModal
          variant="confirm"
          open={trialModalOpen}
          durationMonths={data.trialMonths}
          confirming={startTrial.isPending}
          onClose={() => setTrialModalOpen(false)}
          onConfirm={() => startTrial.mutate()}
        />
      ) : null}

      <PlanChangeDialog
        open={planModalOpen}
        ledgerId={ledgerId}
        onOpenChange={setPlanModalOpen}
        data={data}
        selectedPlan={selectedPlan}
        onSelectPlan={setSelectedPlan}
        keepMemberId={keepMemberId}
        onSelectKeepMember={setKeepMemberId}
        nonOwnerParticipants={nonOwnerParticipants}
        pendingMembersCount={pendingMembers.length}
        isPending={changePlan.isPending}
        onSubmit={submitPlanChange}
      />
      <KeepMemberDialog
        open={keepMemberModalOpen}
        ledgerId={ledgerId}
        onOpenChange={setKeepMemberModalOpen}
        draftKeepMemberId={draftKeepMemberId}
        onChangeDraft={setDraftKeepMemberId}
        nonOwnerParticipants={nonOwnerParticipants}
        isPending={updateKeepMember.isPending}
        onSave={() => updateKeepMember.mutate(draftKeepMemberId)}
      />
      <CreditChargeDialog
        open={chargeModalOpen}
        onOpenChange={setChargeModalOpen}
        selectedPack={selectedPack}
        onSelectPack={setSelectedPack}
        isPending={chargeCredits.isPending}
        onSubmit={() => chargeCredits.mutate(selectedPack)}
      />
    </section>
  );
};
