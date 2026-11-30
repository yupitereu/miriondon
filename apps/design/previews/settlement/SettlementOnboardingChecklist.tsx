'use client';

import { Badge, Button, cn } from '@repo/ui-core';
import { Check, ChevronRight, CreditCard, Repeat, Sparkles, Tags, Wallet, X } from 'lucide-react';
import Link from 'next/link';
import { useState, useSyncExternalStore } from 'react';

import { setOnboardingChecklistOpen, useOnboardingChecklistOpen } from '@/shared/design-ledger-settings';

const subscribeNoop = () => () => {};
const getClientSearch = () => window.location.search;
const getServerSearch = () => '';

const CHECKLIST_ITEMS = [
  { id: 'living-account', label: '생활비 계좌 등록', description: '주 생활비 계좌·현금을 등록했어요.', href: '/preview/settings/assets', icon: Wallet, defaultDone: true },
  { id: 'cards', label: '자주 쓰는 카드 등록', description: '신용·체크카드와 결제 계좌를 연결해요.', href: '/preview/settings/assets', icon: CreditCard, defaultDone: false },
  { id: 'fixed', label: '고정 수입 · 지출 등록', description: '급여, 월세, 구독료를 미리 넣어둬요.', href: '/preview/settings/fixed', icon: Repeat, defaultDone: false },
  { id: 'budget', label: '분류 · 기본 예산 맞추기', description: '월별 기본 예산을 분류별로 정해요.', href: '/preview/settings/budget', icon: Tags, defaultDone: false }
] as const;

export const SettlementOnboardingChecklist = () => {
  const storeOpen = useOnboardingChecklistOpen();
  const search = useSyncExternalStore(subscribeNoop, getClientSearch, getServerSearch);
  const [dismissedFromQuery, setDismissedFromQuery] = useState(false);
  const [completedIds, setCompletedIds] = useState<Set<string>>(() => new Set(['living-account']));

  const forceByQuery = new URLSearchParams(search).get('onboarding') === '1' && !dismissedFromQuery;
  const visible = storeOpen || forceByQuery;

  if (!visible) return null;

  const doneCount = CHECKLIST_ITEMS.filter((item) => completedIds.has(item.id)).length;
  const preservedSearch = search ? search.replace(/([?&])onboarding=1(&?)/, (_, p1, p2) => (p1 === '?' && p2 ? '?' : p2 ? p1 : '')).replace(/\?$/, '') : '';

  const toggleItem = (id: string) => {
    setCompletedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <section aria-label="가계부 시작 가이드" className="rounded-xl border border-primary/25 bg-card p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Sparkles aria-hidden="true" className="size-4 text-primary" />
            <h2 className="text-sm font-bold text-foreground sm:text-base">가계부 시작 가이드</h2>
            <Badge variant="wine" className="tabular-nums">
              {doneCount} / {CHECKLIST_ITEMS.length} 완료
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground break-keep">필요한 항목만 차근차근 채워도 돼요. 언제든 가계부 설정에서 바꿀 수 있어요.</p>
        </div>
        <Button
          type="button"
          size="icon-xs"
          variant="ghost"
          aria-label="시작 가이드 닫기"
          className="shrink-0 text-muted-foreground hover:text-foreground"
          onClick={() => {
            setOnboardingChecklistOpen(false);
            setDismissedFromQuery(true);
          }}
        >
          <X className="size-4" />
        </Button>
      </div>

      <ul className="mt-3.5 grid grid-cols-1 gap-2 md:grid-cols-2">
        {CHECKLIST_ITEMS.map(({ id, label, description, href, icon: Icon }) => {
          const done = completedIds.has(id);
          const targetHref = preservedSearch ? `${href}${preservedSearch}` : href;
          return (
            <li key={id} className={cn('flex items-center justify-between gap-2.5 rounded-lg border px-3 py-2.5 transition-colors', done ? 'border-border bg-muted/30' : 'border-border bg-card')}>
              <button type="button" onClick={() => toggleItem(id)} className="flex min-w-0 flex-1 cursor-pointer items-start gap-2.5 text-left">
                <span
                  aria-hidden="true"
                  className={cn(
                    'mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full border transition-colors',
                    done ? 'border-positive bg-positive text-white' : 'border-border-strong bg-background text-transparent'
                  )}
                >
                  <Check className="size-3" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <Icon aria-hidden="true" className={cn('size-3.5 shrink-0', done ? 'text-muted-foreground' : 'text-primary')} />
                    <span className={cn('truncate text-xs font-bold sm:text-[13px]', done ? 'text-muted-foreground line-through' : 'text-foreground')}>{label}</span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-muted-foreground break-keep">{description}</p>
                </div>
              </button>
              <Link href={targetHref} className="inline-flex min-h-8 shrink-0 items-center gap-0.5 rounded-md px-2 text-xs font-semibold text-primary transition-colors hover:bg-primary-tint">
                <span>설정</span>
                <ChevronRight aria-hidden="true" className="size-3.5" />
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
};
