'use client';

import { dialog } from '@repo/ui-composition';
import { Badge, Button, cn } from '@repo/ui-core';
import { ArrowLeft, ArrowRight, Check } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, type ReactNode } from 'react';

import { useOnboardingDraft, useOnboardingDraftStore } from '../model/useOnboardingDraftStore';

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
    title: '함께 쓸 구성원을 초대해요',
    description: '혼자 쓰신다면 바로 넘어가도 돼요.'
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
  const searchParams = useSearchParams();
  const { ledgerName, canProceedBasic, canProceedMembers, hasLivingAsset, resetDraft } = useOnboardingDraft();

  useEffect(() => {
    void useOnboardingDraftStore.persist.rehydrate();
  }, []);

  const stepIndex = Math.max(
    0,
    ONBOARDING_STEPS.findIndex((item) => pathname.startsWith(item.href))
  );
  const currentStep = ONBOARDING_STEPS[stepIndex] ?? ONBOARDING_STEPS[0];
  const isLastStep = stepIndex === ONBOARDING_STEPS.length - 1;
  const isAddingFromExistingLedger = searchParams.get('entry') === 'add';
  const showHeaderBack = stepIndex > 0 || isAddingFromExistingLedger;

  const canProceedCurrentStep = stepIndex === 0 ? canProceedBasic : stepIndex === 1 ? canProceedMembers : hasLivingAsset;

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
    if (!trimmed || !hasLivingAsset) return;

    await dialog.alert({
      title: `'${trimmed}' 준비를 마쳤어요`,
      description: '이제 미리온돈과 함께 자산을 체계적으로 관리해 보세요!'
    });
    resetDraft();
    router.push('/');
  };

  const handleNext = () => {
    if (!canProceedCurrentStep) return;
    if (isLastStep) {
      void handleFinish();
      return;
    }
    const nextStep = ONBOARDING_STEPS[stepIndex + 1];
    if (nextStep) {
      router.push(nextStep.href);
    }
  };

  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground">
      {/* 상단 고정 헤더 + 3단계 스테퍼 */}
      <header className="sticky top-0 z-20 border-b border-border bg-card/95 backdrop-blur-sm">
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
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-5 px-4 py-6 pb-28 sm:px-6 sm:py-8 sm:pb-28">
        <div className="space-y-1">
          <h1 className="text-lg font-extrabold tracking-tight text-foreground break-keep sm:text-xl">{currentStep.title}</h1>
          <p className="text-xs leading-relaxed text-muted-foreground break-keep sm:text-sm">{currentStep.description}</p>
        </div>

        {children}
      </main>

      {/* 하단 고정 액션 바 */}
      <footer className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-card/95 backdrop-blur-sm">
        <div className="mx-auto flex w-full max-w-3xl items-center justify-end px-4 py-3 sm:px-6">
          <Button type="button" variant="primary" size="lg" className="min-h-11 w-full sm:w-auto sm:min-w-36" disabled={!canProceedCurrentStep} onClick={handleNext}>
            {isLastStep ? '가계부 시작하기' : '다음'}
            {!isLastStep ? <ArrowRight aria-hidden="true" className="size-4" /> : null}
          </Button>
        </div>
      </footer>
    </div>
  );
};

export const OnboardingShell = ({ children }: { children: ReactNode }) => (
  <Suspense fallback={<div className="min-h-dvh bg-background" />}>
    <OnboardingShellInner>{children}</OnboardingShellInner>
  </Suspense>
);
