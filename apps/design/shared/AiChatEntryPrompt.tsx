'use client';

import { dialog } from '@repo/ui-composition';
import { cn } from '@repo/ui-core';
import { ChevronRight, Sparkles } from 'lucide-react';

import { type AiChatEntrySource, openAiChat } from '@/shared/AiChatPanel';
import { useActiveLedgerId } from '@/shared/design-ledger-settings';
import { availableDesignTotalCredits, useDesignPlan } from '@/shared/design-plan';

const PROMPT_TEXT_BY_SOURCE: Record<AiChatEntrySource, string> = {
  expense: '영수증·캡처·글로 빠르게 입력할까요?',
  income: '명세서·글로 빠르게 입력할까요?',
  'fixed-expense': '고정 지출도 AI 채팅으로 등록할 수 있어요',
  'fixed-income': '고정 수입도 AI 채팅으로 등록할 수 있어요',
  asset: '잔액 캡처·글로 여러 자산을 빠르게 등록할까요?'
};

export type AiChatEntryPromptProps = {
  source: AiChatEntrySource;
  isDirty: boolean;
  /** 사용 가능한 AI 크레딧 보유 여부 (미보유 시 저강도 텍스트 링크로 노출) */
  hasAiAccess?: boolean;
  onBeforeNavigate: () => void;
  className?: string;
};

/**
 * `(고정)지출`·`(고정)수입`·`자산` 신규 추가 모달 최상단에서 AI 채팅으로 전환을 유도하는 단일 배너.
 * 수정 모달에서는 노출하지 않으며, dirty 상태에서는 입력 내용 소실 확인 후 전환한다.
 */
export const AiChatEntryPrompt = ({ source, isDirty, hasAiAccess, onBeforeNavigate, className }: AiChatEntryPromptProps) => {
  const ledgerId = useActiveLedgerId();
  const plan = useDesignPlan(ledgerId);
  const available = hasAiAccess ?? availableDesignTotalCredits(plan) > 0;
  const handleClick = async () => {
    if (isDirty) {
      const confirmed = await dialog.confirm({
        title: 'AI 비서로 이동할까요?',
        description: '입력 중인 내용은 저장되지 않고 사라집니다.',
        confirmText: '이동',
        cancelText: '취소',
        variant: 'default'
      });
      if (!confirmed) return;
    }
    onBeforeNavigate();
    openAiChat(source);
  };

  if (!available) {
    return (
      <div className={cn('flex justify-end', className)}>
        <button
          type="button"
          onClick={() => void handleClick()}
          className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-md px-1.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
        >
          <Sparkles aria-hidden="true" className="size-3" />
          <span>AI 비서로 간편 입력</span>
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => void handleClick()}
      className={cn(
        'flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-xl border border-primary/25 bg-primary-tint px-3 py-2 text-left transition-colors hover:border-primary/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50',
        className
      )}
    >
      <span className="flex min-w-0 items-center gap-2">
        <Sparkles aria-hidden="true" className="size-4 shrink-0 text-primary" />
        <span className="truncate text-xs font-semibold text-foreground sm:text-sm">{PROMPT_TEXT_BY_SOURCE[source]}</span>
      </span>
      <span className="inline-flex shrink-0 items-center gap-0.5 text-xs font-bold text-primary">
        <span>AI 비서</span>
        <ChevronRight aria-hidden="true" className="size-3.5" />
      </span>
    </button>
  );
};
