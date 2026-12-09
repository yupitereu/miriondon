'use client';

import { dialog } from '@repo/ui-composition';
import { ChevronRight, Sparkles } from 'lucide-react';

export type AiChatEntrySource = 'expense' | 'income' | 'fixed-expense' | 'fixed-income' | 'asset';

type AiChatEntryBannerProps = {
  source: AiChatEntrySource;
  prompt: string;
  hasCredits: boolean;
  isDirty: boolean | (() => boolean);
  onBeforeNavigate: () => void;
  onOpenAssistant: (source?: AiChatEntrySource) => void;
};

/** 신규 등록 모달 최상단에서 AI 비서 전환을 유도하는 배너. */
export const AiChatEntryBanner = ({ source, prompt, hasCredits, isDirty, onBeforeNavigate, onOpenAssistant }: AiChatEntryBannerProps) => {
  const handleClick = async () => {
    const dirty = typeof isDirty === 'function' ? isDirty() : isDirty;
    if (
      dirty &&
      !(await dialog.confirm({
        title: 'AI 비서로 이동할까요?',
        description: '입력 중인 내용은 저장되지 않고 사라집니다.',
        confirmText: '이동',
        cancelText: '취소'
      }))
    ) {
      return;
    }
    onBeforeNavigate();
    onOpenAssistant(source);
  };

  if (!hasCredits) {
    return (
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => void handleClick()}
          className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-md px-1.5 py-1 text-xs font-medium text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
        >
          <Sparkles aria-hidden="true" className="size-3" />
          AI 비서로 간편 입력
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => void handleClick()}
      className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-xl border border-primary/25 bg-primary-tint px-3 py-2 text-left hover:border-primary/45 focus-visible:ring-2 focus-visible:ring-ring/50"
    >
      <span className="flex min-w-0 items-center gap-2">
        <Sparkles aria-hidden="true" className="size-4 shrink-0 text-primary" />
        <span className="truncate text-xs font-semibold sm:text-sm">{prompt}</span>
      </span>
      <span className="inline-flex shrink-0 items-center gap-0.5 text-xs font-bold text-primary">
        AI 비서
        <ChevronRight aria-hidden="true" className="size-3.5" />
      </span>
    </button>
  );
};
