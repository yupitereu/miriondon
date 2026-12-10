'use client';

import { dialog } from '@repo/ui-composition';
import { Badge, Button, cn } from '@repo/ui-core';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, ChevronRight, CreditCard, Repeat, Sparkles, Tags, Users, X } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';

import { apiClient } from '@/shared/api';
import type { SettlementOnboardingStateDto } from '@/shared/types';

const CHECKLIST_ITEMS = [
  { id: 'members', label: '구성원 · 초대 관리', description: '혼자 쓰거나 가족·배우자를 초대해 함께 기록해요.', href: '/settings/ledger', icon: Users },
  { id: 'cards', label: '보유 자산 · 카드 등록', description: '예적금·투자·대출과 신용·체크카드를 등록해요.', href: '/settings/assets', icon: CreditCard },
  { id: 'fixed', label: '고정 수입 · 지출 등록', description: '급여, 월세, 구독료를 미리 넣어둬요.', href: '/settings/fixed', icon: Repeat },
  { id: 'budget', label: '분류 · 기본 예산 맞추기', description: '월별 기본 예산을 분류별로 정해요.', href: '/settings/budget', icon: Tags }
] as const;

/**
 * 초기 가계부 설정 진행 상태를 표시하고 체크·닫기 상태를 서버 DB(`app.ledgers`)와 동기화하는 시작 가이드 카드.
 */
export const SettlementOnboardingChecklist = ({ ledgerId, hasCards, onboarding }: { ledgerId: string; hasCards: boolean; onboarding: SettlementOnboardingStateDto }) => {
  const queryClient = useQueryClient();
  // 네트워크 응답 전에도 즉각적인 UI 반응을 유지하기 위해 가계부별 낙관적 상태를 함께 보관한다.
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(() => new Set());
  const [checkedByLedger, setCheckedByLedger] = useState<Record<string, string[]>>({});

  const updateMutation = useMutation({
    mutationFn: async (payload: { checkedSteps?: string[]; dismissed?: boolean }) => (await apiClient.patch(`/ledgers/${ledgerId}/settlement/onboarding`, payload)).data,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['settlement'] });
    }
  });

  if (onboarding.dismissedAt !== null || dismissedIds.has(ledgerId)) return null;

  // 카드가 이미 등록된 가계부는 서버 저장값과 무관하게 '보유 자산 · 카드 등록' 단계를 자동 완료 처리한다.
  const baseSteps = Array.from(new Set([...onboarding.checkedSteps, ...(hasCards ? ['cards'] : [])]));
  const currentList = checkedByLedger[ledgerId] ?? baseSteps;
  const completedIds = new Set(currentList);
  const doneCount = CHECKLIST_ITEMS.filter((item) => completedIds.has(item.id)).length;

  const toggleItem = async (id: string) => {
    const next = new Set(completedIds);
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
    const nextList = [...next];
    setCheckedByLedger((prev) => ({ ...prev, [ledgerId]: nextList }));

    if (nextList.length === CHECKLIST_ITEMS.length) {
      updateMutation.mutate({ checkedSteps: nextList, dismissed: true });
      await dialog.alert({
        title: '가계부 설정이 끝났어요',
        description: '이제 본격적으로 가계부를 활용해 보세요.\n필요한 항목은 언제든 가계부 설정에서 바꿀 수 있어요.'
      });
      setDismissedIds((prev) => new Set(prev).add(ledgerId));
      return;
    }

    updateMutation.mutate({ checkedSteps: nextList });
  };

  const handleDismiss = () => {
    setDismissedIds((prev) => new Set(prev).add(ledgerId));
    updateMutation.mutate({ dismissed: true });
  };

  return (
    <section aria-label="가계부 시작 가이드" className="rounded-xl border border-primary/40 bg-primary-tint/45 p-4 shadow-sm sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span aria-hidden="true" className="inline-flex size-6 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Sparkles className="size-3.5" />
            </span>
            <h2 className="text-sm font-bold text-foreground sm:text-base">가계부 시작 가이드</h2>
            <Badge variant="wine" className="tabular-nums">
              {doneCount} / {CHECKLIST_ITEMS.length} 완료
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground break-keep">필요한 항목만 천천히 설정해도 괜찮아요. 완료한 항목은 체크해 주세요.</p>
        </div>
        <Button type="button" size="icon-xs" variant="ghost" aria-label="시작 가이드 닫기" className="shrink-0 text-muted-foreground hover:text-foreground" onClick={handleDismiss}>
          <X className="size-4" />
        </Button>
      </div>

      <ul className="mt-3.5 grid grid-cols-1 gap-2 md:grid-cols-2">
        {CHECKLIST_ITEMS.map(({ id, label, description, href, icon: Icon }) => {
          const done = completedIds.has(id);
          return (
            <li
              key={id}
              className={cn(
                'flex items-center justify-between gap-2.5 rounded-lg border px-3 py-2.5 transition-colors',
                done ? 'border-border/80 bg-card/70' : 'border-border-strong/70 bg-card shadow-2xs'
              )}
            >
              <button
                type="button"
                role="checkbox"
                aria-checked={done}
                aria-label={`${label} 완료 여부`}
                onClick={() => void toggleItem(id)}
                className="-my-1 -ml-1.5 inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-lg transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    'inline-flex size-5 items-center justify-center rounded-full border transition-colors',
                    done ? 'border-positive bg-positive text-white' : 'border-border-strong bg-background text-transparent'
                  )}
                >
                  <Check className="size-3" />
                </span>
              </button>
              <Link
                href={href}
                className="flex min-w-0 flex-1 items-center justify-between gap-2.5 rounded-md py-0.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <Icon aria-hidden="true" className={cn('size-3.5 shrink-0', done ? 'text-muted-foreground' : 'text-primary')} />
                    <span className={cn('truncate text-xs font-bold sm:text-[13px]', done ? 'text-muted-foreground line-through' : 'text-foreground')}>{label}</span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-muted-foreground break-keep">{description}</p>
                </div>
                <span className="inline-flex shrink-0 items-center gap-0.5 rounded-md px-1.5 py-1 text-xs font-semibold text-primary">
                  <span>설정</span>
                  <ChevronRight aria-hidden="true" className="size-3.5" />
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
};
