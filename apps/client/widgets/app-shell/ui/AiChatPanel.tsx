'use client';

import { ArrowUp, MessageCircle, Paperclip, Sparkles, X } from 'lucide-react';

import type { AiChatEntrySource } from '@/shared/ui';

const SUGGESTIONS_BY_SOURCE: Record<AiChatEntrySource, readonly string[]> = {
  expense: ['오늘 점심 12,000원 썼어', '결제 캡처 이미지로 지출 등록', '이번 달 지출 알려줘'],
  income: ['이번 달 급여명세서 등록', '부수입 300,000원 들어왔어', '이번 달 수입 알려줘'],
  'fixed-expense': ['매월 10일 월세 65만원 고정 지출 등록', '매월 25일 통신비 55,000원 등록', '고정 지출 목록 보여줘'],
  'fixed-income': ['매월 25일 급여 고정 수입 등록', '매월 15일 배당금 고정 수입 등록', '고정 수입 확인해줘'],
  asset: ['신한 입출금 통장 350만원 추가', '잔액 캡처 이미지로 자산 등록', '내 총자산·순자산 알려줘']
};

const DEFAULT_SUGGESTIONS = ['이번 달 지출 알려줘', '지출 등록하기', '사용법 알려줘'] as const;

export const AiChatPanel = ({
  open,
  entrySource,
  onClose,
  ledgerName
}: {
  open: boolean;
  entrySource?: AiChatEntrySource | null;
  onClose: () => void;
  ledgerName?: string;
}) => {
  if (!open) return null;
  const suggestions = entrySource ? SUGGESTIONS_BY_SOURCE[entrySource] : DEFAULT_SUGGESTIONS;

  return (
    <section
      id="ai-chat-panel"
      aria-label="AI 비서 대화"
      className="fixed inset-x-0 top-0 bottom-[calc(var(--spacing-bottom-nav)+env(safe-area-inset-bottom))] z-30 flex min-h-0 flex-col border border-border bg-surface-elevated text-foreground shadow-xl md:inset-auto md:top-4 md:left-[calc(4.75rem+1rem)] md:h-[min(40rem,calc(100dvh-2rem))] md:w-[min(26rem,calc(100vw-2rem))] md:overflow-hidden md:rounded-xl lg:left-[calc(14.75rem+1rem)]"
    >
      <header className="flex shrink-0 items-center gap-3 border-b border-border px-4 py-3">
        <span className="flex size-10 items-center justify-center rounded-full bg-primary-tint text-primary">
          <Sparkles aria-hidden="true" className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-bold">AI 비서</h2>
          {ledgerName ? <p className="truncate text-xs text-muted-foreground">{ledgerName}</p> : null}
        </div>
        <button
          type="button"
          aria-label="AI 비서 닫기"
          onClick={onClose}
          className="inline-flex size-9 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <X aria-hidden="true" className="size-5" />
        </button>
      </header>

      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4" aria-live="polite">
        <div className="my-auto flex flex-col items-center gap-3 text-center">
          <span className="flex size-12 items-center justify-center rounded-full bg-primary-tint text-primary">
            <MessageCircle aria-hidden="true" className="size-6" />
          </span>
          <div>
            <p className="font-bold">무엇을 도와드릴까요?</p>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
              가계부 입력부터 내역 확인까지
              <br />
              편하게 이야기해 주세요.
            </p>
          </div>
          <div className="mt-2 flex flex-wrap justify-center gap-2">
            {suggestions.map((suggestion) => (
              <span key={suggestion} className="inline-flex min-h-9 items-center rounded-lg border border-border bg-card px-3 text-sm text-foreground">
                {suggestion}
              </span>
            ))}
          </div>
        </div>
      </div>

      <div className="shrink-0 border-t border-border p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] md:pb-3">
        <div className="rounded-xl border border-border-strong bg-card p-2">
          <textarea
            aria-label="AI 비서 메시지 입력"
            disabled
            placeholder="입력, 조회, 화면 이동을 시켜보세요"
            rows={2}
            className="w-full resize-none bg-transparent px-1 py-1 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none disabled:cursor-not-allowed"
          />
          <div className="flex items-center justify-between">
            <button
              type="button"
              aria-label="파일 첨부"
              disabled
              className="inline-flex size-9 items-center justify-center rounded-md text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Paperclip aria-hidden="true" className="size-5" />
            </button>
            <button
              type="button"
              aria-label="메시지 보내기"
              disabled
              className="inline-flex size-9 items-center justify-center rounded-md bg-primary text-primary-foreground disabled:cursor-not-allowed disabled:opacity-50"
            >
              <ArrowUp aria-hidden="true" className="size-5" />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
