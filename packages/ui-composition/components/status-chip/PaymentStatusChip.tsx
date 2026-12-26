'use client';

import { Tooltip, TooltipContent, TooltipTrigger, cn } from '@repo/ui-core';
import { AlertCircle, CheckCircle2, Clock } from 'lucide-react';

export type PaymentStatusChipTone = 'action' | 'waiting' | 'scheduled' | 'done';

export type PaymentStatusChipProps = {
  tone: PaymentStatusChipTone;
  label: string;
  decorative?: boolean;
  className?: string;
};

const TONE_META: Record<PaymentStatusChipTone, { icon: typeof AlertCircle; className: string }> = {
  action: { icon: AlertCircle, className: 'bg-expense-solid text-expense-solid-foreground' },
  waiting: { icon: Clock, className: 'bg-positive-tint text-positive' },
  scheduled: { icon: Clock, className: 'bg-income-solid text-income-solid-foreground' },
  done: { icon: CheckCircle2, className: 'bg-muted text-muted-foreground' }
};

/** 납부·입금 상태를 앱 전반에서 동일한 컬러 원형 아이콘 칩으로 표현한다 (접근성·테스트용 숨김 라벨 포함). */
export const PaymentStatusChip = ({ tone, label, decorative = false, className }: PaymentStatusChipProps) => {
  const { icon: Icon, className: toneClass } = TONE_META[tone];
  if (decorative) {
    return (
      <span aria-hidden="true" className={cn('inline-flex size-5 shrink-0 items-center justify-center rounded-full transition-colors', toneClass, className)}>
        <Icon className="size-3" />
      </span>
    );
  }
  return (
    <Tooltip delayDuration={120}>
      <TooltipTrigger asChild onClick={(event) => event.stopPropagation()}>
        <span role="img" aria-label={label} className={cn('inline-flex size-6 shrink-0 items-center justify-center rounded-full transition-colors', toneClass, className)}>
          <Icon aria-hidden="true" className="size-3.5" />
          <span className="sr-only">{label}</span>
        </span>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
};
