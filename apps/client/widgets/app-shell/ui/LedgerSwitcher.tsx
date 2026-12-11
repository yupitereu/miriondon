'use client';

import { dialog } from '@repo/ui-composition';
import { Popover, PopoverContent, PopoverTrigger, cn } from '@repo/ui-core';
import { Check, ChevronDown, Plus } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { DEFAULT_CREATE_LEDGER_HREF } from '../model/navigation';

import { LedgerIcon, type LedgerSummary } from '@/entities/ledger';
import { useConfirmUnsavedNavigation } from '@/shared/ui';

type LedgerOptionListProps = {
  ledgers: readonly LedgerSummary[];
  currentLedgerId: string;
  onSelectLedger?: (ledgerId: string) => void;
  onAfterAction?: () => void;
  createLedgerHref?: string;
  canCreateLedger?: boolean;
};

export const LedgerOptionList = ({ ledgers, currentLedgerId, onSelectLedger, onAfterAction, createLedgerHref = DEFAULT_CREATE_LEDGER_HREF, canCreateLedger = true }: LedgerOptionListProps) => {
  const router = useRouter();
  const confirmUnsavedNavigation = useConfirmUnsavedNavigation();

  return (
    <div className="flex flex-col gap-1">
      {ledgers.map((ledger) => {
        const selected = ledger.id === currentLedgerId;
        return (
          <button
            key={ledger.id}
            type="button"
            aria-pressed={selected}
            onClick={() => {
              onSelectLedger?.(ledger.id);
              onAfterAction?.();
            }}
            className={cn(
              'flex cursor-pointer items-center justify-between gap-2 rounded-md px-2.5 py-2 text-left transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30',
              selected && 'bg-primary-tint text-primary'
            )}
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <span className={cn('inline-flex size-7 shrink-0 items-center justify-center rounded-md', selected ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground')}>
                <LedgerIcon iconKey={ledger.iconKey} className="size-3.5" />
              </span>
              <div className="flex min-w-0 flex-col">
                <span className="truncate text-sm font-semibold">{ledger.name}</span>
                <span className="text-[11px] text-muted-foreground">{ledger.role}</span>
              </div>
            </div>
            {selected ? <Check aria-hidden="true" className="size-4 shrink-0 text-primary" /> : null}
          </button>
        );
      })}
      <div className="mt-1 border-t border-border pt-1">
        <Link
          href={createLedgerHref}
          data-unsaved-changes-ignore
          onClick={(event) => {
            event.preventDefault();
            onAfterAction?.();
            if (!canCreateLedger) {
              void dialog.alert({
                title: '무료 가계부는 1개만 만들 수 있어요',
                description: '새 가계부를 만들려면 기존 가계부를 유료 플랜으로 전환해 주세요.'
              });
              return;
            }
            void (async () => {
              if (!(await confirmUnsavedNavigation())) return;
              const confirmed = await dialog.confirm({
                title: '새 가계부를 만들까요?',
                description: '새 가계부 생성 화면으로 이동해요.',
                confirmText: '만들기',
                cancelText: '취소'
              });
              if (confirmed) router.push(createLedgerHref);
            })();
          }}
          className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-sm font-semibold text-primary transition-colors hover:bg-primary-tint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
        >
          <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-md bg-primary-tint text-primary">
            <Plus aria-hidden="true" className="size-4" />
          </span>
          <span>가계부 추가하기</span>
        </Link>
      </div>
    </div>
  );
};

type LedgerSwitcherProps = {
  mode: 'rail' | 'full';
  ledgers: readonly LedgerSummary[];
  currentLedger: LedgerSummary | null;
  onSelectLedger?: (ledgerId: string) => void;
  createLedgerHref?: string;
  canCreateLedger?: boolean;
};

export const LedgerSwitcher = ({ mode, ledgers, currentLedger, onSelectLedger, createLedgerHref = DEFAULT_CREATE_LEDGER_HREF, canCreateLedger = true }: LedgerSwitcherProps) => {
  const [open, setOpen] = useState(false);

  if (!currentLedger) return null;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        {mode === 'rail' ? (
          <button
            type="button"
            aria-label={`가계부 변경 (${currentLedger.name})`}
            title={`${currentLedger.name} · 가계부 변경`}
            className="flex w-full cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border border-border-strong bg-card px-1.5 py-1.5 text-center text-[10px] font-bold text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
          >
            <LedgerIcon iconKey={currentLedger.iconKey} className="size-4 shrink-0 text-primary" />
            <span className="w-full leading-tight break-keep break-words">{currentLedger.name}</span>
          </button>
        ) : (
          <button
            type="button"
            aria-label={`가계부 변경 (${currentLedger.name})`}
            className="inline-flex min-h-control-md w-full cursor-pointer items-center justify-between gap-2 rounded-md border border-border-strong bg-card px-3 py-2 text-sm font-semibold text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
          >
            <span className="flex min-w-0 items-center gap-2">
              <LedgerIcon iconKey={currentLedger.iconKey} className="size-4 shrink-0 text-primary" />
              <span className="truncate">{currentLedger.name}</span>
            </span>
            <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
          </button>
        )}
      </PopoverTrigger>
      <PopoverContent side={mode === 'rail' ? 'right' : 'bottom'} align="start" sideOffset={mode === 'rail' ? 8 : 4} className="w-56 p-1.5">
        <LedgerOptionList
          ledgers={ledgers}
          currentLedgerId={currentLedger.id}
          onSelectLedger={onSelectLedger}
          onAfterAction={() => setOpen(false)}
          createLedgerHref={createLedgerHref}
          canCreateLedger={canCreateLedger}
        />
      </PopoverContent>
    </Popover>
  );
};
