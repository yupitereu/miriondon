'use client';

import { getKstYearMonth } from '@repo/domain';
import { toast } from '@repo/ui-composition';
import { Badge, Button, NoticeBox, ToastAction, Tooltip, TooltipContent, TooltipTrigger, cn, useOverlayBackButtonCallback } from '@repo/ui-core';
import { useIsMutating, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { ArrowUp, ArrowUpRight, Check, CheckCircle2, ChevronDown, ChevronRight, ClipboardList, Coins, FileText, Loader2, Mic, PanelLeft, Paperclip, RotateCcw, Sparkles, Upload, X } from 'lucide-react';
import Image from 'next/image';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';

import { actionSummary } from '../model/ai-action-summary';
import { dayLabel, draftLabel } from '../model/ai-recurring-review';
import { previousAttachments } from '../model/previous-attachments';
import { useFloatingPanelFrame, type ResizeDirection } from '../model/useFloatingPanelFrame';
import { useVoiceRecorder } from '../model/useVoiceRecorder';

import { AiActionReview, type ReviewItem } from './AiActionReview';
import { ChatImagePreviewOverlay, PendingImageThumb, SentAttachmentItem, type ChatFilePreviewState } from './AiChatImagePreview';
import { AiDraftProgress } from './AiDraftProgress';
import { AiDraftReviewModal, editTarget, getDraftMissingFields, type AiDraftReviewItem } from './AiDraftReviewModal';
import { AiMonthPreview } from './AiMonthPreview';
import { AssistantMessageBody } from './AssistantMessageBody';

import { ledgerMemberProfilesQueryOptions } from '@/entities/ledger';
import { monthlyExpensesQueryOptions } from '@/features/ledger-expense';
import { monthlyIncomesQueryOptions } from '@/features/ledger-income';
import { fetchLedgerPlan, ledgerPlanQueryKey } from '@/features/ledger-plan';
import { useBudgetAdjustment } from '@/features/settlement-budget';
import { apiClient } from '@/shared/api';
import { MAX_UPLOAD_TOTAL_BYTES, clearChatFiles, openChatFiles, optimizeUploadImage, rememberChatFiles, requestAssistantReview, restoreChatFile, trackEvent } from '@/shared/lib';
import type { AiChatResponseDto, AiNavigationActionDto, ChatWithAiAssistantRequest } from '@/shared/types';
import type { AiChatEntrySource } from '@/shared/ui';

type ChatMessageItem = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  attachments?: string[];
  attachmentIds?: string[];
  attachmentRequest?: string;
  needsInput?: boolean;
  importJob?: AiChatResponseDto['importJob'];
  navigation?: AiNavigationActionDto | null;
  drafts?: AiDraftReviewItem[] | null;
  actions?: ReviewItem[];
  createMonth?: string;
  error?: boolean;
  unread?: boolean;
};

const STORAGE_KEY_PREFIX = 'miriondon-ai-chat:';
const FRAME_STORAGE_KEY = 'miriondon-ai-chat-frame';
const RESIZE_HANDLES: ReadonlyArray<{ direction: ResizeDirection; className: string }> = [
  { direction: 'n', className: 'inset-x-3 top-0 h-1.5 cursor-ns-resize' },
  { direction: 's', className: 'inset-x-3 bottom-0 h-1.5 cursor-ns-resize' },
  { direction: 'w', className: 'inset-y-3 left-0 w-1.5 cursor-ew-resize' },
  { direction: 'e', className: 'inset-y-3 right-0 w-1.5 cursor-ew-resize' },
  { direction: 'nw', className: 'top-0 left-0 size-3.5 cursor-nwse-resize' },
  { direction: 'ne', className: 'top-0 right-0 size-3.5 cursor-nesw-resize' },
  { direction: 'sw', className: 'bottom-0 left-0 size-3.5 cursor-nesw-resize' },
  { direction: 'se', className: 'right-0 bottom-0 size-3.5 cursor-nwse-resize' }
];
const LONG_CHAT_TIP_THRESHOLD = 10;
const MAX_ATTACHMENTS = 10;
const ACCEPTED_FILE_ATTR = 'image/*,.pdf,.csv,.xls,.xlsx,.html,.htm';
const DEFAULT_ATTACHMENT_PROMPT = '첨부한 파일에서 지출·수입 내역을 추출해 주세요.';
const EMPTY_MESSAGES: ChatMessageItem[] = [];
const messagesByLedger = new Map<string, ChatMessageItem[]>();
const storeListeners = new Set<() => void>();

const emitStoreChange = () => {
  storeListeners.forEach((listener) => listener());
};

