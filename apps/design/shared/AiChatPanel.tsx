'use client';

import { Button, cn } from '@repo/ui-core';
import { ArrowUp, Paperclip, Sparkles, X } from 'lucide-react';
import Image from 'next/image';
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { useState } from 'react';

import { AiIncomeReviewExample } from '@/previews/income/AiIncomeReviewExample';
import { AiAssetReviewExample } from '@/previews/settings/AiAssetReviewExample';
import { AiCardReviewExample } from '@/previews/settings/AiCardReviewExample';
import { AiFixedReviewExample } from '@/previews/settings/AiFixedReviewExample';
import { AiReviewExample } from '@/shared/AiReviewExample';
import { useActiveLedgerId } from '@/shared/design-ledger-settings';
import { availableDesignTotalCredits, useDesignPlan } from '@/shared/design-plan';

export type AiChatEntrySource = 'expense' | 'income' | 'fixed-expense' | 'fixed-income' | 'asset';

type ChatMessage = { id: string; text: string; files: File[] };
type ChatState = { ledgerId: string | null; open: boolean; entrySource: AiChatEntrySource | null; draft: string; files: File[]; messages: ChatMessage[] };
type QueueStep = { mode: 'asset' | 'balance'; label: string; status: 'pending' | 'reviewing' | 'saved' | 'cancelled' };
type AssetQueue = { id: string; ledgerId: string; steps: QueueStep[]; current: number; name: string; phase: 'ready' | 'reviewing' | 'between' | 'finished' | 'stopped' };

const emptyState: ChatState = { ledgerId: null, open: false, entrySource: null, draft: '', files: [], messages: [] };
let state = emptyState;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const update = (changes: Partial<ChatState>) => {
  state = { ...state, ...changes };
  listeners.forEach((listener) => listener());
};

export const resetAiChatForLedger = (ledgerId: string) => {
  if (state.ledgerId !== ledgerId) update({ ...emptyState, ledgerId });
};

export const openAiChat = (entrySource?: AiChatEntrySource) => {
  update({ open: true, entrySource: entrySource ?? null });
};

const SUGGESTIONS_BY_SOURCE: Record<AiChatEntrySource, readonly string[]> = {
  expense: ['오늘 점심 12,000원 썼어', '결제 캡처 이미지로 지출 등록', '이번 달 지출 알려줘'],
  income: ['이번 달 급여명세서 등록', '부수입 300,000원 들어왔어', '이번 달 수입 알려줘'],
  'fixed-expense': ['매월 10일 월세 65만원 고정 지출 등록', '매월 25일 통신비 55,000원 등록', '고정 지출 목록 보여줘'],
  'fixed-income': ['매월 25일 급여 고정 수입 등록', '매월 15일 배당금 고정 수입 등록', '고정 수입 확인해줘'],
  asset: ['생활비 통장을 자산으로 등록하고 싶어', '내 자산 현황 알려줘', '카드 결제 계좌는 어떻게 설정해?']
};

const DEFAULT_SUGGESTIONS = ['이번 달 지출 알려줘', '내 자산 현황 알려줘', '생활비 통장을 자산으로 등록하고 싶어', '식비 예산은 어떻게 설정해?', '가계부에 가족을 초대하고 싶어'] as const;

export const useAiChat = () => {
  const chat = useSyncExternalStore(
    subscribe,
    () => state,
    () => emptyState
  );
  return { ...chat, setOpen: (open: boolean) => update({ open }) };
};

