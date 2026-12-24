'use client';

import { dialog } from '@repo/ui-composition';
import { Badge, Button, cn } from '@repo/ui-core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { ArrowLeft, ArrowRight, Check, Loader2, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState, type ReactNode } from 'react';

import { useOnboardingDraft, useOnboardingDraftStore } from '../model/useOnboardingDraftStore';

import { findAvailableSignupPass, formatSignupPassExpiryDate, PlusTrialModal } from '@/features/ledger-plan';
import { parseProfileAvatarColor } from '@/features/personal-profile';
import { apiClient } from '@/shared/api';
import { trackEvent } from '@/shared/lib';
import type { AuthMeResponseDto, CreateOnboardingRequest, OnboardingResponseDto, OnboardingTaxProfileResponseDto, ProfileSettingsDto } from '@/shared/types';
import { BrandSymbol, BrandWordmark } from '@/shared/ui';

const ONBOARDING_STEPS = [
  {
    key: 'basic',
    href: '/onboarding/basic',
    label: '기본 정보',
    title: '가계부 기본 정보를 설정해요',
    description: '가계부 이름과 아이콘을 정하고, 세무정보 기록 여부를 선택해 주세요.'
  },
  {
    key: 'members',
    href: '/onboarding/members',
    label: '구성원',
    title: '가계부에 기록할 구성원을 설정해요',
    description: '본인 정보를 확인하고, 필요하면 미참여 구성원을 추가해 주세요.'
  },
  {
    key: 'living-account',
    href: '/onboarding/assets',
    label: '생활비 계좌',
    title: '생활비로 쓸 계좌나 현금을 등록해요',
    description: '생활비로 사용하는 계좌나 현금을 1개 이상 등록하면 바로 시작할 수 있어요. 카드·고정 내역·예산은 시작 후 가이드에서 차근차근 설정해요.'
  }
] as const;

