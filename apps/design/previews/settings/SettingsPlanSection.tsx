'use client';

import { ResponsiveOverlay, ResponsiveOverlayBody, ResponsiveOverlayContent, ResponsiveOverlayFooter, ResponsiveOverlayHeader, ResponsiveOverlayTitle, dialog } from '@repo/ui-composition';
import {
  Badge,
  Button,
  Checkbox,
  Input,
  NoticeBox,
  Popover,
  PopoverContent,
  PopoverTrigger,
  ProgressBar,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  cn
} from '@repo/ui-core';
import { Check, ChevronRight, CircleHelp, CreditCard, Sparkles } from 'lucide-react';
import { useState } from 'react';

import { type SettingsMember } from '@/previews/settings/settings-store';
import { openAiChat } from '@/shared/AiChatPanel';
import {
  applyDesignPlanChange,
  availableDesignEventCredits,
  availableDesignTotalCredits,
  canStartDesignTrial,
  designSignupPass,
  designPassStatus,
  isDesignEventCreditActive,
  isPlanUpgrade,
  PLAN_LIMITS,
  PLAN_MONTHLY_CREDITS,
  startDesignTrial,
  updateDesignPlan,
  useDesignPlan,
  type DesignPaymentMethod,
  type DesignPlan
} from '@/shared/design-plan';

const PLAN_OPTIONS = [
  { name: '무료', price: '0원', numericPrice: 0, credits: PLAN_MONTHLY_CREDITS.무료, seats: PLAN_LIMITS.무료, summary: '혼자 쓰는 기본 가계부 · 크레딧 미제공' },
  { name: '베이직', price: '2,900원', numericPrice: 2900, credits: PLAN_MONTHLY_CREDITS.베이직, seats: PLAN_LIMITS.베이직, summary: '1인 전용 · 월 500C · 크레딧 충전 가능' },
  { name: '플러스', price: '5,900원', numericPrice: 5900, credits: PLAN_MONTHLY_CREDITS.플러스, seats: PLAN_LIMITS.플러스, summary: '2인 함께 쓰기 · 월 1,500C' },
  { name: '패밀리', price: '9,900원', numericPrice: 9900, credits: PLAN_MONTHLY_CREDITS.패밀리, seats: PLAN_LIMITS.패밀리, summary: '최대 5인 · 월 3,500C' }
] as const satisfies readonly { name: DesignPlan; price: string; numericPrice: number; credits: number; seats: number; summary: string }[];

const PRESET_PAYMENT_METHODS: readonly DesignPaymentMethod[] = [
  { label: '신한카드 Mr.Life', last4: '4821' },
  { label: 'KB국민 노리2 체크', last4: '9034' },
  { label: '현대카드 M', last4: '1572' }
];

type CreditTrackProps = {
  order?: number;
  label: string;
  hint?: string;
  remaining: number;
  total: number;
  ariaLabel: string;
  actionLabel?: string;
  onAction?: () => void;
};

const CreditTrack = ({ order, label, hint, remaining, total, ariaLabel, actionLabel, onAction }: CreditTrackProps) => {
  const percent = total > 0 ? (remaining / total) * 100 : 0;

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="text-xs font-semibold text-foreground">
            {order != null ? <span className="mr-1 text-muted-foreground tabular-nums">{order}.</span> : null}
            {label}
          </span>
          {hint ? <span className="text-[11px] text-muted-foreground">{hint}</span> : null}
          {actionLabel && onAction ? (
            <button
              type="button"
              onClick={onAction}
              className="-my-1.5 inline-flex min-h-8 cursor-pointer items-center gap-0.5 rounded px-1.5 py-1 text-xs font-semibold text-primary transition-colors hover:bg-primary-tint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
            >
              <span>{actionLabel}</span>
              <ChevronRight aria-hidden="true" className="size-3.5" />
            </button>
          ) : null}
        </div>
        <span className="ml-auto shrink-0 text-right text-xs tabular-nums">
          <strong className="font-semibold text-foreground">잔여 {remaining.toLocaleString()}C</strong>
          <span className="text-muted-foreground"> / {total.toLocaleString()}C</span>
        </span>
      </div>
      <ProgressBar value={percent} aria-label={ariaLabel} />
    </div>
  );
};

