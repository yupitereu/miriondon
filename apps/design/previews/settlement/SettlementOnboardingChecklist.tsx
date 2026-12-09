'use client';

import { dialog } from '@repo/ui-composition';
import { Badge, Button, cn } from '@repo/ui-core';
import { Check, ChevronRight, CreditCard, Repeat, Sparkles, Tags, Users, X } from 'lucide-react';
import Link from 'next/link';
import { useState, useSyncExternalStore } from 'react';

import { setOnboardingChecklistOpen, toggleOnboardingGuideStep, useActiveLedgerId, useOnboardingGuideState } from '@/shared/design-ledger-settings';

const subscribeNoop = () => () => {};
const getClientSearch = () => window.location.search;
const getServerSearch = () => '';

const CHECKLIST_ITEMS = [
  { id: 'members', label: '구성원 · 초대 관리', description: '혼자 쓰거나 가족·배우자를 초대해 함께 기록해요.', href: '/preview/settings', icon: Users, defaultDone: true },
  { id: 'cards', label: '보유 자산 · 카드 등록', description: '예적금·투자·대출과 신용·체크카드를 등록해요.', href: '/preview/settings/assets', icon: CreditCard, defaultDone: false },
  { id: 'fixed', label: '고정 수입 · 지출 등록', description: '급여, 월세, 구독료를 미리 넣어둬요.', href: '/preview/settings/fixed', icon: Repeat, defaultDone: false },
  { id: 'budget', label: '분류 · 기본 예산 맞추기', description: '월별 기본 예산을 분류별로 정해요.', href: '/preview/settings/budget', icon: Tags, defaultDone: false }
] as const;

export const SettlementOnboardingChecklist = () => {
  const activeLedgerId = useActiveLedgerId();
  const { open: storeOpen, checkedSteps } = useOnboardingGuideState();
  const search = useSyncExternalStore(subscribeNoop, getClientSearch, getServerSearch);
  const [dismissedQueryLedgerIds, setDismissedQueryLedgerIds] = useState<Set<string>>(() => new Set());

  const forceByQuery = new URLSearchParams(search).get('onboarding') === '1' && !dismissedQueryLedgerIds.has(activeLedgerId);
  const visible = storeOpen || forceByQuery;

  if (!visible) return null;

  const completedIds = new Set(checkedSteps);
  const doneCount = CHECKLIST_ITEMS.filter((item) => completedIds.has(item.id)).length;
  const preservedSearch = search ? search.replace(/([?&])onboarding=1(&?)/, (_, p1, p2) => (p1 === '?' && p2 ? '?' : p2 ? p1 : '')).replace(/\?$/, '') : '';

  const closeForLedger = (ledgerId: string) => {
    setOnboardingChecklistOpen(false, ledgerId);
    setDismissedQueryLedgerIds((prev) => new Set(prev).add(ledgerId));
  };

  const toggleItem = async (id: string) => {
    const targetLedgerId = activeLedgerId;
    const nextSteps = toggleOnboardingGuideStep(id, targetLedgerId);

    if (nextSteps.length === CHECKLIST_ITEMS.length) {
      await dialog.alert({
        title: '🎉 축하해요. 가계부 설정이 끝났어요!',
        description: '이제 본격적으로 가계부를 활용해 보세요.\n필요한 항목은 언제든 가계부 설정에서 바꿀 수 있어요.'
      });
      closeForLedger(targetLedgerId);
    }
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
        <Button
          type="button"
          size="icon-xs"
          variant="ghost"
          aria-label="시작 가이드 닫기"
          className="shrink-0 text-muted-foreground hover:text-foreground"
          onClick={() => closeForLedger(activeLedgerId)}
        >
          <X className="size-4" />
        </Button>
      </div>

      <ul className="mt-3.5 grid grid-cols-1 gap-2 md:grid-cols-2">
        {CHECKLIST_ITEMS.map(({ id, label, description, href, icon: Icon }) => {
          const done = completedIds.has(id);
          const targetHref = preservedSearch ? `${href}${preservedSearch}` : href;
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
                href={targetHref}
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