const OnboardingShellInner = ({ children }: { children: ReactNode }) => {
  const pathname = usePathname();
  const router = useRouter();
  const queryClient = useQueryClient();
  const searchParams = useSearchParams();
  const { ledgerName, taxEnabled, canProceedBasic, canProceedMembers, hasLivingAsset, resetDraft } = useOnboardingDraft();
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [hydrated, setHydrated] = useState(false);
  const stepIndex = Math.max(
    0,
    ONBOARDING_STEPS.findIndex((item) => pathname.startsWith(item.href))
  );
  const account = useQuery({
    queryKey: ['auth', 'me'],
    enabled: hydrated,
    staleTime: 60_000,
    retry: false,
    queryFn: async () => (await apiClient.get<AuthMeResponseDto>('/auth/me')).data
  });
  const taxProfile = useQuery({
    queryKey: ['profile', 'tax'],
    enabled: hydrated && taxEnabled && stepIndex > 0,
    staleTime: 0,
    refetchOnMount: 'always',
    retry: false,
    queryFn: async () => (await apiClient.get<OnboardingTaxProfileResponseDto>('/profile/tax')).data
  });
  const ledgerProfile = useQuery({
    queryKey: ['profile'],
    enabled: hydrated,
    staleTime: Infinity,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
    queryFn: async () => (await apiClient.get<ProfileSettingsDto>('/profile')).data
  });

  useEffect(() => {
    if (axios.isAxiosError(account.error) && (account.error.response?.status ?? 0) >= 500) {
      void dialog.alert({ title: '계정 정보를 불러오지 못했어요', description: '페이지를 새로고침해 다시 시도해 주세요.' });
    }
  }, [account.error]);

  useEffect(() => {
    if (axios.isAxiosError(taxProfile.error) && (taxProfile.error.response?.status ?? 0) >= 500) {
      void dialog.alert({ title: '세무 설정을 불러오지 못했어요', description: '페이지를 새로고침해 다시 시도해 주세요.' });
    }
  }, [taxProfile.error]);

  useEffect(() => {
    if (!account.isSuccess || account.isFetching) return;
    useOnboardingDraftStore.getState().setAccountProfile({ name: account.data.displayName, email: account.data.email });
  }, [account.data, account.isFetching, account.isSuccess]);

  useEffect(() => {
    if (!ledgerProfile.isSuccess || ledgerProfile.isFetching) return;
    useOnboardingDraftStore.getState().setAccountProfile({
      avatarColor: parseProfileAvatarColor(ledgerProfile.data.avatarColor),
      avatarSrc: ledgerProfile.data.avatarSrc ?? null
    });
  }, [ledgerProfile.data, ledgerProfile.isFetching, ledgerProfile.isSuccess]);

  useEffect(() => {
    void Promise.resolve(useOnboardingDraftStore.persist.rehydrate()).then(() => setHydrated(true));
  }, []);

  useEffect(() => {
    if (stepIndex === 0 || !taxEnabled || !taxProfile.isSuccess || taxProfile.isFetching) return;
    const profile = taxProfile.data.profile;
    if (!profile) return;
    const draft = useOnboardingDraftStore.getState();
    if (!draft.taxProfilesByKey.me) draft.setTaxProfilesByKey((previous) => ({ ...previous, me: profile }));
  }, [stepIndex, taxEnabled, taxProfile.data, taxProfile.isFetching, taxProfile.isSuccess]);

  const currentStep = ONBOARDING_STEPS[stepIndex] ?? ONBOARDING_STEPS[0];
  const isLastStep = stepIndex === ONBOARDING_STEPS.length - 1;
  const isAddingFromExistingLedger = searchParams.get('entry') === 'add';
  const showHeaderBack = stepIndex > 0 || isAddingFromExistingLedger;
  const [dismissedPassId, setDismissedPassId] = useState<string | null>(null);
  const availablePass = findAvailableSignupPass(ledgerProfile.data?.passes);
  const availablePassExpiry = availablePass?.expiresAt ? formatSignupPassExpiryDate(availablePass.expiresAt) : null;
  const passModalOpen = Boolean(
    hydrated &&
      stepIndex === 0 &&
      account.isSuccess &&
      account.data.termsAccepted !== false &&
      availablePass &&
      !saving &&
      dismissedPassId !== availablePass.id
  );
  const closePassModal = () => {
    if (!availablePass) return;
    setDismissedPassId(availablePass.id);
  };

  const profileReady = stepIndex === 0 || !taxEnabled || (hydrated && taxProfile.isSuccess && !taxProfile.isFetching);
  const canProceedCurrentStep = profileReady && (stepIndex === 0 ? canProceedBasic : stepIndex === 1 ? canProceedMembers : hasLivingAsset);

  const handlePrev = () => {
    if (stepIndex > 0) {
      const prevStep = ONBOARDING_STEPS[stepIndex - 1];
      if (prevStep) router.push(prevStep.href);
      return;
    }
    if (isAddingFromExistingLedger) {
      router.back();
    }
  };

  const handleFinish = async () => {
    const trimmed = ledgerName.trim();
    if (!trimmed || !hasLivingAsset || savingRef.current) return;
    const draft = useOnboardingDraftStore.getState();
    if (draft.members.some((member) => member.id !== 'me')) {
      await dialog.alert({ title: '이전 초대 정보를 확인해 주세요', description: '구성원 단계에서 이전에 작성한 초대 정보를 정리한 후 가계부를 시작해 주세요.' });
      return;
    }
    if (draft.livingAssets.some((asset) => asset.balance === null)) {
      await dialog.alert({ title: '자산 잔액을 확인해 주세요', description: '이전에 잔액 없이 추가한 자산을 삭제하고 잔액을 입력해 다시 추가해 주세요.' });
      return;
    }
    if (draft.livingAssets.some((asset) => !draft.members.some((member) => member.id === asset.ownerMemberId) && !draft.outsiders.some((member) => member.id === asset.ownerMemberId))) {
      await dialog.alert({ title: '자산 소유자를 확인해 주세요', description: '소유자가 확인되지 않은 자산을 삭제하고 다시 추가해 주세요.' });
      return;
    }
    const ledgerId = draft.ledgerId ?? crypto.randomUUID();
    if (!draft.ledgerId) draft.setLedgerId(ledgerId);
    const request: CreateOnboardingRequest = {
      ledgerId,
      name: trimmed,
      icon: draft.iconKey,
      taxEnabled: draft.taxEnabled,
      ...(draft.taxEnabled && draft.taxProfilesByKey.me ? { ownerTaxProfile: draft.taxProfilesByKey.me } : {}),
      invitees: [],
      outsiders: draft.outsiders.map((person) => ({
        id: person.id,
        name: person.name,
        ...(draft.taxEnabled && draft.taxProfilesByKey[`outsider:${person.id}`] ? { taxProfile: draft.taxProfilesByKey[`outsider:${person.id}`] } : {})
      })),
      assets: draft.livingAssets.map((asset) => ({
        kind: asset.kind === '현금' ? 'cash' : 'bank_account',
        name: asset.name,
        institution: asset.institution,
        memo: asset.memo,
        balance: asset.balance ?? 0,
        ownerId: asset.ownerMemberId
      }))
    };
    savingRef.current = true;
    setSaving(true);
    try {
      await apiClient.post<OnboardingResponseDto>('/onboarding', request, { errorNotice: 'handled' });
      trackEvent('onboarding_step_complete', { step: currentStep.key, step_index: stepIndex + 1 });
      trackEvent('onboarding_complete', {
        tax_enabled: draft.taxEnabled,
        asset_count: draft.livingAssets.length,
        outsider_count: draft.outsiders.length
      });
      void queryClient.invalidateQueries({ queryKey: ['profile'] });
      resetDraft();
      const availablePass = findAvailableSignupPass(ledgerProfile.data?.passes);
      const finishDescription = availablePass
        ? `플러스 ${availablePass.durationMonths}개월 무료 체험 이용권이 발급됐어요.${availablePass.expiresAt ? ` ${formatSignupPassExpiryDate(availablePass.expiresAt)}까지` : ''} 가계부 설정에서 사용할 수 있어요.`
        : '이제 미리온돈과 함께 자산을 체계적으로 관리해 보세요!';
      await dialog.alert({
        title: `'${trimmed}' 준비를 마쳤어요`,
        description: finishDescription
      });
      router.push('/settlement/monthly');
    } catch (error) {
      if (axios.isAxiosError(error) && error.response?.status === 401) return;
      await dialog.alert({
        title: '가계부를 만들지 못했어요',
        description: '입력한 정보를 확인하고 다시 시도해 주세요.'
      });
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const handleNext = () => {
    if (!canProceedCurrentStep) return;
    if (isLastStep) {
      void handleFinish();
      return;
    }
    const nextStep = ONBOARDING_STEPS[stepIndex + 1];
    if (nextStep) {
      trackEvent('onboarding_step_complete', { step: currentStep.key, step_index: stepIndex + 1 });
      router.push(nextStep.href);
    }
  };

  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground">
      {/* 상단 고정 헤더 + 3단계 스테퍼 */}
      <header inert={saving} className="sticky top-0 z-20 border-b border-border bg-card/95 backdrop-blur-sm">
        <div className="mx-auto w-full max-w-3xl px-4 py-3 sm:px-6">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              {showHeaderBack ? (
                <button
                  type="button"
                  aria-label={stepIndex === 0 ? '뒤로가기' : '이전 단계'}
                  onClick={handlePrev}
                  className="-ml-1.5 inline-flex size-9 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
                >
                  <ArrowLeft aria-hidden="true" className="size-4.5" />
                </button>
              ) : null}
              <BrandSymbol className="size-7 shrink-0" />
              <BrandWordmark size="md" />
              <Badge variant="wine" className="ml-1">
                초기 설정
              </Badge>
            </div>

            <span className="text-xs font-bold text-primary tabular-nums">
              {stepIndex + 1} / {ONBOARDING_STEPS.length}
            </span>
          </div>

          {/* 모바일 프로그레스 바 */}
          <div className="mt-2.5 md:hidden">
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full bg-primary transition-all duration-300" style={{ width: `${((stepIndex + 1) / ONBOARDING_STEPS.length) * 100}%` }} />
            </div>
            <p className="mt-1.5 text-[11px] font-bold text-primary">
              {stepIndex + 1}단계 · {currentStep.label}
            </p>
          </div>

          {/* 태블릿·PC 3단계 가로 스테퍼 */}
          <ol aria-label="온보딩 진행 단계" className="mt-3 hidden grid-cols-3 gap-2 md:grid">
            {ONBOARDING_STEPS.map((item, index) => {
              const isCurrent = index === stepIndex;
              const isCompleted = index < stepIndex;
              const canJump = index < stepIndex || (index > 0 && canProceedBasic && (index <= 1 || canProceedMembers));
              const stepBadge = (
                <>
                  <span
                    className={cn(
                      'grid size-5 shrink-0 place-items-center rounded-full text-[11px] tabular-nums',
                      isCurrent ? 'bg-primary text-primary-foreground' : isCompleted ? 'bg-primary-tint text-primary' : 'bg-muted text-muted-foreground'
                    )}
                  >
                    {isCompleted ? <Check aria-hidden="true" className="size-3" /> : index + 1}
                  </span>
                  <span className="truncate">{item.label}</span>
                </>
              );
              const linkClass = cn(
                'flex w-full items-center gap-2 border-t-2 pt-2 text-left text-xs font-bold transition-colors',
                isCurrent
                  ? 'border-primary text-primary'
                  : isCompleted
                    ? 'cursor-pointer border-primary/60 text-foreground hover:text-primary'
                    : canJump
                      ? 'cursor-pointer border-border text-muted-foreground hover:border-border-strong hover:text-foreground'
                      : 'border-border text-muted-foreground/60'
              );

              return (
                <li key={item.key} aria-current={isCurrent ? 'step' : undefined}>
                  {canJump && !isCurrent ? (
                    <Link href={item.href} className={linkClass}>
                      {stepBadge}
                    </Link>
                  ) : (
                    <span className={linkClass}>{stepBadge}</span>
                  )}
                </li>
              );
            })}
          </ol>
        </div>
      </header>

      {/* 단계 본문 */}
      <main inert={saving} aria-busy={saving} className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-5 px-4 py-6 pb-28 sm:px-6 sm:py-8 sm:pb-28">
        {availablePass ? (
          <section
            role="region"
            aria-label="무료 체험 이용권 안내"
            className="flex items-start gap-3.5 rounded-2xl border-2 border-primary/35 bg-primary-tint/90 p-4 shadow-sm sm:items-center sm:p-5"
          >
            <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm sm:size-11">
              <Sparkles aria-hidden="true" className="size-5" />
            </span>
            <div className="min-w-0 flex-1 space-y-1">
              <p className="text-sm leading-snug font-extrabold text-foreground break-keep sm:text-base">
                플러스 {availablePass.durationMonths}개월 무료 체험 이용권이 있어요
              </p>
              <p className="text-xs leading-relaxed text-foreground/85 break-keep sm:text-sm">
                <strong className="font-extrabold text-primary">가계부 설정 → 플랜</strong>에서 바로 사용할 수 있어요.
              </p>
            </div>
          </section>
        ) : null}

        <div className="space-y-1">
          <h1 className="text-lg font-extrabold tracking-tight text-foreground break-keep sm:text-xl">{currentStep.title}</h1>
          <p className="text-xs leading-relaxed text-muted-foreground break-keep sm:text-sm">{currentStep.description}</p>
        </div>

        {children}
      </main>

      {/* 하단 고정 액션 바 */}
      <footer className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-card/95 backdrop-blur-sm">
        <div className="mx-auto flex w-full max-w-3xl items-center justify-end px-4 py-3 sm:px-6">
          <Button type="button" variant="primary" size="lg" className="min-h-11 w-full sm:w-auto sm:min-w-36" disabled={!canProceedCurrentStep || saving} onClick={handleNext}>
            {isLastStep ? '가계부 시작하기' : '다음'}
            {saving ? <Loader2 aria-hidden="true" className="size-4 animate-spin" /> : null}
            {!isLastStep ? <ArrowRight aria-hidden="true" className="size-4" /> : null}
          </Button>
        </div>
      </footer>

      {availablePass ? (
        <PlusTrialModal
          variant="onboarding"
          open={passModalOpen}
          durationMonths={availablePass.durationMonths}
          expiryText={availablePassExpiry}
          onClose={closePassModal}
        />
      ) : null}
    </div>
  );
};

export const OnboardingShell = ({ children }: { children: ReactNode }) => (
  <Suspense fallback={<div className="min-h-dvh bg-background" />}>
    <OnboardingShellInner>{children}</OnboardingShellInner>
  </Suspense>
);