export const SettingsPlanSection = ({ ledgerId, members, isOwner }: { ledgerId: string; members: SettingsMember[]; isOwner: boolean }) => {
  const state = useDesignPlan(ledgerId);
  const [eventDetailsOpen, setEventDetailsOpen] = useState(false);
  const [planModalOpen, setPlanModalOpen] = useState(false);
  const [selectedPlan, setSelectedPlan] = useState<DesignPlan>(state.plan);
  const [keepMemberId, setKeepMemberId] = useState<string>('');
  const [keepMemberModalOpen, setKeepMemberModalOpen] = useState(false);
  const [draftKeepMemberId, setDraftKeepMemberId] = useState<string>('');
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [cardLabel, setCardLabel] = useState('');
  const [cardLast4, setCardLast4] = useState('');
  const [cardLabelInvalid, setCardLabelInvalid] = useState(false);
  const [cardLast4Invalid, setCardLast4Invalid] = useState(false);
  const [billingAgreed, setBillingAgreed] = useState(true);

  const activeMembers = members.filter((member) => !member.pending);
  const pendingMembers = members.filter((member) => member.pending);
  const nonOwnerParticipants = activeMembers.filter((member) => member.role !== '소유자');
  const keptMember = state.keepMemberId ? nonOwnerParticipants.find((member) => member.id === state.keepMemberId) : undefined;
  const seatLimit = PLAN_LIMITS[state.plan];
  const usedSeats = activeMembers.length + pendingMembers.length;

  const plan = PLAN_OPTIONS.find((option) => option.name === state.plan) ?? PLAN_OPTIONS[0];
  const eventCredits = availableDesignEventCredits(state);
  const activeEventGranted = state.eventCredits.filter(isDesignEventCreditActive).reduce((sum, credit) => sum + credit.issued, 0);
  const totalCredits = availableDesignTotalCredits(state);
  const hasAiAccess = totalCredits > 0;
  const creditTracks = [
    {
      label: '무료(이벤트)',
      remaining: eventCredits,
      total: activeEventGranted,
      ariaLabel: '무료 크레딧 잔여 비율',
      actionLabel: '상세',
      onAction: () => setEventDetailsOpen(true)
    },
    {
      label: '월간',
      hint: '결제일 초기화',
      remaining: state.monthlyCredits,
      total: plan.credits,
      ariaLabel: '월간 크레딧 잔여 비율'
    },
    {
      label: '충전',
      hint: '유효기간 없음',
      remaining: state.chargedCredits,
      total: state.totalChargedCredits,
      ariaLabel: '충전 크레딧 잔여 비율'
    }
  ].filter((track) => track.total > 0);
  const canTryBasic = isOwner && state.plan === '무료' && canStartDesignTrial(ledgerId);
  const showBillingInfo = state.plan !== '무료' || Boolean(state.paymentMethod) || Boolean(state.nextBillingDate);

  const aiStatusBadge = hasAiAccess ? { variant: 'positive' as const, label: '이용 가능' } : { variant: 'neutral' as const, label: '크레딧 없음' };

  const openPlanModal = (defaultTarget?: DesignPlan) => {
    const initialTarget = defaultTarget ?? (state.plan === '무료' ? '베이직' : state.plan);
    setSelectedPlan(initialTarget);
    setKeepMemberId(keptMember?.id ?? nonOwnerParticipants[0]?.id ?? '');
    setPlanModalOpen(true);
  };

  const openKeepMemberModal = () => {
    setDraftKeepMemberId(keptMember?.id ?? nonOwnerParticipants[0]?.id ?? '');
    setKeepMemberModalOpen(true);
  };

  const saveKeepMember = () => {
    if (!draftKeepMemberId) {
      void dialog.alert({ title: '유지할 구성원을 선택해 주세요', description: '플러스 플랜은 소유자 외 1명까지만 참여할 수 있어요.' });
      return;
    }
    updateDesignPlan(ledgerId, { keepMemberId: draftKeepMemberId });
    setKeepMemberModalOpen(false);
  };

  const openPaymentModal = () => {
    const fallback = state.paymentMethod ?? PRESET_PAYMENT_METHODS[0];
    setCardLabel(fallback?.label ?? '');
    setCardLast4(fallback?.last4 ?? '');
    setCardLabelInvalid(false);
    setCardLast4Invalid(false);
    setBillingAgreed(true);
    setPaymentModalOpen(true);
  };

  const savePaymentMethod = () => {
    const trimmedLabel = cardLabel.trim();
    const trimmedLast4 = cardLast4.trim();
    const labelBad = !trimmedLabel;
    const last4Bad = !/^\d{4}$/.test(trimmedLast4);
    setCardLabelInvalid(labelBad);
    setCardLast4Invalid(last4Bad);
    if (labelBad || last4Bad) {
      void dialog.alert({ title: '카드 정보를 확인해 주세요', description: '카드명과 카드번호 끝 4자리 숫자를 입력해 주세요.' });
      return;
    }
    if (!billingAgreed) {
      void dialog.alert({ title: '정기결제 동의가 필요해요', description: '월간 자동 결제 안내를 확인하고 동의해 주세요.' });
      return;
    }
    updateDesignPlan(ledgerId, { paymentMethod: { label: trimmedLabel, last4: trimmedLast4 } });
    setPaymentModalOpen(false);
  };

  const selectedPlanOption = PLAN_OPTIONS.find((option) => option.name === selectedPlan) ?? PLAN_OPTIONS[0];
  const isSelectedUpgrade = isPlanUpgrade(state.plan, selectedPlan) || (state.trial && selectedPlan === '플러스');
  const isSelectedCurrentPaid = selectedPlan === state.plan && !state.trial;
  const isSelectedDowngrade = !isSelectedCurrentPaid && !isSelectedUpgrade;
  const needsKeepMember = selectedPlan === '플러스' && state.plan === '패밀리' && nonOwnerParticipants.length > 1;
  const pendingKeepClear = isSelectedDowngrade && nonOwnerParticipants.length + pendingMembers.length > selectedPlanOption.seats - 1;

  const confirmPlanChange = () => {
    if (isSelectedCurrentPaid) {
      setPlanModalOpen(false);
      return;
    }
    if (isSelectedUpgrade && !state.paymentMethod) {
      setPlanModalOpen(false);
      openPaymentModal();
      void dialog.alert({ title: '정기결제 카드를 먼저 등록해 주세요', description: '유료 플랜을 이용하려면 정기결제 카드 등록이 필요해요.' });
      return;
    }
    if (needsKeepMember && !keepMemberId) {
      void dialog.alert({ title: '유지할 구성원을 선택해 주세요', description: '플러스 플랜은 소유자 외 1명까지만 참여할 수 있어요.' });
      return;
    }
    applyDesignPlanChange(ledgerId, selectedPlan, { keepMemberId: needsKeepMember ? keepMemberId : null });
    setPlanModalOpen(false);
    void dialog.alert({
      title: isSelectedUpgrade ? `${selectedPlan} 플랜으로 변경됐어요` : `${selectedPlan} 플랜 전환을 예약했어요`,
      description: isSelectedUpgrade
        ? `정원 ${selectedPlanOption.seats}명과 월간 AI 크레딧 ${selectedPlanOption.credits.toLocaleString()}C가 바로 적용됐어요.`
        : state.nextBillingDate
          ? `${state.nextBillingDate} 결제 주기 종료 후 다음 날부터 ${selectedPlan} 플랜이 적용돼요.`
          : `다음 결제일부터 ${selectedPlan} 플랜이 적용돼요.`
    });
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
        {hasAiAccess ? (
          <Button type="button" variant="outline" size="sm" onClick={() => openAiChat()}>
            <Sparkles aria-hidden="true" className="text-primary" />
            AI 비서 꿀이
          </Button>
        ) : null}
      </div>

      <div className="mt-4 space-y-3">
        <div className="space-y-3 rounded-lg border border-border bg-background/60 p-3.5 sm:p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs text-muted-foreground">현재 플랜</p>
              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                <h3 className="text-lg font-bold tracking-tight">{state.plan} 플랜</h3>
                {state.trial ? (
                  <Badge variant="wine" size="sm">
                    무료 체험 중
                  </Badge>
                ) : state.plan !== '무료' ? (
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
              <span className="text-lg font-extrabold tracking-tight text-foreground">{plan.price}</span>
              <span className="ml-0.5 text-xs font-medium text-muted-foreground">/월</span>
            </p>
          </div>

          <div className="divide-y divide-border border-t border-border text-xs">
            <div className="space-y-1.5 py-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">참여 정원</span>
                <span className="font-semibold text-foreground tabular-nums">
                  {usedSeats} / {seatLimit}명
                </span>
              </div>
              <ProgressBar value={(usedSeats / seatLimit) * 100} variant={usedSeats > seatLimit ? 'over' : 'default'} aria-label="참여 정원 사용 비율" />
              <p className="text-[11px] text-muted-foreground tabular-nums">
                참여 {activeMembers.length}명{pendingMembers.length > 0 ? ` · 초대 중 ${pendingMembers.length}명` : ''}
              </p>
            </div>
            <div className="flex items-center justify-between gap-2 py-2.5">
              <span className="text-muted-foreground">월간 AI 크레딧 제공량</span>
              <span className="font-semibold text-foreground tabular-nums">{plan.credits > 0 ? `${plan.credits.toLocaleString()}C` : '미제공'}</span>
            </div>
            <div className="flex items-center justify-between gap-2 py-2.5">
              <span className="text-muted-foreground">카드 상품 AI 탐색</span>
              <Badge variant="positive" size="sm">
                무료
              </Badge>
            </div>
            {isOwner ? (
              <div className="flex items-center justify-between gap-2 py-2.5">
                <span className="text-muted-foreground">내 플러스 {designSignupPass.months}개월 체험권</span>
                <span className="font-semibold">{designPassStatus()}</span>
              </div>
            ) : null}
            {showBillingInfo ? (
              <div className="space-y-2 py-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">{state.trial ? '체험 종료일' : '다음 결제일'}</span>
                  <span className="font-semibold text-foreground tabular-nums">{state.nextBillingDate ?? '미정'}</span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                  <span className="text-muted-foreground">정기결제 카드</span>
                  <div className="ml-auto flex items-center gap-1.5">
                    {state.paymentMethod ? (
                      <span className="inline-flex items-center gap-1 font-semibold text-foreground tabular-nums">
                        <CreditCard aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
                        <span>
                          {state.paymentMethod.label} ({state.paymentMethod.last4})
                        </span>
                      </span>
                    ) : (
                      <Badge variant="warning" size="sm">
                        미등록
                      </Badge>
                    )}
                    {isOwner ? (
                      <button
                        type="button"
                        onClick={openPaymentModal}
                        className="-my-1 inline-flex min-h-7 cursor-pointer items-center rounded px-1.5 py-0.5 text-xs font-semibold text-primary transition-colors hover:bg-primary-tint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
                      >
                        {state.paymentMethod ? '변경' : '등록'}
                      </button>
                    ) : null}
                  </div>
                </div>
              </div>
            ) : null}
          </div>

          {state.plan !== '무료' && !state.paymentMethod && !state.scheduledPlan ? (
            <NoticeBox variant="warning">정기결제 카드가 등록되지 않았어요. 결제일 전까지 카드를 등록하지 않으면 다음 날 무료 플랜으로 전환돼요.</NoticeBox>
          ) : null}

          {state.scheduledPlan ? (
            <NoticeBox variant="info">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold">{state.scheduledPlan} 플랜 전환 예약 중</p>
                  {state.scheduledPlan === '플러스' && nonOwnerParticipants.length > 1 ? <p className="mt-0.5">유지할 구성원: {keptMember ? keptMember.name : '미지정 (소유자만 유지)'}</p> : null}
                </div>
                {isOwner ? (
                  <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                    {state.scheduledPlan === '플러스' && nonOwnerParticipants.length > 1 ? (
                      <Button type="button" size="sm" variant="outline" onClick={openKeepMemberModal}>
                        구성원 변경
                      </Button>
                    ) : null}
                    <Button type="button" size="sm" variant="outline" onClick={() => updateDesignPlan(ledgerId, { scheduledPlan: null, keepMemberId: null })}>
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
                {canTryBasic ? (
                  <>
                    {designSignupPass.expiresAt ? (
                      <p className="w-full text-sm text-muted-foreground sm:text-right">
                        이용권 사용 기한 {new Date(designSignupPass.expiresAt).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })} 전까지 (한국 시간)
                      </p>
                    ) : null}
                    <Button
                      type="button"
                      size="lg"
                      className="w-full sm:w-auto"
                      onClick={async () => {
                        if (
                          await dialog.confirm({
                            title: `플러스를 ${designSignupPass.months}개월 체험할까요?`,
                            description: '체험 기간에는 참여 구성원 2명과 월간 1,500C를 사용할 수 있어요.',
                            confirmText: '체험 시작'
                          })
                        )
                          startDesignTrial(ledgerId);
                      }}
                    >
                      <Sparkles aria-hidden="true" />
                      플러스 {designSignupPass.months}개월 무료 체험
                    </Button>
                    <Button type="button" variant="outline" size="lg" className="w-full sm:w-auto" onClick={() => openPlanModal('베이직')}>
                      플랜 업그레이드
                    </Button>
                  </>
                ) : state.plan === '무료' ? (
                  <Button type="button" size="lg" className="w-full sm:w-auto" onClick={() => openPlanModal('베이직')}>
                    플랜 업그레이드
                  </Button>
                ) : (
                  <Button type="button" variant="outline" size="lg" className="w-full sm:w-auto" onClick={() => openPlanModal(state.plan)}>
                    플랜 변경
                  </Button>
                )}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">플랜 변경과 결제수단·크레딧은 소유자만 관리할 수 있어요.</p>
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
              <p className="mt-1 text-xl font-extrabold tracking-tight text-foreground tabular-nums">잔여 {totalCredits.toLocaleString()}C</p>
            </div>
            {state.plan !== '무료' && isOwner ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  void dialog.alert({
                    title: '크레딧 충전',
                    description: '500C 2,500원 · 1,500C 6,900원. 충전 크레딧은 유효기간 없이 무료 전환 후에도 이 가계부에서 사용할 수 있어요.'
                  })
                }
              >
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
              사용 가능한 크레딧이 없어요. 플러스 무료 체험이나 플랜 업그레이드로 월간 AI 크레딧을 이용할 수 있어요.
            </p>
          )}
        </div>
      </div>

      {/* 무료 크레딧 상세 오버레이 */}
      <ResponsiveOverlay open={eventDetailsOpen} onOpenChange={setEventDetailsOpen}>
        <ResponsiveOverlayContent aria-describedby={undefined}>
          <ResponsiveOverlayHeader>
            <ResponsiveOverlayTitle>무료 크레딧 상세</ResponsiveOverlayTitle>
          </ResponsiveOverlayHeader>
          <ResponsiveOverlayBody sheetClassName="gap-3" dialogClassName="flex max-h-[calc(100dvh-11rem)] flex-col gap-3">
            <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-muted/35 px-3 py-2.5 text-xs">
              <span className="text-muted-foreground">사용 가능한 무료 크레딧</span>
              <strong className="text-sm font-bold text-primary tabular-nums">{eventCredits.toLocaleString()}C</strong>
            </div>
            <p className="text-xs text-muted-foreground">만료일이 빠른 크레딧부터 먼저 사용해요.</p>
            {state.eventCredits.length ? (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>지급 항목</TableHead>
                    <TableHead className="text-right">잔여 / 지급</TableHead>
                    <TableHead className="text-right">만료일</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {[...state.eventCredits]
                    .sort((a, b) => a.expiresAt.localeCompare(b.expiresAt))
                    .map((credit) => {
                      const expired = !isDesignEventCreditActive(credit);
                      return (
                        <TableRow key={credit.id} className={cn(expired && 'text-muted-foreground')}>
                          <TableCell className="font-medium">{credit.title}</TableCell>
                          <TableCell className="text-right whitespace-nowrap tabular-nums">
                            {(expired ? 0 : credit.remaining).toLocaleString()} / {credit.issued.toLocaleString()}C
                          </TableCell>
                          <TableCell className="text-right whitespace-nowrap tabular-nums">
                            <span className="inline-flex items-center justify-end gap-1.5">
                              <span>{credit.expiresAt.replaceAll('-', '.')}</span>
                              {expired ? (
                                <Badge variant="neutral" size="sm">
                                  만료
                                </Badge>
                              ) : null}
                            </span>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                </TableBody>
              </Table>
            ) : (
              <p className="rounded-lg border border-dashed border-border bg-muted/20 px-4 py-6 text-center text-xs text-muted-foreground">받은 무료 크레딧이 없어요.</p>
            )}
          </ResponsiveOverlayBody>
          <ResponsiveOverlayFooter>
            <Button type="button" variant="outline" onClick={() => setEventDetailsOpen(false)}>
              닫기
            </Button>
          </ResponsiveOverlayFooter>
        </ResponsiveOverlayContent>
      </ResponsiveOverlay>

      {/* 플랜 업그레이드 / 변경 오버레이 */}
      <ResponsiveOverlay open={planModalOpen} onOpenChange={setPlanModalOpen}>
        <ResponsiveOverlayContent aria-describedby={undefined}>
          <ResponsiveOverlayHeader>
            <ResponsiveOverlayTitle>{state.plan === '무료' ? '플랜 업그레이드' : '플랜 변경'}</ResponsiveOverlayTitle>
          </ResponsiveOverlayHeader>
          <ResponsiveOverlayBody sheetClassName="gap-3.5" dialogClassName="flex max-h-[calc(100dvh-11rem)] flex-col gap-3.5">
            <div className="space-y-2" role="radiogroup" aria-label="플랜 선택">
              {PLAN_OPTIONS.map((option) => {
                const isCurrent = option.name === state.plan;
                const isSelected = option.name === selectedPlan;
                return (
                  <button
                    key={option.name}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    onClick={() => setSelectedPlan(option.name)}
                    className={cn(
                      'flex w-full cursor-pointer items-center justify-between gap-3 rounded-lg border px-3.5 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30',
                      isSelected ? 'border-primary bg-primary-tint/70' : 'border-border bg-card hover:border-border-strong hover:bg-muted/35'
                    )}
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-bold text-foreground">{option.name}</span>
                        {isCurrent ? (
                          <Badge variant="neutral" size="sm">
                            현재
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

            {selectedPlan !== state.plan && isSelectedUpgrade ? (
              <div className="space-y-2 rounded-lg border border-border bg-muted/30 p-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">정기결제 카드</span>
                  {state.paymentMethod ? (
                    <span className="font-semibold text-foreground tabular-nums">
                      {state.paymentMethod.label} ({state.paymentMethod.last4})
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setPlanModalOpen(false);
                        openPaymentModal();
                      }}
                      className="cursor-pointer font-semibold text-primary underline-offset-2 hover:underline"
                    >
                      카드 등록하기
                    </button>
                  )}
                </div>
                <p className="leading-relaxed text-muted-foreground break-keep">
                  {state.plan === '무료' || (state.trial && selectedPlan === '플러스')
                    ? `결제 즉시 ${selectedPlan} 플랜 정원(${selectedPlanOption.seats}명)과 월간 ${selectedPlanOption.credits.toLocaleString()}C가 적용돼요.`
                    : state.trial
                      ? `남은 체험 기간의 ${selectedPlan} 일할 요금이 결제되고 다음 결제일부터 월 ${selectedPlanOption.price}이 청구돼요.`
                      : '남은 기간 차액을 일할 결제하고 월간 크레딧도 남은 기간 기준으로 즉시 교체돼요.'}
                </p>
              </div>
            ) : null}

            {needsKeepMember ? (
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground" htmlFor="plan-keep-member">
                  유지할 참여 구성원 (1명)
                </label>
                <Select value={keepMemberId} onValueChange={setKeepMemberId}>
                  <SelectTrigger id="plan-keep-member">
                    <SelectValue placeholder="구성원 선택" />
                  </SelectTrigger>
                  <SelectContent>
                    {nonOwnerParticipants.map((member) => (
                      <SelectItem key={member.id} value={member.id}>
                        {member.name} ({member.role})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : null}

            {isSelectedDowngrade ? (
              <NoticeBox variant="info">
                {pendingKeepClear
                  ? `결제 주기 종료 후 ${selectedPlan} 플랜으로 전환돼요. 대기 초대는 모두 취소되고 정원을 넘는 참여자는 미참여로 전환되며 기록은 보존돼요.`
                  : `다음 결제일부터 ${selectedPlan} 플랜으로 전환돼요.`}
              </NoticeBox>
            ) : null}
          </ResponsiveOverlayBody>
          <ResponsiveOverlayFooter>
            <Button type="button" variant="outline" onClick={() => setPlanModalOpen(false)}>
              닫기
            </Button>
            <Button type="button" disabled={isSelectedCurrentPaid} onClick={confirmPlanChange}>
              {isSelectedUpgrade ? '업그레이드' : isSelectedDowngrade ? '전환 예약' : '적용'}
            </Button>
          </ResponsiveOverlayFooter>
        </ResponsiveOverlayContent>
      </ResponsiveOverlay>

      {/* 유지할 구성원 변경 오버레이 */}
      <ResponsiveOverlay open={keepMemberModalOpen} onOpenChange={setKeepMemberModalOpen}>
        <ResponsiveOverlayContent aria-describedby={undefined}>
          <ResponsiveOverlayHeader>
            <ResponsiveOverlayTitle>유지할 구성원 변경</ResponsiveOverlayTitle>
          </ResponsiveOverlayHeader>
          <ResponsiveOverlayBody sheetClassName="gap-3.5" dialogClassName="flex max-h-[calc(100dvh-11rem)] flex-col gap-3.5">
            <p className="text-xs leading-relaxed text-muted-foreground break-keep">플러스 플랜은 소유자 포함 최대 2명까지 참여할 수 있어요. 전환 시 유지할 구성원 1명을 선택해 주세요.</p>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground" htmlFor="plan-keep-member-change">
                유지할 참여 구성원 (1명)
              </label>
              <Select value={draftKeepMemberId} onValueChange={setDraftKeepMemberId}>
                <SelectTrigger id="plan-keep-member-change">
                  <SelectValue placeholder="구성원 선택" />
                </SelectTrigger>
                <SelectContent>
                  {nonOwnerParticipants.map((member) => (
                    <SelectItem key={member.id} value={member.id}>
                      {member.name} ({member.role})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </ResponsiveOverlayBody>
          <ResponsiveOverlayFooter>
            <Button type="button" variant="outline" onClick={() => setKeepMemberModalOpen(false)}>
              취소
            </Button>
            <Button type="button" onClick={saveKeepMember}>
              저장
            </Button>
          </ResponsiveOverlayFooter>
        </ResponsiveOverlayContent>
      </ResponsiveOverlay>

      {/* 정기결제 카드 등록 / 변경 오버레이 */}
      <ResponsiveOverlay open={paymentModalOpen} onOpenChange={setPaymentModalOpen}>
        <ResponsiveOverlayContent aria-describedby={undefined}>
          <ResponsiveOverlayHeader>
            <ResponsiveOverlayTitle>{state.paymentMethod ? '정기결제 카드 변경' : '정기결제 카드 등록'}</ResponsiveOverlayTitle>
          </ResponsiveOverlayHeader>
          <ResponsiveOverlayBody sheetClassName="gap-3.5" dialogClassName="flex max-h-[calc(100dvh-11rem)] flex-col gap-3.5">
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-foreground">빠른 선택 (시안 예시)</p>
              <div className="flex flex-wrap gap-1.5">
                {PRESET_PAYMENT_METHODS.map((preset) => (
                  <Button
                    key={preset.last4}
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setCardLabel(preset.label);
                      setCardLast4(preset.last4);
                      setCardLabelInvalid(false);
                      setCardLast4Invalid(false);
                    }}
                  >
                    {preset.label} ({preset.last4})
                  </Button>
                ))}
              </div>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground" htmlFor="billing-card-label">
                카드명
              </label>
              <Input
                id="billing-card-label"
                placeholder="예: 신한카드 Mr.Life"
                value={cardLabel}
                invalid={cardLabelInvalid}
                maxLength={30}
                onChange={(event) => {
                  setCardLabel(event.target.value);
                  setCardLabelInvalid(false);
                }}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground" htmlFor="billing-card-last4">
                카드번호 끝 4자리
              </label>
              <Input
                id="billing-card-last4"
                inputMode="numeric"
                maxLength={4}
                placeholder="4자리 숫자"
                value={cardLast4}
                invalid={cardLast4Invalid}
                onChange={(event) => {
                  setCardLast4(event.target.value.replace(/\D/g, '').slice(0, 4));
                  setCardLast4Invalid(false);
                }}
              />
            </div>
            <Checkbox
              label="매월 정기결제에 동의합니다"
              description="소유권 이전 시 이 카드는 새 소유자에게 넘어가지 않아요."
              checked={billingAgreed}
              onCheckedChange={(checked) => setBillingAgreed(checked === true)}
            />
          </ResponsiveOverlayBody>
          <ResponsiveOverlayFooter>
            <Button type="button" variant="outline" onClick={() => setPaymentModalOpen(false)}>
              취소
            </Button>
            <Button type="button" onClick={savePaymentMethod}>
              저장
            </Button>
          </ResponsiveOverlayFooter>
        </ResponsiveOverlayContent>
      </ResponsiveOverlay>
    </section>
  );
};