const readStoredMessages = (ledgerId: string): ChatMessageItem[] => {
  if (typeof window === 'undefined') return EMPTY_MESSAGES;
  try {
    const raw = window.sessionStorage.getItem(`${STORAGE_KEY_PREFIX}${ledgerId}`);
    if (!raw) {
      messagesByLedger.delete(ledgerId);
      return EMPTY_MESSAGES;
    }
    if (messagesByLedger.has(ledgerId)) return messagesByLedger.get(ledgerId) ?? EMPTY_MESSAGES;
    const parsed = JSON.parse(raw, (key, value: unknown) => {
      if (key === 'expenseDraft' && value && typeof value === 'object' && 'approvedAmount' in value && !('paymentAmount' in value)) {
        const { approvedAmount, ...draft } = value;
        return { ...draft, paymentAmount: approvedAmount == null ? null : Number(approvedAmount) };
      }
      if (key !== 'transactionDate' || typeof value !== 'string' || /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
      const date = new Date(value);
      return Number.isNaN(date.getTime()) ? null : date;
    }) as unknown;
    if (!Array.isArray(parsed)) return EMPTY_MESSAGES;
    const valid = parsed.filter(
      (item): item is ChatMessageItem => Boolean(item) && typeof item === 'object' && typeof (item as ChatMessageItem).id === 'string' && typeof (item as ChatMessageItem).content === 'string'
    );
    messagesByLedger.set(ledgerId, valid);
    return valid;
  } catch {
    return messagesByLedger.get(ledgerId) ?? EMPTY_MESSAGES;
  }
};

const writeStoredMessages = (ledgerId: string, next: ChatMessageItem[]) => {
  messagesByLedger.set(ledgerId, next);
  if (typeof window !== 'undefined') {
    try {
      if (next.length === 0) window.sessionStorage.removeItem(`${STORAGE_KEY_PREFIX}${ledgerId}`);
      else window.sessionStorage.setItem(`${STORAGE_KEY_PREFIX}${ledgerId}`, JSON.stringify(next.slice(-40)));
    } catch {
      // sessionStorage quota/access error is non-fatal
    }
  }
  emitStoreChange();
};

const subscribeChatStore = (listener: () => void) => {
  storeListeners.add(listener);
  return () => storeListeners.delete(listener);
};

const chatMutationKey = (ledgerId?: string) => ['ledgers', ledgerId, 'ai-chat'] as const;

export const useAssistantIndicator = (ledgerId: string | undefined, open: boolean, onOpen: () => void) => {
  const pending = useIsMutating({ mutationKey: chatMutationKey(ledgerId), exact: true }) > 0;
  const unread = useSyncExternalStore(
    subscribeChatStore,
    () => {
      const last = ledgerId ? readStoredMessages(ledgerId).at(-1) : undefined;
      return last?.unread ? last : undefined;
    },
    () => undefined
  );
  const previousId = useRef(unread?.id);

  useEffect(() => {
    const arrived = unread && previousId.current !== unread.id;
    previousId.current = unread?.id;
    if (!ledgerId || !unread) return;
    if (open) {
      writeStoredMessages(
        ledgerId,
        readStoredMessages(ledgerId).map((item) => (item.id === unread.id ? { ...item, unread: false } : item))
      );
      return;
    }
    if (!arrived) return;
    const id = toast({
      title: unread.error ? '꿀이에게 요청을 보내지 못했어요' : '꿀이의 답변이 도착했어요',
      variant: unread.error ? 'destructive' : 'default',
      action: (
        <ToastAction altText="AI 비서 꿀이 열기" onClick={() => onOpen()} className="after:absolute after:inset-y-0 after:right-12 after:left-0">
          열기
        </ToastAction>
      )
    });
    return () => toast.dismiss(id);
  }, [ledgerId, open, unread, onOpen]);

  if (!open && unread) {
    return {
      label: unread.error ? 'AI 비서 꿀이 열기, 요청 실패' : 'AI 비서 꿀이 열기, 읽지 않은 답변',
      icon: (
        <span aria-hidden="true" className="relative inline-flex shrink-0">
          <Sparkles aria-hidden="true" className="size-5 shrink-0" />
          <span className="absolute -top-1 -right-1 size-2.5 rounded-full bg-destructive ring-2 ring-card" />
        </span>
      )
    };
  }
  if (!open && pending) return { label: 'AI 비서 꿀이 열기, 응답 생성 중', icon: <Loader2 aria-hidden="true" className="size-5 shrink-0 animate-spin motion-reduce:animate-none" /> };
  return { label: open ? 'AI 비서 꿀이 닫기' : 'AI 비서 꿀이 열기', icon: <Sparkles aria-hidden="true" className="size-5 shrink-0" /> };
};

const SUGGESTIONS_BY_SOURCE: Record<AiChatEntrySource, readonly string[]> = {
  expense: ['이번 달 지출을 요약해줘', '예산보다 많이 쓴 분류가 있어?', '카드 내역 파일을 정리해줘'],
  income: ['이번 달 수입을 요약해줘', '이번 달 수입과 예산을 비교해줘', '급여명세서를 정리해줘'],
  'fixed-expense': ['최근 지출에서 고정 지출 후보를 찾아줘', '고정 지출 설정 방법을 알려줘'],
  'fixed-income': ['최근 수입에서 고정 수입 후보를 찾아줘', '고정 수입 설정 방법을 알려줘'],
  asset: ['내 자산 현황을 요약해줘', '카드 결제 계좌 설정 방법을 알려줘', '자산을 추가하는 방법을 알려줘']
};

const DEFAULT_SUGGESTIONS = ['이번 달 지출과 예산을 요약해줘', '이번 달 수입과 지출을 비교해줘', '카드 내역 파일을 정리해줘'] as const;

// 대화 응답과 직접 선택 모두 결제수단에 딸린 정보만 교체한다.
const applyPayment = (row: AiDraftReviewItem, method: Partial<AiDraftReviewItem>): AiDraftReviewItem => ({
  ...row,
  cardId: method.cardId ?? null,
  assetId: method.assetId ?? null,
  paymentMethodName: method.paymentMethodName ?? null,
  paymentOwnerName: method.paymentOwnerName,
  recommendedCardIds: method.recommendedCardIds,
  hasPerformanceCondition: method.hasPerformanceCondition,
  includeInCardPerformance: method.includeInCardPerformance,
  performanceReason: method.performanceReason,
  status: row.status === 'pending' ? 'pending' : (method.status ?? row.status),
  missingFields: row.missingFields?.filter((field) => field !== 'paymentMethod') ?? []
});

// 네 거래 영역은 독립적이므로 첫 등장 순서를 유지한다. 선택 해제는 저장 또는 단계 건너뛰기 전까지 완료가 아니다.
const reviewSteps = (drafts: AiDraftReviewItem[]) => {
  const groups = new Map<string, AiDraftReviewItem[]>();
  for (const item of drafts) {
    const key = (item.recurring ? 'fixed-' : '') + item.kind;
    const rows = groups.get(key);
    if (rows) rows.push(item);
    else groups.set(key, [item]);
  }
  const steps = Array.from(groups, ([key, items]) => {
    const saved = items.filter((row) => row.saved).length;
    const skipped = items.filter((row) => row.skippedAtSave && !row.saved).length;
    const done = saved + skipped === items.length;
    const failed = items.some((row) => !row.saved && !row.skippedAtSave && row.saveError);
    const result = saved && skipped ? `저장 ${saved}건 · 건너뜀 ${skipped}건` : saved ? '저장 완료' : '건너뜀';

    return { key, items, count: items.length, saved, label: draftLabel(items[0]!), done, failed, result };
  });
  const index = steps.findIndex((step) => !step.done);
  return { steps, index, current: steps[index] };
};

const DRAFT_SAVED_PREVIEW_LIMIT = 3;

/** 검토 중에는 남은 초안을, 완료 후에는 저장 내역과 바로 열기 액션을 깔끔한 결과 카드로 보여 준다. */
const DraftSummary = ({
  drafts,
  onReview,
  onOpenSavedItem,
  onNavigate
}: {
  drafts: AiDraftReviewItem[];
  onReview: () => void;
  onOpenSavedItem?: (item: AiDraftReviewItem) => void;
  onNavigate?: (path: string) => void;
}) => {
  const [expanded, setExpanded] = useState(false);
  const saved = drafts.filter((item) => item.saved);
  const pending = drafts.filter((item) => !item.saved && !item.skippedAtSave && item.selected);
  const { steps, index, current } = reviewSteps(drafts);
  const complete = !current;
  const mixed = steps.length > 1;
  const missing = pending.filter((item) => getDraftMissingFields(item).length > 0).length;
  const failed = pending.filter((item) => item.saveError).length;
  const duplicates = pending.filter((item) => item.duplicateCandidates?.length && item.duplicateDecision !== 'include').length;
  const edits = pending.filter((item) => editTarget(item)).length;
  const excludedDuplicates = drafts.filter((item) => !item.saved && !item.skippedAtSave && !item.selected && (item.autoExcluded || item.duplicateDecision === 'exclude')).length;

  if (complete && saved.length > 0) {
    const visibleSaved = expanded ? saved : saved.slice(0, DRAFT_SAVED_PREVIEW_LIMIT);
    const savedTotal = saved.reduce((sum, item) => sum + (item.amount ? item.amount - (item.cardDiscount ?? 0) : 0), 0);
    const skippedCount = drafts.length - saved.length;
    const destinations = Array.from(
      new Map(
        saved.map((item) => {
          if (item.recurring) {
            return item.kind === 'income' ? (['/income/fixed', '고정 수입 보기'] as const) : (['/expenses/fixed', '고정 지출 보기'] as const);
          }
          const month = item.date.slice(0, 7);
          return item.kind === 'income' ? ([`/income?month=${month}`, '수입 내역 보기'] as const) : ([`/expenses?month=${month}`, '지출 내역 보기'] as const);
        })
      ).entries()
    );

    return (
      <div className="w-full overflow-hidden rounded-xl border border-positive/30 bg-card text-xs shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 bg-positive-tint/45 px-3 py-2">
          <span role="status" className="inline-flex items-center gap-1.5 font-bold text-positive">
            <CheckCircle2 aria-hidden="true" className="size-3.5 shrink-0" />
            저장 완료 {saved.length}건
          </span>
          <div className="flex items-center gap-2 tabular-nums">
            {skippedCount > 0 ? (
              <span className="text-[11px] text-muted-foreground">
                {mixed ? '건너뜀' : '적용 안 함'} {skippedCount}건
              </span>
            ) : null}
            {savedTotal > 0 ? <span className="font-extrabold text-foreground">{savedTotal.toLocaleString('ko-KR')}원</span> : null}
          </div>
        </div>

        {mixed ? (
          <ol className="space-y-1.5 border-b border-border/70 bg-muted/20 px-3 py-2" aria-label="등록 단계">
            {steps.map((step, i) => (
              <li key={step.key} className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">
                  {i + 1}. {step.label} {step.items.length}건
                </span>
                <Badge size="sm" variant="neutral">
                  {step.result}
                </Badge>
              </li>
            ))}
          </ol>
        ) : null}

        <ul className="divide-y divide-border/60">
          {visibleSaved.map((item) => {
            const netAmount = item.amount ? item.amount - (item.cardDiscount ?? 0) : null;
            const dateText = item.recurring ? dayLabel(item.recurring.day) : item.date.slice(5).replace('-', '.');
            const badgeVariant = item.kind === 'income' ? 'income' : 'expense';
            const content = (
              <>
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-medium text-muted-foreground tabular-nums">{dateText}</span>
                    <Badge size="sm" variant={badgeVariant}>
                      {draftLabel(item)}
                      {editTarget(item) ? ' 수정' : ''}
                    </Badge>
                  </div>
                  <span className="truncate text-xs font-semibold text-foreground">{item.title}</span>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <div className="text-right tabular-nums">
                    <span className={cn('block font-bold', item.kind === 'income' ? 'text-income' : 'text-expense')}>
                      {netAmount !== null ? `${netAmount.toLocaleString('ko-KR')}원` : '금액 미확인'}
                    </span>
                    {item.cardDiscount && item.amount ? <span className="block text-[10px] text-muted-foreground">할인 전 {item.amount.toLocaleString('ko-KR')}원</span> : null}
                    {item.cardPoints ? <span className="block text-[10px] text-primary">예상 적립 {item.cardPoints.toLocaleString('ko-KR')}P</span> : null}
                  </div>
                  {onOpenSavedItem ? <ChevronRight aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground/60" /> : null}
                </div>
              </>
            );
            return (
              <li key={item.id}>
                {onOpenSavedItem ? (
                  <button
                    type="button"
                    onClick={() => onOpenSavedItem(item)}
                    className="flex w-full cursor-pointer items-center justify-between gap-2.5 px-3 py-2 text-left transition-colors hover:bg-muted/45 focus-visible:outline-2 focus-visible:outline-primary"
                  >
                    {content}
                  </button>
                ) : (
                  <div className="flex items-center justify-between gap-2.5 px-3 py-2">{content}</div>
                )}
              </li>
            );
          })}
        </ul>

        {saved.length > DRAFT_SAVED_PREVIEW_LIMIT || (onNavigate && destinations.length > 0) ? (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 bg-muted/25 px-3 py-2">
            {saved.length > DRAFT_SAVED_PREVIEW_LIMIT ? (
              <button type="button" onClick={() => setExpanded((prev) => !prev)} className="cursor-pointer text-[11px] font-semibold text-primary hover:underline">
                {expanded ? '접기' : `외 ${saved.length - DRAFT_SAVED_PREVIEW_LIMIT}건 더 보기`}
              </button>
            ) : (
              <span className="text-[11px] text-muted-foreground">항목을 눌러 바로 확인할 수 있어요</span>
            )}
            {onNavigate && destinations.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2">
                {destinations.map(([path, label]) => (
                  <button key={path} type="button" onClick={() => onNavigate(path)} className="inline-flex cursor-pointer items-center gap-0.5 text-[11px] font-bold text-primary hover:underline">
                    <span>{label}</span>
                    <ArrowUpRight aria-hidden="true" className="size-3" />
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    );
  }

  const rows = mixed && !complete ? pending.slice(0, 3) : saved.length ? saved : pending.slice(0, 3);

  return (
    <div className="w-full space-y-2 rounded-xl border border-border bg-brand-secondary/5 p-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {saved.length ? (
          <span role="status" className="inline-flex items-center gap-1 font-semibold text-primary">
            <CheckCircle2 aria-hidden="true" className="size-3.5" />
            저장 완료 {saved.length}건
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
            <ClipboardList aria-hidden="true" className="size-3.5 text-primary" />
            추출된 초안 {drafts.length}건
          </span>
        )}
        <span className="text-muted-foreground">
          {complete
            ? drafts.length > saved.length && `${mixed ? '건너뜀' : '적용 안 함'} ${drafts.length - saved.length}건`
            : failed
              ? `저장 실패 ${failed}건`
              : missing
                ? `확인 필요 ${missing}건`
                : pending.length
                  ? '검토 대기'
                  : '저장 대상 없음'}
        </span>
      </div>
      {mixed && (
        <ol className="space-y-1.5 border-y border-border py-2" aria-label="등록 단계">
          {steps.map((step, i) => (
            <li key={step.key} aria-current={i === index ? 'step' : undefined} className="flex items-center justify-between gap-2">
              <span>
                {i + 1}. {step.label} {step.items.length}건
              </span>
              <Badge variant={step.done ? 'neutral' : step.failed ? 'destructive' : i === index ? 'wine' : 'neutral'}>
                {step.done ? step.result : step.failed ? '저장 실패' : i === index ? '검토 차례' : '대기'}
              </Badge>
            </li>
          ))}
        </ol>
      )}
      {!complete && (duplicates > 0 || excludedDuplicates > 0) ? (
        <p className="text-muted-foreground tabular-nums">
          신규 {pending.length - duplicates - edits}건{edits > 0 && ` · 수정 예정 ${edits}건`} · 중복 의심 {duplicates}건 · 중복 제외 {excludedDuplicates}건
        </p>
      ) : null}
      <ul className="space-y-1 text-muted-foreground">
        {rows.map((item) => (
          <li key={item.id} className="flex items-start justify-between gap-2">
            <span className="min-w-0 break-words font-semibold text-foreground">
              {item.saved && <span className="tabular-nums">{item.recurring ? dayLabel(item.recurring.day) : item.date.slice(5).replace('-', '.')} </span>}[{draftLabel(item)}
              {editTarget(item) ? (item.saved ? ' 수정' : ' 수정 예정') : ''}] {item.title}
            </span>
            <span className="shrink-0 text-right font-bold tabular-nums text-foreground">
              {item.amount ? `${item.amount.toLocaleString('ko-KR')}원` : '금액 미확인'}
              {item.cardDiscount && item.amount ? <span className="block text-muted-foreground">실결제 {(item.amount - item.cardDiscount).toLocaleString('ko-KR')}원</span> : null}
              {item.cardPoints ? <span className="block text-primary">예상 적립 {item.cardPoints.toLocaleString('ko-KR')}P</span> : null}
            </span>
          </li>
        ))}
        {(!saved.length || mixed) && pending.length > rows.length ? <li>외 {pending.length - rows.length}건 더 있음</li> : null}
      </ul>
      {!complete && (
        <Button type="button" variant="soft" size="sm" className="w-full" onClick={onReview}>
          {failed ? '실패 항목 검토 및 재시도' : mixed && index > 0 ? `${index + 1}/${steps.length} ${current.label} 이어서 검토` : '초안 검토 및 저장'}
        </Button>
      )}
    </div>
  );
};

/** 꿀이 대화와 초안을 관리하고, 검토를 다시 열면 저장·건너뛰기가 끝나지 않은 첫 단계부터 이어간다. */
class AiChatRecoveredFailureError extends Error {}

export const AiChatPanel = ({
  open,
  entrySource,
  onClose,
  ledgerId,
  ledgerName
}: {
  open: boolean;
  entrySource?: AiChatEntrySource | null;
  onClose: () => void;
  ledgerId?: string;
  ledgerName?: string;
}) => {
  const router = useRouter();
  const pathname = usePathname();
  const reviewNoticeId = useId();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState('');
  const [previousFiles, setPreviousFiles] = useState<{ id: string; name: string }[]>([]);
  const [skipPrevious, setSkipPrevious] = useState(false);
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [fileError, setFileError] = useState<string | null>(null);
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const [activeDraftMessageId, setActiveDraftMessageId] = useState<string | null>(null);
  const [imagePreview, setImagePreview] = useState<ChatFilePreviewState | null>(null);
  const [longChatTipDismissed, setLongChatTipDismissed] = useState(false);
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const panelRef = useRef<HTMLElement>(null);
  const { isDesktop, interacting, hasCustomFrame, panelStyle, dragHandlers, createResizeHandlers, resetFrame } = useFloatingPanelFrame(panelRef, FRAME_STORAGE_KEY);
  const [mounted, setMounted] = useState(open);
  useOverlayBackButtonCallback(open, onClose);
  const { promptBudgetAdjustment, overlay: budgetAdjustmentOverlay } = useBudgetAdjustment({
    activeLedgerId: ledgerId ?? '',
    fallbackPeriod: getKstYearMonth(),
    fetchHasMonthIncome: async (targetLedgerId, period) => {
      const monthlyIncomes = await queryClient.fetchQuery(monthlyIncomesQueryOptions(targetLedgerId, period.year, period.month));
      return monthlyIncomes.incomes.length > 0;
    }
  });
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const scrollEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dragDepthRef = useRef(0);
  const prevOpenRef = useRef(false);

  useEffect(() => {
    if (open && !prevOpenRef.current) {
      trackEvent('ai_assistant_open', {
        entry_source: entrySource ?? 'default',
        current_path: pathname
      });
    }
    prevOpenRef.current = open;
  }, [entrySource, open, pathname]);

  // 모바일에서는 커스텀 fixed 패널 뒤에 본문이 비치거나 iOS 키보드 상승 시 배경이 스크롤되지 않도록 잠근다.
  useEffect(() => {
    if (!open || typeof window === 'undefined') return;
    const media = typeof window.matchMedia === 'function' ? window.matchMedia('(min-width: 48rem)') : null;
    if (media?.matches) return;

    const html = document.documentElement;
    const body = document.body;
    const scrollY = window.scrollY;
    const prev = {
      htmlOverflow: html.style.overflow,
      htmlOverscrollBehavior: html.style.overscrollBehavior,
      bodyOverflow: body.style.overflow,
      bodyPosition: body.style.position,
      bodyTop: body.style.top,
      bodyLeft: body.style.left,
      bodyRight: body.style.right,
      bodyWidth: body.style.width,
      bodyOverscrollBehavior: body.style.overscrollBehavior
    };

    const lock = () => {
      html.style.overflow = 'hidden';
      html.style.overscrollBehavior = 'none';
      body.style.overflow = 'hidden';
      body.style.position = 'fixed';
      body.style.top = `-${scrollY}px`;
      body.style.left = '0';
      body.style.right = '0';
      body.style.width = '100%';
      body.style.overscrollBehavior = 'none';
    };

    const unlock = () => {
      html.style.overflow = prev.htmlOverflow;
      html.style.overscrollBehavior = prev.htmlOverscrollBehavior;
      body.style.overflow = prev.bodyOverflow;
      body.style.position = prev.bodyPosition;
      body.style.top = prev.bodyTop;
      body.style.left = prev.bodyLeft;
      body.style.right = prev.bodyRight;
      body.style.width = prev.bodyWidth;
      body.style.overscrollBehavior = prev.bodyOverscrollBehavior;
      if (scrollY > 0) {
        try {
          window.scrollTo({ top: scrollY, behavior: 'instant' as ScrollBehavior });
        } catch {
          // jsdom 등 scrollTo 미구현 환경 무시
        }
      }
    };

    let locked = true;
    lock();

    const handleMediaChange = (event: MediaQueryListEvent) => {
      if (event.matches && locked) {
        locked = false;
        unlock();
      } else if (!event.matches && !locked) {
        locked = true;
        lock();
      }
    };

    media?.addEventListener('change', handleMediaChange);
    return () => {
      media?.removeEventListener('change', handleMediaChange);
      if (locked) unlock();
    };
  }, [open]);
  const messages = useSyncExternalStore(
    subscribeChatStore,
    () => (ledgerId ? readStoredMessages(ledgerId) : EMPTY_MESSAGES),
    () => EMPTY_MESSAGES
  );

  const lastReply = messages.at(-1);
  const lastUser = messages.findLast((message) => message.role === 'user');
  const activeImport = lastUser?.importJob;
  const pendingRequest = !lastReply?.drafts?.some((d) => d.saved) && lastReply?.role === 'assistant' && (lastReply.needsInput || lastReply.error) ? lastUser?.attachmentRequest : undefined;

  const { steps, index, current } = reviewSteps(messages.find((message) => message.id === activeDraftMessageId)?.drafts ?? []);
  const planQuery = useQuery({
    queryKey: ledgerPlanQueryKey(ledgerId ?? ''),
    queryFn: () => fetchLedgerPlan(ledgerId!),
    enabled: open && Boolean(ledgerId),
    staleTime: 30_000
  });
  const remainingCredits = planQuery.data?.credits.totalAvailable ?? null;
  const hasNoCredits = remainingCredits !== null && remainingCredits <= 0;
  const showLongChatTip = Boolean(ledgerId) && !hasNoCredits && !longChatTipDismissed && messages.length >= LONG_CHAT_TIP_THRESHOLD;

  const mutationKey = chatMutationKey(ledgerId);
  const isChatPending = useIsMutating({ mutationKey, exact: true }) > 0;

  const [preparing, setPreparing] = useState(false);
  useEffect(() => {
    if (ledgerId) void openChatFiles(ledgerId);
  }, [ledgerId]);
  const resetConversation = () => {
    if (!ledgerId || isChatPending || preparing) return;
    clearChatFiles(ledgerId);
    writeStoredMessages(ledgerId, []);
    setPreviousFiles([]);
    setSkipPrevious(false);
    setDraft('');
    setPendingFiles([]);
    setFileError(null);
    setActiveDraftMessageId(null);
    setLongChatTipDismissed(false);
  };

  const scrollWasOpenRef = useRef(false);
  useEffect(() => {
    if (!open || !mounted) {
      scrollWasOpenRef.current = false;
      return;
    }
    const container = scrollContainerRef.current;
    const isOpening = !scrollWasOpenRef.current;
    scrollWasOpenRef.current = true;

    if (!isOpening) {
      scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      return;
    }

    const scrollToBottom = () => {
      if (container) {
        container.scrollTop = container.scrollHeight;
        setShowScrollBottom(false);
      }
    };
    scrollToBottom();
    const rafId = window.requestAnimationFrame(scrollToBottom);
    const timerId = window.setTimeout(scrollToBottom, 250);
    const onImageLoad = () => scrollToBottom();
    const images = container ? Array.from(container.querySelectorAll('img')) : [];
    for (const img of images) {
      if (!img.complete) img.addEventListener('load', onImageLoad, { once: true });
    }
    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
      for (const img of images) {
        img.removeEventListener('load', onImageLoad);
      }
    };
  }, [messages, open, mounted]);

  const chatMutation = useMutation({
    mutationKey,
    mutationFn: async (payload: {
      continuing?: boolean;
      messageId: string;
      targetLedgerId: string;
      body: ChatWithAiAssistantRequest;
      files?: File[];
      jobId?: string;
      retry?: boolean;
      answer?: string;
    }) => {
      const base = `/ledgers/${payload.targetLedgerId}/ai`;
      const waitForVisible = async () => {
        if (typeof document === 'undefined' || !document.hidden) return;
        await new Promise<void>((resolve) => {
          const onVisible = () => {
            if (!document.hidden) {
              document.removeEventListener('visibilitychange', onVisible);
              resolve();
            }
          };
          document.addEventListener('visibilitychange', onVisible);
        });
      };
      const pollChatResult = async (requestId: string): Promise<AiChatResponseDto | null> => {
        for (let attempt = 0; attempt < 45; attempt += 1) {
          await waitForVisible();
          if (attempt > 0) await new Promise((resolve) => window.setTimeout(resolve, 2000));
          await waitForVisible();
          try {
            const { data } = await apiClient.get<{ status: 'missing' | 'pending' | 'done' | 'failed'; result?: AiChatResponseDto; message?: string }>(
              `${base}/chat-results/${encodeURIComponent(requestId)}?consume=1`,
              { errorNotice: 'handled' }
            );
            if (data.status === 'done' && data.result) return data.result;
            if (data.status === 'failed') throw new AiChatRecoveredFailureError(data.message ?? '꿀이의 답변을 받지 못했어요. 잠시 후 다시 시도해 주세요.');
            if (data.status === 'missing') return null;
          } catch (pollError) {
            if (pollError instanceof AiChatRecoveredFailureError) throw pollError;
            if (axios.isAxiosError(pollError) && pollError.response) return null;
          }
        }
        return null;
      };
      let result: AiChatResponseDto;
      if (payload.jobId) {
        result = (await apiClient.post<AiChatResponseDto>(base + '/imports/' + payload.jobId, { retry: payload.retry, answer: payload.answer }, { errorNotice: 'handled' })).data;
      } else {
        const requestId = payload.body.clientRequestId ?? crypto.randomUUID();
        const requestBody: ChatWithAiAssistantRequest = { ...payload.body, clientRequestId: requestId };
        try {
          if (payload.files && payload.files.length > 0) {
            const formData = new FormData();
            formData.append('payload', JSON.stringify(requestBody));
            for (const file of payload.files) {
              formData.append('files', file);
            }
            const { data } = await apiClient.post<AiChatResponseDto>(`/ledgers/${payload.targetLedgerId}/ai/chat-with-files`, formData, {
              headers: { 'Content-Type': 'multipart/form-data' },
              errorNotice: 'handled'
            });
            result = data;
          } else {
            result = (await apiClient.post<AiChatResponseDto>(base + '/chat', requestBody, { errorNotice: 'handled' })).data;
          }
          void apiClient.delete(`${base}/chat-results/${encodeURIComponent(requestId)}`, { errorNotice: 'handled' }).catch(() => undefined);
          if (!payload.files || payload.files.length === 0) return result;
        } catch (error) {
          // iOS PWA 백그라운드 전환 등으로 연결이 끊긴 경우 서버에 1시간 보관된 응답을 이어받는다.
          if (axios.isAxiosError(error) && !error.response) {
            await waitForVisible();
            const recovered = await pollChatResult(requestId);
            if (recovered) {
              result = recovered;
              if (!payload.files || payload.files.length === 0) return result;
            } else {
              throw error;
            }
          } else {
            throw error;
          }
        }
      }
      // 진행 상태는 가계부별 대화에 보관해 패널을 닫거나 새로고침해도 이어받는다.
      while (result.importJob) {
        const job = result.importJob;
        const current = readStoredMessages(payload.targetLedgerId);
        if (!current.some((m) => m.id === payload.messageId)) break;
        writeStoredMessages(
          payload.targetLedgerId,
          current.map((m) => (m.id === payload.messageId ? { ...m, importJob: job } : m))
        );
        if (job.status === 'review' || job.status === 'failed') break;
        if (job.status === 'running') await new Promise((resolve) => window.setTimeout(resolve, 1800));
        result = (await apiClient.post<AiChatResponseDto>(base + '/imports/' + job.id, {}, { errorNotice: 'handled' })).data;
      }
      return result;
    },
    onSuccess: (data, variables) => {
      const current = readStoredMessages(variables.targetLedgerId);
      if (!current.some((m) => m.id === variables.messageId)) return;
      const prior = current.at(-2);
      const responseId = crypto.randomUUID();
      const reviewDrafts: AiDraftReviewItem[] | null = data.drafts && data.drafts.length > 0 ? data.drafts.map((item) => ({ ...item, selected: !item.autoExcluded && !item.userExcluded })) : null;
      const revising = !!(
        prior?.drafts?.length &&
        prior.drafts.every((row) => row.kind === 'expense' && !row.recurring && !row.saved) &&
        reviewDrafts?.some((next) => next.sourceRowId && prior.drafts?.some((row) => (row.sourceRowId ?? row.id) === next.sourceRowId)) &&
        !variables.jobId &&
        (variables.continuing || !variables.files?.length)
      );
      if (revising && reviewDrafts && prior?.drafts) {
        const changes = new Map(reviewDrafts.map((row) => [row.sourceRowId, row]));
        const command = variables.body.messages.at(-1)?.content ?? '';
        const paymentOnly = !variables.files?.length && /결제수단|현금|카드|통장/.test(command) && !/금액|회차|정산|날짜|분류|상태/.test(command);
        const merged = prior.drafts.map((old) => {
          const patch = changes.get(old.sourceRowId ?? old.id);
          if (!patch) return old;
          changes.delete(old.sourceRowId ?? old.id);
          if (patch.userExcluded) return { ...old, selected: false, userExcluded: true };
          if (old.expenseDraft || !old.selected) return old;
          if (paymentOnly && (patch.cardId || patch.assetId)) return applyPayment(old, patch);
          const keepMethod =
            !patch.cardId &&
            !patch.assetId &&
            (!patch.paymentMethodName || patch.paymentMethodName === old.paymentMethodName) &&
            (!patch.paymentOwnerName || patch.paymentOwnerName === old.paymentOwnerName);
          return {
            ...old,
            ...patch,
            id: old.id,
            recoveries: patch.recoveries ?? old.recoveries,
            ...(old.installmentMonths && !patch.installmentMonths
              ? {
                  installmentMonths: old.installmentMonths,
                  installmentRound: old.installmentRound,
                  installmentPrincipal: old.installmentPrincipal,
                  installmentFee: old.installmentFee,
                  installmentKind: old.installmentKind,
                  reviewNote: old.reviewNote,
                  amount: old.amount
                }
              : {}),
            ...(keepMethod ? { cardId: old.cardId, assetId: old.assetId, paymentOwnerName: old.paymentOwnerName, paymentMethodName: old.paymentMethodName } : {})
          };
        });
        reviewDrafts.splice(0, reviewDrafts.length, ...merged, ...reviewDrafts.filter((d) => !d.sourceRowId || changes.has(d.sourceRowId)));
      }
      trackEvent('ai_assistant_response', {
        status: data.importJob?.status === 'failed' ? 'failed' : 'success',
        has_drafts: Boolean(reviewDrafts?.length),
        draft_count: reviewDrafts?.length ?? 0,
        action_count: data.actions?.length ?? 0,
        needs_input: Boolean(data.needsInput)
      });
      writeStoredMessages(variables.targetLedgerId, [
        ...current.map((m) =>
          revising && m === prior
            ? { ...m, drafts: undefined }
            : data.importJob && m.role === 'assistant' && m.importJob?.id === data.importJob.id
              ? { ...m, drafts: undefined, importJob: undefined }
              : m
        ),
        {
          id: responseId,
          role: 'assistant',
          unread: true,
          importJob: data.importJob,
          error: data.importJob?.status === 'failed',
          content: data.reply,
          needsInput: data.needsInput,
          actions: data.actions,
          navigation: data.navigation,
          createMonth: data.createMonth,
          ...(reviewDrafts ? { drafts: reviewDrafts } : {})
        }
      ]);
      if (reviewDrafts?.length && /검토(?:창| 화면)/.test(current.at(-1)?.content ?? '') && variables.targetLedgerId === ledgerId) setActiveDraftMessageId(responseId);
      if (data.importJob?.status === 'failed') return;
      if (typeof data.remainingCredits === 'number') {
        queryClient.setQueryData<Awaited<ReturnType<typeof fetchLedgerPlan>>>(ledgerPlanQueryKey(variables.targetLedgerId), (prev) =>
          prev ? { ...prev, credits: { ...prev.credits, totalAvailable: data.remainingCredits } } : prev
        );
      }
      void queryClient.invalidateQueries({ queryKey: ledgerPlanQueryKey(variables.targetLedgerId) });
    },
    onError: (error: unknown, variables) => {
      if (axios.isAxiosError(error) && error.response?.status === 401) return;
      const errorStatus = axios.isAxiosError(error) ? error.response?.status : undefined;
      const errorReason = axios.isAxiosError(error)
        ? errorStatus === 402
          ? 'credits_exhausted'
          : errorStatus === 504 || error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT'
            ? 'timeout'
            : !error.response
              ? 'network'
              : 'server_error'
        : 'unknown';
      trackEvent('ai_assistant_error', {
        ...(errorStatus !== undefined ? { status_code: errorStatus } : {}),
        reason: errorReason
      });
      if (axios.isAxiosError(error) && error.response?.status === 402) {
        void queryClient.invalidateQueries({ queryKey: ledgerPlanQueryKey(variables.targetLedgerId) });
      }
      const serverMessage = axios.isAxiosError<{ message?: string }>(error)
        ? error.response?.data?.message
        : error instanceof AiChatRecoveredFailureError
          ? error.message
          : undefined;
      let failure = '꿀이의 답변을 받지 못했어요. 잠시 후 다시 시도해 주세요.';
      if (axios.isAxiosError(error)) {
        if (error.response?.status === 504 || error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT') failure = '응답 대기 시간이 초과됐어요. 다시 시도해 주세요.';
        else if (!error.response) failure = '서버에 연결하지 못했어요. 네트워크 연결을 확인해 주세요.';
      }
      const current = readStoredMessages(variables.targetLedgerId);
      if (!current.some((m) => m.id === variables.messageId)) return;
      writeStoredMessages(variables.targetLedgerId, [
        ...current,
        {
          id: crypto.randomUUID(),
          role: 'assistant',
          unread: true,
          importJob: current.find((m) => m.id === variables.messageId)?.importJob,
          content: serverMessage ?? failure,
          error: true
        }
      ]);
    }
  });

  const { mutate: sendChat } = chatMutation;
  useEffect(() => {
    if (!ledgerId || lastReply?.role !== 'user' || !lastReply.importJob || queryClient.isMutating({ mutationKey: chatMutationKey(ledgerId), exact: true })) return;
    sendChat({ targetLedgerId: ledgerId, messageId: lastReply.id, jobId: lastReply.importJob.id, body: { messages: [] } });
  }, [ledgerId, lastReply, sendChat, queryClient]);

  useLayoutEffect(() => {
    if (open || !panelRef.current) return;
    const animations = panelRef.current.getAnimations?.() ?? [];
    let cancelled = false;
    void Promise.allSettled(animations.map((animation) => animation.finished)).then(() => {
      if (!cancelled) setMounted(false);
    });
    return () => {
      cancelled = true;
    };
  }, [open]);

  const voice = useVoiceRecorder({ ledgerId });

  if (open && !mounted) setMounted(true);
  if (!open && !mounted) return budgetAdjustmentOverlay;

  const suggestions = entrySource ? SUGGESTIONS_BY_SOURCE[entrySource] : DEFAULT_SUGGESTIONS;
  const canSend = Boolean(ledgerId) && !preparing && !isChatPending && !hasNoCredits;

  const appendFiles = async (incoming: FileList | File[]) => {
    const list = Array.from(incoming);
    if (list.length === 0) return;

    const optimized = await Promise.all(list.map((file) => optimizeUploadImage(file)));

    setPendingFiles((prev) => {
      if (prev.length + optimized.length > MAX_ATTACHMENTS) {
        setFileError(`파일은 한 번에 최대 ${MAX_ATTACHMENTS}개까지 첨부할 수 있어요.`);
        return prev;
      }

      const next = [...prev, ...optimized];
      const totalBytes = next.reduce((sum, file) => sum + file.size, 0);
      if (totalBytes > MAX_UPLOAD_TOTAL_BYTES) {
        setFileError('첨부 파일은 합산 4MB 이하만 보낼 수 있어요.');
        return prev;
      }

      setFileError(null);
      return next;
    });
  };

  const submitMessage = async (rawText: string) => {
    if (!ledgerId || preparing) return;
    setPreparing(true);
    try {
      const trimmed = rawText.trim();
      const expenses = !pendingFiles.length && lastReply?.drafts?.every((d) => d.kind === 'expense' && !d.recurring) ? lastReply.drafts : undefined;
      const pending = expenses?.filter((d) => !d.saved && !d.skippedAtSave) ?? [];
      if (lastReply && expenses && pending.length) {
        const command = trimmed.replace(/[\s.!?]/g, '');
        const select = /^전체선택(해줘)?$/.test(command);
        const exclude = /^(미확정|미완성|확인필요)(인)?(항목|거래|건)?(은|을)?(제외|빼)(해)?줘?$/.test(command);
        const view = /^(검토(창|화면)?(을|만)?(열|띄|보여)|((네가)?할수있는|가능한)(데이터|거래|것|건)?만(해|보여|열))/.test(command) && !/제외|수정|변경|결제|추가|\d/.test(command);
        const payment = /^(?:(?:나머지|그 외(?:의)? 항목|미확정(?: 항목)?)(?:은|는)?\s*)?(?:(?:전부|모두)\s*)?([^\s]+)의\s+(.+?)(?:으?로\s*(?:해|설정해|지정해|처리해)\s*줘)?[.!]*$/.exec(trimmed);
        const missing = pending.filter((d) => d.selected && !d.expenseDraft && !d.cardId && !d.assetId);
        let next = expenses;
        if (select || exclude) next = expenses.map((d) => (!pending.includes(d) ? d : { ...d, selected: select ? true : d.selected && !getDraftMissingFields(d).length }));
        if (payment && missing.length && !activeImport && (!previousFiles.length || previousFiles.every((f) => lastUser?.attachmentIds?.includes(f.id)))) {
          const [year, month] = missing[0]!.date.split('-').map(Number);
          if (year && month) {
            const [{ profiles }, { cards, accounts }] = await Promise.all([
              queryClient.fetchQuery(ledgerMemberProfilesQueryOptions(ledgerId)),
              queryClient.fetchQuery(monthlyExpensesQueryOptions(ledgerId, year, month))
            ]);
            if (readStoredMessages(ledgerId) !== messages) return;
            const owners = profiles.filter((p) => p.name === payment[1]);
            const matches = [...cards, ...accounts].filter(
              (m) =>
                owners.length === 1 && m.ownerMemberId === owners[0]!.id && m.status === 'active' && ('displayName' in m ? m.displayName : m.name).toLowerCase() === payment[2]!.trim().toLowerCase()
            );
            const method = matches.length === 1 ? matches[0] : undefined;
            if (method) {
              const paymentInfo: Partial<AiDraftReviewItem> =
                'displayName' in method
                  ? { cardId: method.id, hasPerformanceCondition: method.hasPerformanceCondition, includeInCardPerformance: null, status: method.cardType === 'credit' ? 'needs_preparation' : 'paid' }
                  : { assetId: method.id };
              next = expenses.map((d) => (missing.includes(d) ? applyPayment(d, { ...paymentInfo, paymentOwnerName: payment[1], paymentMethodName: payment[2]! }) : d));
            }
          }
        }
        if (view || next !== expenses) {
          if (next !== expenses)
            writeStoredMessages(
              ledgerId,
              messages.map((m) => (m === lastReply ? { ...m, drafts: next } : m))
            );
          setActiveDraftMessageId(lastReply.id);
          setDraft('');
          setPreviousFiles([]);
          return;
        }
      }
      const patchOnly =
        expenses &&
        pending.length &&
        !activeImport &&
        !expenses.some((d) => d.saved) &&
        previousFiles.every((file) => lastUser?.attachmentIds?.includes(file.id)) &&
        /결제수단|제외|현금|카드|통장|나머지|미확정/.test(trimmed) &&
        !/다시|파일|첨부|엑셀|원본|재분석|재등록/.test(trimmed);
      const reuseIds = !patchOnly && rawText === draft && !pendingFiles.length ? previousFiles.map((file) => file.id) : [];
      if (reuseIds.length > MAX_ATTACHMENTS) {
        setFileError(`한 번에 ${MAX_ATTACHMENTS}개까지 사용할 수 있어요. 대화에서 필요한 파일명을 눌러 주세요.`);
        return;
      }
      const filesToSend = reuseIds.length ? (await Promise.all(reuseIds.map((id) => restoreChatFile(ledgerId, id)))).filter((file): file is File => !!file) : pendingFiles;
      if (reuseIds.length !== 0 && filesToSend.length !== reuseIds.length) {
        setFileError('이전 파일을 불러올 수 없어요. 다시 첨부해 주세요.');
        return;
      }
      if (filesToSend.reduce((sum, file) => sum + file.size, 0) > MAX_UPLOAD_TOTAL_BYTES) {
        setFileError('첨부 파일은 합산 4MB 이하만 보낼 수 있어요.');
        return;
      }
      const attachmentPrompt =
        entrySource === 'fixed-income'
          ? '첨부한 파일에서 고정 수입 등록 초안을 만들어 주세요.'
          : entrySource === 'fixed-expense'
            ? '첨부한 파일에서 고정 지출 등록 초안을 만들어 주세요.'
            : DEFAULT_ATTACHMENT_PROMPT;
      const sameFiles = reuseIds.length
        ? reuseIds.every((id) => lastUser?.attachmentIds?.includes(id))
        : pendingFiles.length > 0 && pendingFiles.length === lastUser?.attachments?.length && pendingFiles.every((file, index) => file.name === lastUser?.attachments?.[index]);
      const continuing = sameFiles ? pendingRequest : undefined;
      const content = trimmed || (filesToSend.length > 0 ? (continuing ?? attachmentPrompt) : '');
      if (!content || !ledgerId || hasNoCredits || queryClient.isMutating({ mutationKey, exact: true })) return;

      const messageId = crypto.randomUUID();
      const attachmentIds = filesToSend.length ? await rememberChatFiles(ledgerId, messageId, filesToSend) : [];
      if (filesToSend.length && readStoredMessages(ledgerId) !== messages) return;
      // 말풍선 외에 사용자가 본 카드도 대화 문맥에 포함한다. ID·버전은 재사용하지 않고 서버에서 다시 조회한다.
      const followUp = continuing && continuing !== content ? `원래 요청: ${continuing}\n추가 답변: ${content}` : content;
      const historyForRequest = [
        ...messages
          .filter((item) => !item.error)
          .flatMap((item) => {
            if (item === lastReply && expenses && !activeImport && (patchOnly || /정산|회차|할부|그거|그것|변경|수정|정정/.test(trimmed)) && !filesToSend.length && !expenses.some((d) => d.saved)) {
              const parts = ['직전 검토 초안 중 수정 후보 [행ID,일자,거래처,금액,실사용자,소유자,결제수단,미확정]. 바뀐 행만 반환하고 행ID를 유지하세요.'];
              for (const d of pending) {
                if (!d.selected || d.expenseDraft) continue;
                const fields = getDraftMissingFields(d);
                if (!fields.length && !trimmed.includes(d.title)) continue;
                const line = JSON.stringify([d.sourceRowId ?? d.id, d.date, d.title, d.amount, d.memberName, d.paymentOwnerName, d.paymentMethodName, fields]);
                if (parts.at(-1)!.length + line.length >= 2000) parts.push(line);
                else parts[parts.length - 1] += '\n' + line;
              }
              if (parts.length > 1 || parts[0]!.includes('\n')) return parts.map((content) => ({ role: item.role, content }));
            }
            if (item.role !== 'assistant' || !item.actions?.length) return { role: item.role, content: item.content.slice(0, 2000) };
            const context = item.actions.map((action) => {
              const { operation, title, detail, amount, changes } = actionSummary(action);
              return [
                action.outcome === 'saved' ? '저장 완료' : action.outcome === 'skipped' ? '건너뜀' : action.reason ? '진행 불가' : '검토 제안',
                operation,
                title,
                action.month,
                action.kind === 'aiPersonal' || action.kind === 'aiShared' || action.kind === 'invite' ? undefined : detail,
                amount,
                changes?.map((c) => c.field + ' ' + c.from + ' → ' + c.to).join(', '),
                action.reason
              ]
                .filter(Boolean)
                .join(' · ');
            });
            return { role: item.role, content: [item.content, ...context].join('\n').slice(0, 2000) };
          }),
        { role: 'user' as const, content: followUp.length <= 2000 ? followUp : content }
      ].slice(-20);

      // 추가 질문이 길어져 최초 요청이 대화 한도를 벗어나도 작업 목적을 보존한다.
      if (continuing && followUp.length > 2000 && !historyForRequest.some((item) => item.role === 'user' && item.content === continuing)) {
        historyForRequest.splice(0, 1, { role: 'user', content: continuing });
      }

      writeStoredMessages(ledgerId, [
        ...messages,
        {
          id: messageId,
          role: 'user',
          content,
          ...(filesToSend.length > 0 ? { attachmentIds, attachmentRequest: continuing ?? content, attachments: filesToSend.map((f) => f.name) } : {})
        }
      ]);
      setPreviousFiles([]);
      setSkipPrevious(false);
      setDraft('');
      setPendingFiles([]);
      setFileError(null);
      trackEvent('ai_assistant_send', {
        has_files: filesToSend.length > 0,
        file_count: filesToSend.length,
        is_retry: Boolean(continuing && activeImport && reuseIds.length && activeImport.status === 'failed'),
        entry_source: entrySource ?? 'default',
        current_path: pathname
      });
      chatMutation.mutate({
        continuing: !!continuing,
        messageId,
        targetLedgerId: ledgerId,
        ...(continuing && activeImport && reuseIds.length ? { jobId: activeImport.id, answer: trimmed, retry: activeImport.status === 'failed' } : {}),
        body: {
          messages: historyForRequest,
          ...(entrySource ? { entrySource } : {}),
          ...(pathname ? { currentPath: pathname } : {})
        },
        ...(filesToSend.length > 0 ? { files: filesToSend } : {})
      });
    } catch {
      setFileError('파일을 불러올 수 없어요. 다시 첨부해 주세요.');
    } finally {
      setPreparing(false);
    }
  };

  const handleVoiceTranscribed = (text: string) => {
    if (!draft.trim() && pendingFiles.length === 0) {
      void submitMessage(text);
      return;
    }
    setDraft((prev) => (prev.trim() ? `${prev.trim()} ${text}` : text));
  };
  const isVoiceBusy = voice.status !== 'idle';
  const voiceElapsedLabel = `${Math.floor(voice.elapsedSec / 60)}:${String(voice.elapsedSec % 60).padStart(2, '0')}`;

  const handleDragEnter = (event: React.DragEvent<HTMLElement>) => {
    if (!canSend || !event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    dragDepthRef.current += 1;
    setIsDraggingFiles(true);
  };

  const handleDragOver = (event: React.DragEvent<HTMLElement>) => {
    if (!canSend || !event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
  };

  const handleDragLeave = (event: React.DragEvent<HTMLElement>) => {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setIsDraggingFiles(false);
  };

  const handleDrop = (event: React.DragEvent<HTMLElement>) => {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    dragDepthRef.current = 0;
    setIsDraggingFiles(false);
    if (!canSend) return;
    if (event.dataTransfer.files.length > 0) appendFiles(event.dataTransfer.files);
  };

  return (
    <section
      ref={panelRef}
      id="ai-chat-panel"
      inert={!open}
      data-state={open ? 'open' : 'closed'}
      aria-label="AI 비서 꿀이 대화"
      style={panelStyle}
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={cn(
        'fixed inset-x-0 top-[var(--demo-banner-height,0px)] bottom-0 z-30 flex min-h-0 flex-col border border-border bg-surface-elevated text-foreground shadow-xl max-md:pb-[calc(var(--spacing-bottom-nav)+env(safe-area-inset-bottom))] max-md:motion-safe:data-[state=open]:animate-sheet-in-bottom max-md:motion-safe:data-[state=closed]:animate-sheet-out-bottom md:inset-auto md:top-[calc(var(--demo-banner-height,0px)+1rem)] md:left-[calc(4.75rem+1rem)] md:h-[min(48rem,calc(100dvh-2rem-var(--demo-banner-height,0px)))] md:w-[min(27rem,calc(100vw-2rem))] md:overflow-hidden md:rounded-xl lg:left-[calc(14.75rem+1rem)]',
        interacting && 'select-none'
      )}
    >
      {isDraggingFiles && canSend ? (
        <div className="pointer-events-none absolute inset-2 z-20 flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-primary bg-primary-tint/90 p-6 text-center text-primary">
          <Upload aria-hidden="true" className="size-8" />
          <p className="text-sm font-bold">여기에 파일을 놓아 첨부하세요</p>
          <p className="text-xs">영수증·결제 캡처 이미지, PDF, CSV, HTML/XLS/XLSX 표 파일 (최대 5개)</p>
        </div>
      ) : null}
      <header {...dragHandlers} className="flex shrink-0 items-center gap-3 border-b border-border px-4 py-3 md:cursor-grab md:touch-none md:select-none md:active:cursor-grabbing">
        <span className="flex size-10 items-center justify-center rounded-full bg-primary-tint text-primary">
          <Sparkles aria-hidden="true" className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-bold">AI 비서 꿀이</h2>
          {ledgerName ? <p className="truncate text-xs text-muted-foreground">{ledgerName}</p> : null}
        </div>
        {hasCustomFrame ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button type="button" variant="ghost" size="icon" aria-label="기본 위치·크기로 되돌리기" onClick={resetFrame}>
                <PanelLeft aria-hidden="true" className="size-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent align="end">기본 위치·크기로 되돌리기</TooltipContent>
          </Tooltip>
        ) : null}
        {messages.length > 0 && ledgerId ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button type="button" variant="ghost" size="icon" aria-label="대화 지우기" disabled={isChatPending} onClick={resetConversation}>
                <RotateCcw aria-hidden="true" className="size-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent align="end">새 대화 시작 (대화가 길어지면 초기화해 크레딧 소모를 줄일 수 있어요)</TooltipContent>
          </Tooltip>
        ) : null}
        <Button type="button" variant="ghost" size="icon" aria-label="AI 비서 꿀이 닫기" onClick={onClose}>
          <X aria-hidden="true" className="size-5" />
        </Button>
      </header>

      <div className="relative flex min-h-0 flex-1 flex-col">
        <div
          ref={scrollContainerRef}
          onScroll={(event) => {
            const el = event.currentTarget;
            setShowScrollBottom(el.scrollHeight - el.scrollTop - el.clientHeight > 120);
          }}
          className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain p-4"
          aria-live="polite"
        >
        {messages.length === 0 ? (
          <div className="my-auto flex flex-col items-center gap-3 text-center">
            <Image src="/kkuli.webp" alt="" width={48} height={48} unoptimized className="size-12 shrink-0 object-contain" />
            <div>
              <p className="font-bold">안녕하세요, AI 비서 꿀이예요!</p>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                수입·지출·예산을 조회하거나
                <br />
                거래 내역 파일을 정리할 수 있어요.
              </p>
            </div>
            <div className="mt-2 flex flex-wrap justify-center gap-2">
              {suggestions.map((suggestion) => (
                <Button key={suggestion} type="button" variant="outline" size="sm" disabled={!canSend} onClick={() => submitMessage(suggestion)}>
                  {suggestion}
                </Button>
              ))}
            </div>
          </div>
        ) : (
          <>
            {messages.map((message) => (
              <div key={message.id} className="flex flex-col gap-2">
                {message.role === 'user' ? (
                  <div className="ml-auto flex max-w-[85%] flex-col items-end gap-1.5">
                    {message.attachments && message.attachments.length > 0 ? (
                      <div className="flex flex-wrap justify-end gap-1.5">
                        {message.attachments.map((fileName, idx) => (
                          <SentAttachmentItem
                            key={`${fileName}-${idx}`}
                            ledgerId={ledgerId ?? null}
                            attachmentId={message.attachmentIds?.[idx]}
                            fileName={fileName}
                            canSend={canSend}
                            onReattach={(file) => {
                              if (!pendingFiles.includes(file)) appendFiles([file]);
                            }}
                            onMissingFile={() => setFileError('이전 파일을 불러올 수 없어요. 다시 첨부해 주세요.')}
                            onPreview={(clicked) => {
                              if (!clicked.file.type.startsWith('image/') || !ledgerId || !message.attachmentIds || message.attachmentIds.length <= 1) {
                                setImagePreview(clicked);
                                return;
                              }
                              const clickedAttachmentId = message.attachmentIds[idx];
                              void Promise.all(
                                message.attachmentIds.map(async (id) => ({ id, file: await restoreChatFile(ledgerId, id) }))
                              ).then((entries) => {
                                const imageItems = entries
                                  .filter((entry): entry is { id: string; file: File } => Boolean(entry.file?.type.startsWith('image/')))
                                  .map((entry) => ({ id: entry.id, file: entry.file, reattachFile: entry.file }));
                                const startIndex = imageItems.findIndex((item) => item.id === clickedAttachmentId);
                                if (imageItems.length > 1 && startIndex >= 0) {
                                  const items = imageItems.map(({ file, reattachFile }) => ({ file, reattachFile }));
                                  setImagePreview({ ...items[startIndex]!, items, index: startIndex });
                                } else {
                                  setImagePreview(clicked);
                                }
                              });
                            }}
                          />
                        ))}
                      </div>
                    ) : null}
                    <div className="rounded-xl bg-primary px-3 py-2 text-sm whitespace-pre-wrap break-words text-primary-foreground">{message.content}</div>
                  </div>
                ) : (
                  <div className="mr-auto flex w-full min-w-0 max-w-full flex-col items-start gap-2">
                    <div
                      className={
                        message.error
                          ? 'rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm leading-relaxed whitespace-pre-wrap break-words text-destructive'
                          : 'min-w-0 max-w-full rounded-xl bg-muted px-3 py-2.5 has-[table]:w-full has-[figure]:w-full'
                      }
                    >
                      {message.error ? message.content : <AssistantMessageBody content={message.content} />}
                    </div>
                    {message === lastReply && message.error && message.importJob && lastUser && ledgerId && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={isChatPending}
                        onClick={() => sendChat({ targetLedgerId: ledgerId, messageId: lastUser.id, jobId: message.importJob?.id, retry: true, body: { messages: [] } })}
                      >
                        분석 이어서 진행
                      </Button>
                    )}
                    {open && ledgerId && message.createMonth && message === messages.at(-1) ? (
                      <AiMonthPreview
                        ledgerId={ledgerId}
                        monthKey={message.createMonth}
                        onCreated={(content) =>
                          writeStoredMessages(
                            ledgerId,
                            readStoredMessages(ledgerId).map((item) => (item.id === message.id ? { ...item, content, createMonth: undefined } : item))
                          )
                        }
                      />
                    ) : null}
                    {open && ledgerId && message.actions?.length ? (
                      <AiActionReview
                        ledgerId={ledgerId}
                        items={message.actions}
                        onIncomeBudgetChanged={(affectedMonths, preferredMonthKey, role) => {
                          void promptBudgetAdjustment(affectedMonths, preferredMonthKey, role);
                        }}
                        onClose={onClose}
                        onChange={(actions) =>
                          writeStoredMessages(
                            ledgerId,
                            readStoredMessages(ledgerId).map((row) => (row.id === message.id ? { ...row, actions } : row))
                          )
                        }
                      />
                    ) : null}
                    {message.drafts?.length ? (
                      <DraftSummary
                        drafts={message.drafts}
                        onReview={() => {
                          trackEvent('ai_draft_review_open', { draft_count: message.drafts?.length ?? 0 });
                          setActiveDraftMessageId(message.id);
                        }}
                        onOpenSavedItem={
                          ledgerId
                            ? (item) => {
                                if (item.recurring) {
                                  router.push(item.kind === 'income' ? '/income/fixed' : '/expenses/fixed');
                                  onClose();
                                  return;
                                }
                                const month = item.date.slice(0, 7);
                                const targetPath = item.kind === 'income' ? '/income' : '/expenses';
                                requestAssistantReview(ledgerId, {
                                  kind: item.kind === 'income' ? 'incomeEdit' : 'expenseEdit',
                                  label: item.title,
                                  targetId: editTarget(item) ?? null,
                                  field: null,
                                  month,
                                  unit: null,
                                  mode: null,
                                  value: null,
                                  lookup: { date: item.date, title: item.title, amount: item.amount ?? null }
                                });
                                if (pathname !== targetPath) {
                                  router.push(`${targetPath}?month=${month}`);
                                }
                                onClose();
                              }
                            : undefined
                        }
                        onNavigate={(path) => {
                          router.push(path);
                          onClose();
                        }}
                      />
                    ) : null}
                    {message.navigation && !message.drafts?.some((item) => item.saved) ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          router.push(message.navigation!.path);
                          onClose();
                        }}
                      >
                        <ArrowUpRight aria-hidden="true" className="size-3.5" />
                        {message.navigation.label}으로 이동
                      </Button>
                    ) : null}
                  </div>
                )}
              </div>
            ))}
            {isChatPending ? (
              <div className="mr-auto inline-flex items-center gap-2 rounded-xl bg-muted px-3 py-2 text-sm text-muted-foreground" role="status" aria-label="AI 응답 생성 중">
                <Loader2 aria-hidden="true" className="size-4 animate-spin" />
                <span>
                  {activeImport && activeImport.status !== 'review'
                    ? activeImport.completed === activeImport.total
                      ? '원본 및 기존 지출과 대조하고 있어요…'
                      : `거래 분석 중 · ${activeImport.completed} / ${activeImport.total}건 (${Math.floor((activeImport.completed / activeImport.total) * 100)}%)`
                    : '답변을 정리하고 있어요…'}
                </span>
              </div>
            ) : null}
            <div ref={scrollEndRef} />
          </>
        )}
        </div>
        {showScrollBottom && messages.length > 0 ? (
          <button
            type="button"
            aria-label="최하단으로 이동"
            onClick={() => {
              const container = scrollContainerRef.current;
              if (container) container.scrollTo({ top: container.scrollHeight, behavior: 'smooth' });
            }}
            className="absolute bottom-3 left-1/2 z-10 inline-flex size-9 -translate-x-1/2 cursor-pointer items-center justify-center rounded-full border border-border bg-surface-elevated/95 text-foreground shadow-md backdrop-blur-sm transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
          >
            <ChevronDown aria-hidden="true" className="size-4" />
          </button>
        ) : null}
      </div>

      <div className="shrink-0 border-t border-border p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] md:pb-3">
        {!ledgerId ? <p className="mb-2 text-xs text-muted-foreground">가계부를 선택한 뒤 꿀이와 대화할 수 있어요.</p> : null}
        {hasNoCredits ? (
          <NoticeBox variant="error" className="mb-2 items-center py-2">
            <div className="flex items-center justify-between gap-2">
              <span className="min-w-0 flex-1">
                {planQuery.data?.plan === 'free'
                  ? planQuery.data.trialEligible
                    ? '무료 체험 이용권이 있어요.'
                    : '무료 플랜은 플랜 업그레이드 후 AI를 이용할 수 있어요.'
                  : 'AI 크레딧이 모두 소진되었어요.'}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 shrink-0 px-2 text-xs"
                onClick={() => {
                  router.push('/settings/ledger');
                  onClose();
                }}
              >
                {planQuery.data?.plan === 'free' && planQuery.data.trialEligible ? '사용하러 가기' : '플랜·크레딧 관리'}
              </Button>
            </div>
          </NoticeBox>
        ) : null}
        {showLongChatTip ? (
          <NoticeBox variant="info" className="mb-2 py-2">
            <div className="flex items-center justify-between gap-2">
              <span className="min-w-0 flex-1">대화가 길어지면 크레딧 소모가 늘어날 수 있어요.</span>
              <div className="flex shrink-0 items-center gap-1">
                <Button type="button" variant="outline" size="sm" className="h-7 px-2 text-xs" disabled={isChatPending} onClick={resetConversation}>
                  새 대화 시작
                </Button>
                <Button type="button" variant="ghost" size="icon" className="size-7" aria-label="안내 닫기" onClick={() => setLongChatTipDismissed(true)}>
                  <X aria-hidden="true" className="size-3.5" />
                </Button>
              </div>
            </div>
          </NoticeBox>
        ) : null}
        {fileError ? (
          <NoticeBox variant="error" className="mb-2 py-2">
            <div className="flex items-center justify-between gap-2">
              <span>{fileError}</span>
              <Button type="button" variant="ghost" size="icon" className="size-6 shrink-0" aria-label="오류 닫기" onClick={() => setFileError(null)}>
                <X aria-hidden="true" className="size-3.5" />
              </Button>
            </div>
          </NoticeBox>
        ) : null}
        <div className="rounded-xl border border-border-strong bg-card p-2 focus-within:border-primary">
          {!pendingFiles.length && previousFiles.length > 0 && (
            <div className="mb-2 flex flex-wrap items-center gap-1.5 px-1 text-xs text-muted-foreground">
              이전 첨부 사용
              {previousFiles.map((file) => (
                <Badge key={file.id} variant="neutral" size="md" className="max-w-[13rem] gap-1 pr-1">
                  <span className="truncate">{file.name}</span>
                  <button
                    type="button"
                    aria-label={file.name + ' 재사용 취소'}
                    className="inline-flex size-4 shrink-0 items-center justify-center rounded-full hover:bg-background/60"
                    onClick={() => {
                      setSkipPrevious(true);
                      setPreviousFiles((items) => items.filter((item) => item.id !== file.id));
                    }}
                  >
                    <X aria-hidden="true" className="size-3" />
                  </button>
                </Badge>
              ))}
            </div>
          )}
          {pendingFiles.length > 0 ? (
            <div className="mb-2 flex flex-wrap items-center gap-2 px-1">
              {pendingFiles.map((file, idx) =>
                file.type.startsWith('image/') ? (
                  <PendingImageThumb
                    key={`${file.name}-${file.size}-${idx}`}
                    file={file}
                    onRemove={() => setPendingFiles((prev) => prev.filter((_, i) => i !== idx))}
                    onPreview={(clicked) => {
                      const imageFiles = pendingFiles.filter((pending) => pending.type.startsWith('image/'));
                      if (clicked.file.type.startsWith('image/') && imageFiles.length > 1) {
                        const items = imageFiles.map((pending) => ({ file: pending }));
                        const startIndex = imageFiles.indexOf(clicked.file);
                        setImagePreview({ file: clicked.file, items, index: startIndex >= 0 ? startIndex : 0 });
                        return;
                      }
                      setImagePreview(clicked);
                    }}
                  />
                ) : (
                  <Badge key={`${file.name}-${file.size}-${idx}`} variant="neutral" size="md" className="max-w-[13rem] gap-1 pr-1">
                    <button
                      type="button"
                      aria-label={`${file.name} 미리보기`}
                      title="미리보기"
                      onClick={() => setImagePreview({ file })}
                      className="inline-flex min-w-0 cursor-pointer items-center gap-1 truncate"
                    >
                      <FileText aria-hidden="true" className="size-3 shrink-0" />
                      <span className="truncate">{file.name}</span>
                    </button>
                    <button
                      type="button"
                      aria-label={`${file.name} 첨부 제거`}
                      className="ml-0.5 inline-flex size-4 shrink-0 cursor-pointer items-center justify-center rounded-full hover:bg-background/60"
                      onClick={() => setPendingFiles((prev) => prev.filter((_, i) => i !== idx))}
                    >
                      <X aria-hidden="true" className="size-2.5" />
                    </button>
                  </Badge>
                )
              )}
            </div>
          ) : null}
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept={ACCEPTED_FILE_ATTR}
            aria-label="첨부 파일 선택"
            className="hidden"
            onChange={(event) => {
              if (event.target.files) appendFiles(event.target.files);
              event.target.value = '';
            }}
          />
          <textarea
            aria-label="AI 비서 꿀이 메시지 입력"
            aria-describedby={reviewNoticeId}
            enterKeyHint={isDesktop ? 'send' : 'enter'}
            value={draft}
            disabled={!canSend || isVoiceBusy}
            onChange={(event) => {
              const text = event.target.value;
              setDraft(text);
              if (!text.trim()) {
                setSkipPrevious(false);
                setPreviousFiles([]);
              } else if (ledgerId && !skipPrevious) setPreviousFiles(previousAttachments(ledgerId, text, lastUser?.attachmentIds, Boolean(pendingRequest)));
            }}
            onPaste={(event) => {
              if (!canSend) return;
              const items = Array.from(event.clipboardData?.items ?? []);
              const pastedFiles = items
                .filter((item) => item.kind === 'file')
                .map((item) => item.getAsFile())
                .filter((file): file is File => Boolean(file));
              if (pastedFiles.length > 0) {
                event.preventDefault();
                appendFiles(pastedFiles);
              }
            }}
            onKeyDown={(event) => {
              // 모바일에서는 키보드 Enter를 개행으로 두고, 화면의 전송 버튼으로 보낸다.
              if (isDesktop && event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                submitMessage(draft);
              }
            }}
            placeholder="조회, 등록 요청 또는 영수증·카드 파일 첨부"
            rows={1}
            className="block max-h-32 min-h-7 w-full resize-none bg-transparent px-1 py-1 [field-sizing:content] text-base md:text-sm text-foreground placeholder:text-muted-foreground focus:outline-none disabled:cursor-not-allowed"
          />
          <div className="flex items-center justify-between gap-2">
            {voice.status === 'recording' ? (
              <div className="flex min-w-0 flex-1 items-center gap-2 pl-1 text-xs font-semibold text-foreground tabular-nums" role="status" aria-live="polite">
                <span className="size-2 shrink-0 animate-pulse rounded-full bg-destructive" aria-hidden="true" />
                <span className="truncate">녹음 중 {voiceElapsedLabel}</span>
              </div>
            ) : voice.status === 'transcribing' ? (
              <div className="flex min-w-0 flex-1 items-center gap-1.5 pl-1 text-xs font-medium text-muted-foreground" role="status" aria-live="polite">
                <Loader2 aria-hidden="true" className="size-3.5 shrink-0 animate-spin text-primary" />
                <span className="truncate">음성 변환 중…</span>
              </div>
            ) : (
              <div className="flex items-center gap-0.5">
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button type="button" variant="ghost" size="icon" aria-label="파일 첨부" disabled={!canSend} onClick={() => fileInputRef.current?.click()}>
                      <Paperclip aria-hidden="true" className="size-4" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent align="start">영수증·캡처 이미지, PDF, CSV, HTML/XLS/XLSX 파일 첨부 (드래그앤드롭·붙여넣기 지원)</TooltipContent>
                </Tooltip>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button type="button" variant="ghost" size="icon" aria-label="음성 입력" disabled={!canSend} onClick={() => void voice.start(handleVoiceTranscribed)}>
                      <Mic aria-hidden="true" className="size-4" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent align="start">음성으로 말해서 바로 보내기 (최대 60초)</TooltipContent>
                </Tooltip>
              </div>
            )}
            <div className="flex items-center gap-2">
              {voice.status === 'recording' ? (
                <>
                  <Button type="button" variant="ghost" size="icon" aria-label="음성 녹음 취소" onClick={voice.cancel}>
                    <X aria-hidden="true" className="size-4" />
                  </Button>
                  <Button type="button" size="icon" aria-label="음성 녹음 완료" onClick={voice.stop}>
                    <Check aria-hidden="true" className="size-4" />
                  </Button>
                </>
              ) : (
                <>
                  {remainingCredits !== null ? (
                    <Badge variant={hasNoCredits ? 'destructive' : 'wine'} size="md" className="gap-1 tabular-nums">
                      <Coins aria-hidden="true" className="size-3" />
                      잔여 {remainingCredits.toLocaleString()}C
                    </Badge>
                  ) : null}
                  <Button
                    type="button"
                    size="icon"
                    aria-label="메시지 보내기"
                    disabled={!canSend || isVoiceBusy || (!draft.trim() && pendingFiles.length === 0)}
                    onClick={() => submitMessage(draft)}
                  >
                    <ArrowUp aria-hidden="true" className="size-4" />
                  </Button>
                </>
              )}
            </div>
          </div>
        </div>
        {/* 대화가 길어져도 입력창 아래에 한 번만 표시한다. */}
        <p id={reviewNoticeId} className="mt-2 text-center text-xs leading-relaxed text-balance text-muted-foreground break-keep">
          AI는 실수할 수 있어요. 저장 전 내용을 확인해 주세요.
        </p>
      </div>
      {open && ledgerId && activeDraftMessageId && current ? (
        <AiDraftReviewModal
          key={activeDraftMessageId + ':' + current.key}
          open
          ledgerId={ledgerId}
          items={current.items}
          importMode={Boolean(messages.find((m) => m.id === activeDraftMessageId)?.importJob)}
          progress={steps.length > 1 ? <AiDraftProgress steps={steps} index={index} /> : undefined}
          onChangeItems={(nextDrafts) => {
            // 검토 모달은 현재 유형만 돌려준다. 다른 유형의 진행 상태와 원래 순서를 유지하도록 초안 ID로 병합한다.
            const updated = new Map(nextDrafts.map((row) => [row.id, row]));
            writeStoredMessages(
              ledgerId,
              readStoredMessages(ledgerId).map((message) => (message.id === activeDraftMessageId ? { ...message, drafts: message.drafts?.map((row) => updated.get(row.id) ?? row) } : message))
            );
            if (nextDrafts.every((row) => row.saved || row.skippedAtSave)) setActiveDraftMessageId(index + 1 < steps.length ? activeDraftMessageId : null);
          }}
          onIncomeBudgetChanged={(affectedMonths, preferredMonthKey, role) => {
            void promptBudgetAdjustment(affectedMonths, preferredMonthKey, role);
          }}
          onClose={() => setActiveDraftMessageId(null)}
        />
      ) : null}
      {budgetAdjustmentOverlay}
      {imagePreview ? (
        <ChatImagePreviewOverlay
          preview={imagePreview}
          canReattach={canSend}
          onClose={() => setImagePreview(null)}
          onReattach={(file) => {
            if (!pendingFiles.includes(file)) appendFiles([file]);
          }}
        />
      ) : null}
      {isDesktop
        ? RESIZE_HANDLES.map(({ direction, className }) => <div key={direction} aria-hidden="true" {...createResizeHandlers(direction)} className={cn('absolute z-10 touch-none', className)} />)
        : null}
    </section>
  );
};
