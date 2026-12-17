'use client';

import {
  ResponsiveOverlay,
  ResponsiveOverlayBody,
  ResponsiveOverlayContent,
  ResponsiveOverlayDescription,
  ResponsiveOverlayFooter,
  ResponsiveOverlayHeader,
  ResponsiveOverlayTitle
} from '@repo/ui-composition';
import { Button, Checkbox, NoticeBox, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@repo/ui-core';
import { type ReactNode, useEffect, useRef, useState } from 'react';

import { MemberAvatar } from '@/shared/MemberAvatar';
import { INITIAL_DESIGN_ASSETS, type AccountBalanceDelta } from '@/shared/design-assets-store';
import { formatSignedWon, formatWon } from '@/shared/design-format';

export type BalanceReflectionItem = {
  id: string;
  kind: 'registration' | 'status' | 'recovery';
  title: string;
  detail?: string;
  memberName?: string;
  defaultChecked: boolean;
  amount?: number;
  amountLabel?: string;
  signedAmount?: boolean;
  unavailableReason?: string;
  preview?: { accountId: string; accountName: string; before: number; delta: number };
  transfer?: { sourceId: string; targetId: string; amount: number; options: { id: string; name: string; balance: number }[] };
};

export const recoveryReflectionItems = (deltas: AccountBalanceDelta[], balances: Record<string, number>): BalanceReflectionItem[] =>
  deltas.map((delta) => {
    const account = INITIAL_DESIGN_ASSETS.find((item) => item.id === delta.accountId);
    const name = account?.name ?? '계좌';
    return {
      id: `recovery:${delta.accountId}`,
      kind: 'recovery',
      title: name,
      detail: '회수한 금액 변경',
      amount: delta.amount,
      amountLabel: '잔액 반영 금액',
      defaultChecked: false,
      preview: { accountId: delta.accountId, accountName: name, before: balances[delta.accountId] ?? account?.currentBalance ?? 0, delta: delta.amount }
    };
  });

export const useBalanceReflection = () => {
  const [items, setItems] = useState<BalanceReflectionItem[] | null>(null);
  const resolver = useRef<((result: string[] | null) => void) | null>(null);
  useEffect(
    () => () => {
      resolver.current?.(null);
      resolver.current = null;
    },
    []
  );
  const request = (nextItems: BalanceReflectionItem[]) =>
    new Promise<string[] | null>((resolve) => {
      resolver.current?.(null);
      resolver.current = resolve;
      setItems(nextItems);
    });
  const complete = (result: string[] | null) => {
    const resolve = resolver.current;
    resolver.current = null;
    setItems(null);
    resolve?.(result);
  };
  return { request, dialog: items ? <BalanceReflectionDialog items={items} onClose={() => complete(null)} onConfirm={complete} /> : null };
};

export const BalanceReflectionDialog = ({
  items,
  summary,
  selectAllLabel,
  title = '계좌 잔액에 반영할까요?',
  description = '내역을 저장할 때 계좌 잔액에도 반영할 항목을 선택해 주세요.',
  confirmLabel = '저장',
  onClose,
  onConfirm,
  confirmVariant
}: {
  items: BalanceReflectionItem[];
  summary?: ReactNode;
  selectAllLabel?: string;
  title?: string;
  description?: string;
  confirmLabel?: string;
  onClose: () => void;
  onConfirm: (selected: string[], sources: Record<string, string>) => void;
  confirmVariant?: 'income';
}) => {
  const [selected, setSelected] = useState(() => new Set(items.filter((item) => item.defaultChecked).map((item) => item.id)));
  const [sources, setSources] = useState<Record<string, string>>(() => Object.fromEntries(items.filter((item) => item.transfer).map((item) => [item.id, item.transfer!.sourceId])));
  const totals = new Map<string, { name: string; before: number; delta: number; count: number }>();
  const addTotal = (id: string, name: string, before: number, delta: number) => {
    const current = totals.get(id);
    totals.set(id, current ? { ...current, delta: current.delta + delta, count: current.count + 1 } : { name, before, delta, count: 1 });
  };
  for (const item of items) {
    if (!selected.has(item.id)) continue;
    if (item.preview) addTotal(item.preview.accountId, item.preview.accountName, item.preview.before, item.preview.delta);
    if (item.transfer) {
      const source = item.transfer.options.find((option) => option.id === sources[item.id]);
      const target = item.transfer.options.find((option) => option.id === item.transfer!.targetId);
      if (source && target) {
        addTotal(source.id, source.name, source.balance, -item.transfer.amount);
        addTotal(target.id, target.name, target.balance, item.transfer.amount);
      }
    }
  }
  return (
    <ResponsiveOverlay
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <ResponsiveOverlayContent size="md">
        <ResponsiveOverlayHeader>
          <ResponsiveOverlayTitle>{title}</ResponsiveOverlayTitle>
          <ResponsiveOverlayDescription>{description}</ResponsiveOverlayDescription>
        </ResponsiveOverlayHeader>
        <ResponsiveOverlayBody className="flex flex-col gap-3">
          {summary}
          {selectAllLabel && items.length > 1 ? (
            <Checkbox
              label={selectAllLabel}
              checked={selected.size === items.length}
              onCheckedChange={(value) => setSelected(new Set(value === true ? items.filter((item) => !item.unavailableReason).map((item) => item.id) : []))}
            />
          ) : null}
          {(['registration', 'status', 'recovery'] as const).map((kind) => {
            const group = items.filter((item) => item.kind === kind);
            if (!group.length) return null;
            return (
              <section key={kind} className="space-y-2">
                {kind !== 'registration' ? <h3 className="text-sm font-bold">{kind === 'status' ? '상태 변경' : '1/N 회수금'}</h3> : null}
                {group.map((item) => (
                  <div key={item.id} className="rounded-lg border border-border bg-card p-3 text-xs tabular-nums">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-foreground">{item.title}</p>
                        {item.memberName ? (
                          <MemberAvatar name={item.memberName} size="xs" mode="icon-label" className="mt-1" />
                        ) : item.detail ? (
                          <p className="mt-0.5 text-muted-foreground">{item.detail}</p>
                        ) : null}
                      </div>
                      {item.amount !== undefined ? (
                        <div className="shrink-0 text-right">
                          <span className="block text-[10px] text-muted-foreground">{item.amountLabel}</span>
                          <span className="text-sm font-extrabold text-primary">{item.kind === 'recovery' || item.signedAmount ? formatSignedWon(item.amount) : formatWon(item.amount)}</span>
                        </div>
                      ) : null}
                    </div>
                    <div className="mt-2 border-t border-border/70 pt-1.5">
                      <Checkbox
                        label="계좌 잔액에 반영"
                        disabled={Boolean(item.unavailableReason)}
                        checked={selected.has(item.id)}
                        onCheckedChange={(checked) =>
                          setSelected((prev) => {
                            const next = new Set(prev);
                            if (checked === true) next.add(item.id);
                            else next.delete(item.id);
                            return next;
                          })
                        }
                      />
                      {item.unavailableReason ? <p className="mt-1 text-xs text-muted-foreground">{item.unavailableReason}</p> : null}
                      {selected.has(item.id) && item.preview ? (
                        <div className="mt-1 rounded-md border border-border bg-muted/50 p-2.5">
                          <p className="text-xs font-medium text-muted-foreground">{item.preview.accountName}</p>
                          <div className="mt-1 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 tabular-nums">
                            <span className="min-w-0 whitespace-normal break-all text-left text-sm font-semibold text-foreground">{formatWon(item.preview.before)}</span>
                            <span aria-hidden="true" className="text-center text-muted-foreground">
                              →
                            </span>
                            <span className={`min-w-0 whitespace-normal break-all text-right text-base font-extrabold ${item.preview.delta < 0 ? 'text-expense' : 'text-income'}`}>
                              {formatWon(item.preview.before + item.preview.delta)}
                            </span>
                          </div>
                        </div>
                      ) : null}
                      {selected.has(item.id) && item.transfer
                        ? (() => {
                            const transfer = item.transfer;
                            const source = transfer.options.find((option) => option.id === sources[item.id]);
                            const target = transfer.options.find((option) => option.id === transfer.targetId);
                            return (
                              <div className="mt-1.5 flex flex-col gap-2 rounded-md bg-muted/50 p-2.5 text-muted-foreground">
                                <div className="flex flex-col gap-1">
                                  <span className="text-[11px] font-semibold">송금 계좌 (카드 연결 자동 선택)</span>
                                  <Select value={sources[item.id]} onValueChange={(value) => setSources((prev) => ({ ...prev, [item.id]: value }))}>
                                    <SelectTrigger aria-label={`${item.title} 송금 계좌`}>
                                      <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                      {transfer.options
                                        .filter((option) => option.id !== transfer.targetId)
                                        .map((option) => (
                                          <SelectItem key={option.id} value={option.id}>
                                            {option.name} ({formatWon(option.balance)})
                                          </SelectItem>
                                        ))}
                                    </SelectContent>
                                  </Select>
                                </div>
                                {source && target ? (
                                  <div className="space-y-0.5 text-[11px]">
                                    {[
                                      { account: source, delta: -transfer.amount },
                                      { account: target, delta: transfer.amount }
                                    ].map(({ account, delta }) => (
                                      <div key={account.id} className="flex flex-wrap items-center justify-between gap-1">
                                        <span>{account.name}</span>
                                        <span className="font-semibold">
                                          {formatWon(account.balance)} → {formatWon(account.balance + delta)}
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                ) : null}
                              </div>
                            );
                          })()
                        : null}
                    </div>
                  </div>
                ))}
              </section>
            );
          })}
          {Array.from(totals.values()).some((total) => total.count > 1) ? (
            <div className="space-y-1 rounded-lg border border-primary/25 bg-primary-tint/50 p-2.5 text-xs tabular-nums">
              <p className="font-bold text-primary">동일 계좌 합산 예상 잔액</p>
              {Array.from(totals.entries())
                .filter(([, total]) => total.count > 1)
                .map(([id, total]) => (
                  <div key={id} className="flex flex-wrap items-center justify-between gap-1">
                    <span>{total.name}</span>
                    <span className="font-semibold">
                      {formatWon(total.before)} → {formatWon(total.before + total.delta)}
                    </span>
                  </div>
                ))}
            </div>
          ) : null}
          {items.some((item) => item.unavailableReason || !selected.has(item.id)) ? (
            <NoticeBox variant="info" className="text-xs">
              선택하지 않은 항목은 내역만 저장하며 계좌 잔액은 변경되지 않아요.
            </NoticeBox>
          ) : null}
        </ResponsiveOverlayBody>
        <ResponsiveOverlayFooter sheetClassName="grid grid-cols-2">
          <Button variant="outline" onClick={onClose}>
            취소
          </Button>
          <Button variant={confirmVariant} onClick={() => onConfirm([...selected], sources)}>
            {confirmLabel}
          </Button>
        </ResponsiveOverlayFooter>
      </ResponsiveOverlayContent>
    </ResponsiveOverlay>
  );
};
