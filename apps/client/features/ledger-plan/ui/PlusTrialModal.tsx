'use client';

import { Badge, Button, Dialog, DialogContent, DialogDescription, DialogTitle } from '@repo/ui-core';
import { Loader2, Sparkles } from 'lucide-react';
import Image from 'next/image';

import { PlusPlanComparison } from './PlusPlanComparison';

export const PlusTrialModal = ({
  variant,
  open,
  durationMonths,
  expiryText,
  confirming = false,
  onClose,
  onConfirm
}: {
  variant: 'onboarding' | 'confirm';
  open: boolean;
  durationMonths: number;
  expiryText?: string | null;
  confirming?: boolean;
  onClose: () => void;
  onConfirm?: () => void;
}) => {
  const isOnboarding = variant === 'onboarding';

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => (!nextOpen && !confirming ? onClose() : undefined)}>
      <DialogContent className="gap-0 overflow-hidden p-0 sm:max-w-[400px]">
        <div className="relative flex flex-col items-center gap-2 bg-primary-tint/90 px-6 pt-6 pb-5 text-center">
          <div className="relative size-20 overflow-hidden rounded-2xl border-2 border-background bg-background shadow-md">
            <Image src="/kkuli.webp" alt="미리온돈 마스코트 꿀이" fill sizes="80px" className="object-cover" />
          </div>
          <Badge variant="wine" className="gap-1">
            <Sparkles aria-hidden="true" className="size-3" />
            {isOnboarding ? '가입 축하 혜택' : '플러스 무료 체험'}
          </Badge>
          <DialogTitle className="text-lg leading-snug font-extrabold tracking-tight text-foreground break-keep">
            {isOnboarding ? `플러스 ${durationMonths}개월 무료 체험 이용권` : `플러스를 ${durationMonths}개월 체험할까요?`}
          </DialogTitle>
          {isOnboarding ? (
            <DialogDescription className="mt-1 rounded-lg border border-primary/25 bg-background/90 px-3 py-1.5 text-xs leading-relaxed font-semibold text-foreground break-keep shadow-xs">
              가계부 생성 후 <strong className="font-extrabold text-primary">가계부 설정 → 플랜</strong>에서 사용할 수 있어요.
            </DialogDescription>
          ) : (
            <DialogDescription className="text-xs leading-relaxed text-muted-foreground break-keep">
              체험 후에도 자동 결제 없이 무료로 전환돼요.
            </DialogDescription>
          )}
        </div>
        <div className="flex flex-col gap-4 p-5">
          <PlusPlanComparison expiryText={isOnboarding ? expiryText : undefined} />
          <p className="text-center text-xs leading-relaxed text-muted-foreground break-keep text-balance">
            {isOnboarding
              ? '지금 가계부를 만들면 바로 적용해 볼 수 있어요.'
              : '수입·지출·예산·카드 실적·자산 관리는 횟수 제한 없이 계속 무료예요.'}
          </p>
          {isOnboarding ? (
            <Button type="button" variant="primary" size="lg" className="min-h-11 w-full" onClick={onClose}>
              가계부 만들기 시작
            </Button>
          ) : (
            <div className="flex items-center justify-end gap-2">
              <Button type="button" variant="outline" size="lg" className="flex-1" disabled={confirming} onClick={onClose}>
                취소
              </Button>
              <Button type="button" variant="primary" size="lg" className="flex-1" disabled={confirming} onClick={onConfirm}>
                {confirming ? <Loader2 aria-hidden="true" className="size-4 animate-spin" /> : null}
                체험 시작
              </Button>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};
