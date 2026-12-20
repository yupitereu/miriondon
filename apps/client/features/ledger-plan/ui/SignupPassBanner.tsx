'use client';

import { Button } from '@repo/ui-core';
import { Sparkles, X } from 'lucide-react';
import Link from 'next/link';

import { formatSignupPassExpiryDate } from '../model/signupPassNotice';

import type { ProfilePassDto } from '@/shared/types';

export const SignupPassBanner = ({
  pass,
  isUrgent,
  hasOwnedLedger,
  onOpenProfile,
  onDismiss
}: {
  pass: ProfilePassDto;
  isUrgent: boolean;
  hasOwnedLedger: boolean;
  onOpenProfile?: () => void;
  onDismiss: () => void;
}) => {
  const expiryText = pass.expiresAt ? formatSignupPassExpiryDate(pass.expiresAt) : null;
  const title = isUrgent
    ? `플러스 ${pass.durationMonths}개월 무료 체험 이용권 만료 임박`
    : `플러스 ${pass.durationMonths}개월 무료 체험 이용권이 발급됐어요`;
  const description = hasOwnedLedger
    ? expiryText
      ? `${expiryText}까지 가계부 설정에서 바로 사용할 수 있어요`
      : '가계부 설정에서 바로 사용할 수 있어요'
    : expiryText
      ? `${expiryText}까지 내 무료 가계부에서 사용할 수 있어요`
      : '내 무료 가계부에서 사용할 수 있어요';

  return (
    <div
      role="region"
      aria-label="이용권 안내"
      className="flex items-center justify-between gap-2.5 rounded-xl border border-primary/20 bg-primary-tint/60 px-3.5 py-2.5 text-foreground"
    >
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
          <Sparkles aria-hidden="true" className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs leading-snug font-bold text-foreground break-keep">{title}</p>
          <p className="text-[11px] leading-snug text-muted-foreground break-keep">{description}</p>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {hasOwnedLedger ? (
          <Button asChild size="sm" className="h-8 px-2.5 text-xs">
            <Link href="/settings/ledger">사용하러 가기</Link>
          </Button>
        ) : onOpenProfile ? (
          <Button type="button" size="sm" onClick={onOpenProfile} className="h-8 px-2.5 text-xs">
            이용권 보기
          </Button>
        ) : null}
        <button
          type="button"
          aria-label="이용권 안내 닫기"
          onClick={onDismiss}
          className="inline-flex size-8 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-background/70 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <X aria-hidden="true" className="size-4" />
        </button>
      </div>
    </div>
  );
};