export const AiChatPanel = ({ ledgerName, placement = 'floating' }: { ledgerName: string; placement?: 'sidebar' | 'floating' }) => {
  const chat = useAiChat();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewMode, setReviewMode] = useState<'expenses' | 'income' | 'asset' | 'balance' | 'fixed-income' | 'fixed-expense' | 'card'>('expenses');
  const [assetQueue, setAssetQueue] = useState<AssetQueue | null>(null);
  const [standaloneBalanceId, setStandaloneBalanceId] = useState<string | null>(null);
  const ledgerId = useActiveLedgerId();
  const plan = useDesignPlan(ledgerId);
  const totalCredits = availableDesignTotalCredits(plan);
  const hasAiAccess = totalCredits > 0;

  useEffect(() => {
    if (!chat.open) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) update({ open: false });
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [chat.open]);

  const sendMessage = () => {
    const text = chat.draft.trim();
    if (!text && !chat.files.length) return;
    update({ messages: [...chat.messages, { id: crypto.randomUUID(), text, files: chat.files }], draft: '', files: [] });
  };

  const startAssetExample = () => {
    setStandaloneBalanceId(null);
    setAssetQueue({
      id: crypto.randomUUID(),
      ledgerId,
      current: 0,
      name: '급여 통장',
      phase: 'ready',
      steps: [
        { mode: 'asset', label: '자산 정보 검토', status: 'pending' },
        { mode: 'balance', label: '자산 보유량 검토', status: 'pending' }
      ]
    });
  };
  const openBalanceExample = () => {
    setStandaloneBalanceId(crypto.randomUUID());
    setReviewMode('balance');
    setReviewOpen(true);
  };
  const openQueuedStep = () => {
    if (!assetQueue || assetQueue.ledgerId !== ledgerId) return;
    const step = assetQueue.steps[assetQueue.current];
    if (!step || step.status !== 'pending') return;
    setStandaloneBalanceId(null);
    setAssetQueue({ ...assetQueue, phase: 'reviewing', steps: assetQueue.steps.map((item, index) => (index === assetQueue.current ? { ...item, status: 'reviewing' } : item)) });
    setReviewMode(step.mode);
    setReviewOpen(true);
  };
  const finishQueuedStep = (status: 'saved' | 'cancelled', name?: string) => {
    setAssetQueue((queue) => {
      if (!queue || queue.ledgerId !== ledgerId || queue.phase !== 'reviewing') return queue;
      const steps = queue.steps.map((step, index) => (index === queue.current ? { ...step, status } : step));
      const next = steps.findIndex((step, index) => index > queue.current && step.status === 'pending');
      return { ...queue, steps, name: name ?? queue.name, current: next === -1 ? queue.current : next, phase: next === -1 ? 'finished' : 'between' };
    });
  };
  const cancelRemaining = () => {
    setAssetQueue((queue) =>
      queue && queue.ledgerId === ledgerId ? { ...queue, phase: 'stopped', steps: queue.steps.map((step) => (step.status === 'pending' ? { ...step, status: 'cancelled' } : step)) } : queue
    );
  };

  return (
    <>
      {chat.open ? (
        <section
          id="ai-chat-panel"
          aria-label="AI 비서 꿀이"
          className={cn(
            'fixed inset-x-0 top-0 bottom-bottom-nav z-30 flex min-h-0 flex-col border border-border bg-surface-elevated text-foreground shadow-xl md:inset-auto md:h-[min(40rem,calc(100dvh-2rem))] md:w-[min(26rem,calc(100vw-2rem))] md:overflow-hidden md:rounded-xl',
            placement === 'sidebar' ? 'md:top-4 md:left-[calc(4.75rem+1rem)] lg:left-[calc(14.75rem+1rem)]' : 'md:right-6 md:bottom-6'
          )}
        >
          <header className="flex shrink-0 items-center gap-3 border-b border-border px-4 py-3">
            <span className="flex size-10 items-center justify-center rounded-full bg-primary-tint text-primary">
              <Sparkles className="size-5" />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="text-sm font-bold">AI 비서 꿀이</h2>
              <p className="truncate text-xs text-muted-foreground">{ledgerName}</p>
              <p className="text-xs text-muted-foreground tabular-nums">잔여 크레딧 {totalCredits.toLocaleString()}C</p>
            </div>
            <Button variant="ghost" size="icon" aria-label="AI 비서 꿀이 닫기" onClick={() => update({ open: false })}>
              <X />
            </Button>
          </header>
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4" aria-live="polite">
            {chat.messages.length === 0 ? (
              <div className="my-auto flex flex-col items-center gap-3 text-center">
                <Image src="/kkuli.webp" alt="" width={48} height={48} unoptimized className="size-12 shrink-0 object-contain" />
                <div>
                  <p className="font-bold">안녕하세요, AI 비서 꿀이예요!</p>
                  <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                    영수증 정리부터 월별 지출 비교까지,
                    <br />
                    가계부 일은 뭐든 맡겨 보세요!
                  </p>
                </div>
                <div className="mt-2 flex flex-wrap justify-center gap-2">
                  {(chat.entrySource ? SUGGESTIONS_BY_SOURCE[chat.entrySource] : DEFAULT_SUGGESTIONS).map((suggestion) => (
                    <Button key={suggestion} variant="outline" size="lg" onClick={() => update({ draft: suggestion })}>
                      {suggestion}
                    </Button>
                  ))}
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setReviewMode('expenses');
                    setReviewOpen(true);
                  }}
                >
                  여러 건 검토 예시 보기
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setReviewMode('income');
                    setReviewOpen(true);
                  }}
                >
                  수입 여러 건 검토 예시
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    startAssetExample();
                  }}
                >
                  자산 여러 건 검토 예시
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setReviewMode('card');
                    setReviewOpen(true);
                  }}
                >
                  카드 여러 건 검토 예시
                </Button>
                <Button variant="outline" size="sm" onClick={openBalanceExample}>
                  보유량 여러 건 검토 예시
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setReviewMode('fixed-income');
                    setReviewOpen(true);
                  }}
                >
                  고정 수입 여러 건 검토 예시
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setReviewMode('fixed-expense');
                    setReviewOpen(true);
                  }}
                >
                  고정 지출 여러 건 검토 예시
                </Button>
              </div>
            ) : (
              chat.messages.map((message) => (
                <div key={message.id} className="flex flex-col gap-3">
                  <div className="ml-auto max-w-[85%] rounded-xl bg-primary px-3 py-2 text-sm whitespace-pre-wrap break-words text-primary-foreground">
                    {message.text}
                    {message.files.map((file, index) => (
                      <p key={`${file.name}-${index}`} className="mt-1 text-xs">
                        {file.name}
                      </p>
                    ))}
                  </div>
                  <p className="mr-auto max-w-[90%] rounded-xl bg-muted px-3 py-2 text-sm leading-relaxed">요청하신 내용을 정리했어요. 가계부에 반영할 내역을 확인해 주세요.</p>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setReviewMode('expenses');
                        setReviewOpen(true);
                      }}
                    >
                      여러 건 검토 예시 보기
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setReviewMode('income');
                        setReviewOpen(true);
                      }}
                    >
                      수입 여러 건 검토 예시
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        startAssetExample();
                      }}
                    >
                      자산 여러 건 검토 예시
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setReviewMode('card');
                        setReviewOpen(true);
                      }}
                    >
                      카드 여러 건 검토 예시
                    </Button>
                    <Button variant="outline" size="sm" onClick={openBalanceExample}>
                      보유량 여러 건 검토 예시
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setReviewMode('fixed-income');
                        setReviewOpen(true);
                      }}
                    >
                      고정 수입 여러 건 검토 예시
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setReviewMode('fixed-expense');
                        setReviewOpen(true);
                      }}
                    >
                      고정 지출 여러 건 검토 예시
                    </Button>
                  </div>
                </div>
              ))
            )}
            {assetQueue?.ledgerId === ledgerId ? (
              <div className="mr-auto flex max-w-[90%] flex-col items-start gap-2 rounded-xl bg-muted px-3 py-2 text-sm leading-relaxed">
                <p>
                  {assetQueue.phase === 'ready' ? '요청한 작업을 순서대로 확인할게요.' : null}
                  {assetQueue.phase === 'between'
                    ? `${assetQueue.steps[assetQueue.current - 1]?.label} 단계에서 ${assetQueue.steps[assetQueue.current - 1]?.status === 'saved' ? '저장' : '취소'}했어요. 다음 작업을 진행할까요?`
                    : null}
                  {assetQueue.phase === 'finished'
                    ? `${assetQueue.steps[assetQueue.current]?.label} 단계에서 ${assetQueue.steps[assetQueue.current]?.status === 'saved' ? '저장' : '취소'}했어요. 요청한 작업을 모두 확인했어요.`
                    : null}
                  {assetQueue.phase === 'stopped'
                    ? assetQueue.steps.some((step) => step.status === 'saved')
                      ? '남은 작업을 취소했어요. 이미 저장한 작업은 유지돼요.'
                      : '남은 작업을 취소했어요.'
                    : null}
                </p>
                <ol className="space-y-1 text-xs">
                  {assetQueue.steps.map((step, index) => (
                    <li key={step.mode}>
                      {index + 1}. {step.label} · {step.status === 'saved' ? '저장 완료' : step.status === 'cancelled' ? '취소' : step.status === 'reviewing' ? '검토 중' : '대기'}
                    </li>
                  ))}
                </ol>
                {assetQueue.phase === 'ready' || assetQueue.phase === 'between' ? (
                  <div className="flex flex-wrap gap-2">
                    <Button variant="outline" size="sm" onClick={openQueuedStep}>
                      {assetQueue.phase === 'ready' ? '검토 시작' : '다음 작업 진행'}
                    </Button>
                    <Button variant="ghost" size="sm" onClick={cancelRemaining}>
                      남은 작업 취소
                    </Button>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
          <div className="shrink-0 border-t border-border p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] md:pb-3">
            <p className="mb-2 text-xs text-muted-foreground">{hasAiAccess ? 'AI 요청 전 사용할 크레딧을 확인해요.' : '사용 가능한 크레딧이 없어요. 가계부 설정에서 플랜을 확인해 주세요.'}</p>
            {chat.files.length > 0 ? (
              <div className="mb-2 flex flex-wrap gap-2">
                {chat.files.map((file, index) => (
                  <span key={`${file.name}-${index}`} className="inline-flex max-w-full items-center gap-1 rounded-md bg-muted px-2 py-1 text-xs">
                    <span className="max-w-48 truncate">{file.name}</span>
                    <button type="button" aria-label={`${file.name} 첨부 제거`} className="cursor-pointer p-1" onClick={() => update({ files: chat.files.filter((_, i) => i !== index) })}>
                      <X className="size-3" />
                    </button>
                  </span>
                ))}
              </div>
            ) : null}
            <div className="rounded-xl border border-border-strong bg-card p-2 focus-within:border-primary">
              <textarea
                aria-label="AI 비서 꿀이 메시지"
                value={chat.draft}
                disabled={!hasAiAccess}
                onChange={(event) => update({ draft: event.target.value })}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    sendMessage();
                  }
                }}
                placeholder="입력, 조회, 화면 이동을 시켜보세요"
                rows={2}
                className="w-full resize-none bg-transparent px-1 py-1 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
              />
              <div className="flex items-center justify-between">
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept="image/*,.pdf,.csv,.xls,.xlsx"
                  className="hidden"
                  onChange={(event) => {
                    update({ files: [...chat.files, ...Array.from(event.target.files ?? [])] });
                    event.target.value = '';
                  }}
                />
                <Button variant="ghost" size="icon" aria-label="파일 첨부" disabled={!hasAiAccess} onClick={() => fileInputRef.current?.click()}>
                  <Paperclip />
                </Button>
                <Button size="icon" aria-label="메시지 보내기" disabled={!hasAiAccess || (!chat.draft.trim() && !chat.files.length)} onClick={sendMessage}>
                  <ArrowUp />
                </Button>
              </div>
            </div>
          </div>
        </section>
      ) : null}
      {reviewMode === 'asset' || reviewMode === 'balance' ? (
        <AiAssetReviewExample
          key={`${ledgerId}-${standaloneBalanceId ?? assetQueue?.id ?? 'example'}-${reviewMode}`}
          open={chat.open && reviewOpen}
          onOpenChange={setReviewOpen}
          mode={reviewMode}
          renamedAsset={!standaloneBalanceId && assetQueue?.ledgerId === ledgerId ? assetQueue.name : undefined}
          onComplete={standaloneBalanceId ? undefined : (name) => finishQueuedStep('saved', name)}
          onBalanceComplete={standaloneBalanceId ? undefined : () => finishQueuedStep('saved')}
          onCancel={standaloneBalanceId ? undefined : () => finishQueuedStep('cancelled')}
        />
      ) : reviewMode === 'card' ? (
        <AiCardReviewExample key={`${ledgerId}-card`} open={chat.open && reviewOpen} onOpenChange={setReviewOpen} />
      ) : reviewMode === 'fixed-income' || reviewMode === 'fixed-expense' ? (
        <AiFixedReviewExample key={`${ledgerId}-${reviewMode}`} open={chat.open && reviewOpen} onOpenChange={setReviewOpen} kind={reviewMode === 'fixed-income' ? 'income' : 'expense'} />
      ) : reviewMode === 'income' ? (
        <AiIncomeReviewExample key={`${ledgerId}-${reviewMode}`} open={chat.open && reviewOpen} onOpenChange={setReviewOpen} />
      ) : (
        <AiReviewExample key={`${ledgerId}-${reviewMode}`} open={chat.open && reviewOpen} onOpenChange={setReviewOpen} />
      )}
    </>
  );
};
