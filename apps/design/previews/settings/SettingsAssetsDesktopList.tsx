'use client';

import { Badge, Button, Popover, PopoverContent, PopoverTrigger, cn } from '@repo/ui-core';
import { Link2 } from 'lucide-react';

import { getCounterpartyRoleLabel } from '@/previews/assets/assets-model';
import { SettingsAssetsGroupHeader } from '@/previews/settings/SettingsAssetsGroupHeader';
import { groupSettingsAssets, type FixedExpenseRuleRecord, type FixedIncomeRuleRecord, type LedgerAssetRecord, type LedgerCardRecord } from '@/previews/settings/settings-model';
import { MemberAvatar } from '@/shared/MemberAvatar';

type SettingsAssetsDesktopListProps = {
  assets: readonly LedgerAssetRecord[];
  cards: readonly LedgerCardRecord[];
  fixedIncomes: readonly FixedIncomeRuleRecord[];
  fixedExpenses: readonly FixedExpenseRuleRecord[];
  isFiltered: boolean;
  onEditAsset: (asset: LedgerAssetRecord) => void;
};

type AssetConnectionSummary = {
  cards: Array<{ id: string; label: string; roles: string[] }>;
  fixedIncomes: Array<{ id: string; title: string }>;
  fixedExpenses: Array<{ id: string; title: string }>;
};

const getAssetConnections = (
  assetId: string,
  cards: readonly LedgerCardRecord[],
  fixedIncomes: readonly FixedIncomeRuleRecord[],
  fixedExpenses: readonly FixedExpenseRuleRecord[]
): AssetConnectionSummary => {
  const connectedCards = cards.reduce<Array<{ id: string; label: string; roles: string[] }>>((acc, card) => {
    const roles: string[] = [];
    if (card.paymentAccountId === assetId) roles.push(card.kind === 'credit' ? '결제' : '출금');
    if (card.kind === 'credit' && card.transferSourceAccountId === assetId && card.transferSourceAccountId !== card.paymentAccountId) roles.push('송금');
    if (roles.length > 0) {
      acc.push({ id: card.id, label: card.label, roles });
    }
    return acc;
  }, []);

  const connectedFixedIncomes = fixedIncomes.filter((rule) => rule.accountId === assetId).map((rule) => ({ id: rule.id, title: rule.title }));
  const connectedFixedExpenses = fixedExpenses
    .filter((rule) => (rule.paymentMethodType === 'account' || rule.paymentMethodType === 'cash') && rule.paymentTargetId === assetId)
    .map((rule) => ({ id: rule.id, title: rule.title }));

  return {
    cards: connectedCards,
    fixedIncomes: connectedFixedIncomes,
    fixedExpenses: connectedFixedExpenses
  };
};

const AssetConnectionsCell = ({ assetName, summary }: { assetName: string; summary: AssetConnectionSummary }) => {
  const cardCount = summary.cards.length;
  const fixedCount = summary.fixedIncomes.length + summary.fixedExpenses.length;

  if (cardCount === 0 && fixedCount === 0) {
    return <span className="text-xs text-muted-foreground">—</span>;
  }

  const labelParts = [cardCount > 0 ? `카드 ${cardCount}` : null, fixedCount > 0 ? `고정 ${fixedCount}` : null].filter(Boolean);

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`${assetName} 연결 항목 상세 보기`}
          className="inline-flex max-w-full cursor-pointer items-center gap-1 rounded-md border border-border bg-muted/35 px-1.5 py-1 text-xs font-medium text-foreground transition-colors hover:border-border-strong hover:bg-muted/65 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30 lg:px-2"
        >
          <Link2 aria-hidden="true" className="size-3 shrink-0 text-muted-foreground" />
          <span className="truncate tabular-nums">{labelParts.join(' · ')}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-64 p-3 text-xs text-foreground">
        <p className="font-bold text-foreground">{assetName} 연결 항목</p>
        <div className="mt-2 flex flex-col gap-2.5">
          {summary.cards.length > 0 ? (
            <div>
              <p className="text-[11px] font-semibold text-muted-foreground">연결된 카드 ({summary.cards.length})</p>
              <ul className="mt-1 flex flex-col gap-0.5 leading-snug">
                {summary.cards.map((card) => (
                  <li key={card.id} className="flex items-center justify-between gap-2">
                    <span className="min-w-0 truncate font-medium">{card.label}</span>
                    <span className="shrink-0 text-[11px] text-muted-foreground">{card.roles.join('·')}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {summary.fixedIncomes.length > 0 ? (
            <div>
              <p className="text-[11px] font-semibold text-muted-foreground">고정 수입 ({summary.fixedIncomes.length})</p>
              <ul className="mt-1 flex flex-col gap-0.5 leading-snug">
                {summary.fixedIncomes.map((rule) => (
                  <li key={rule.id} className="truncate font-medium">
                    {rule.title}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {summary.fixedExpenses.length > 0 ? (
            <div>
              <p className="text-[11px] font-semibold text-muted-foreground">고정 지출 ({summary.fixedExpenses.length})</p>
              <ul className="mt-1 flex flex-col gap-0.5 leading-snug">
                {summary.fixedExpenses.map((rule) => (
                  <li key={rule.id} className="truncate font-medium">
                    {rule.title}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      </PopoverContent>
    </Popover>
  );
};

export const SettingsAssetsDesktopList = ({ assets, cards, fixedIncomes, fixedExpenses, isFiltered, onEditAsset }: SettingsAssetsDesktopListProps) => {
  const activeGroups = groupSettingsAssets(assets);

  return (
    <div className="hidden flex-col gap-4 md:flex">
      {activeGroups.length === 0 ? (
        <div className="rounded-xl border border-border bg-muted/20 px-4 py-8 text-center text-xs text-muted-foreground">{isFiltered ? '선택한 구성원의 자산이 없어요.' : '등록된 자산이 없어요.'}</div>
      ) : (
        activeGroups.map(({ meta, items }) => {
          const isCashLiquid = meta.key === 'cash-liquid';
          const isSavingsInvest = meta.key === 'savings-invest';
          const isDebt = meta.key === 'debt';
          const fourthColumnLabel = isCashLiquid ? '연결 항목' : isSavingsInvest ? '금융기관' : getCounterpartyRoleLabel(meta.key);

          return (
            <div key={meta.key} className="overflow-hidden rounded-xl border border-border-strong/75 bg-card">
              <SettingsAssetsGroupHeader meta={meta} count={items.length} />

              <table className="w-full table-fixed border-collapse text-sm">
                <thead className="bg-background text-xs text-muted-foreground">
                  <tr className="border-b border-border">
                    <th scope="col" className="py-2 pl-4 pr-2 text-left font-medium">
                      {isDebt ? '부채' : '자산'}
                    </th>
                    <th scope="col" className="w-[88px] px-2 py-2 text-left font-medium lg:w-28">
                      소유자
                    </th>
                    <th scope="col" className="w-28 px-2 py-2 text-left font-medium lg:w-36">
                      {isCashLiquid ? '유형 · 기관' : '유형'}
                    </th>
                    <th scope="col" className="w-[126px] px-2 py-2 text-left font-medium lg:w-40">
                      {fourthColumnLabel}
                    </th>
                    <th scope="col" className="w-16 py-2 pl-2 pr-4 text-right font-medium lg:w-[74px]">
                      관리
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/80">
                  {items.map((item) => {
                    const typeText = [item.typeLabel, item.marketQuote?.unitLabel ?? item.currency].filter(Boolean).join(' · ');
                    const connectionSummary = isCashLiquid ? getAssetConnections(item.id, cards, fixedIncomes, fixedExpenses) : null;

                    return (
                      <tr key={item.id} className={cn('transition-colors hover:bg-muted/25', item.inactive && 'bg-muted/25 opacity-75')}>
                        <td className="py-2.5 pl-4 pr-2">
                          <div className="flex min-w-0 items-center gap-1.5">
                            <span className={cn('min-w-0 truncate font-semibold text-foreground', item.inactive && 'text-muted-foreground line-through')}>{item.name}</span>
                            {item.includeInLivingBudget ? (
                              <Badge variant="wine" className="shrink-0">
                                생활비
                              </Badge>
                            ) : null}
                            {item.inactive ? (
                              <Badge variant="neutral" className="shrink-0">
                                사용 중지
                              </Badge>
                            ) : null}
                          </div>
                          {item.memo ? <p className="mt-0.5 truncate text-xs text-muted-foreground">{item.memo}</p> : null}
                        </td>

                        <td className="px-2 py-2.5">
                          <div className="flex min-w-0 items-center gap-1.5">
                            <MemberAvatar name={item.owner} size="xs" mode="icon-hover" className="shrink-0" />
                            <span className="min-w-0 truncate text-xs font-medium text-foreground">{item.owner}</span>
                          </div>
                        </td>

                        <td className="px-2 py-2.5">
                          <p className="truncate text-xs font-medium text-foreground">{typeText}</p>
                          {isCashLiquid && item.institution ? <p className="mt-0.5 truncate text-[11px] text-muted-foreground">{item.institution}</p> : null}
                        </td>

                        <td className="px-2 py-2.5">
                          {isCashLiquid && connectionSummary ? (
                            <AssetConnectionsCell assetName={item.name} summary={connectionSummary} />
                          ) : isSavingsInvest ? (
                            <span className="block truncate text-xs text-muted-foreground">{item.institution || '—'}</span>
                          ) : (
                            <span className="block truncate text-xs text-muted-foreground">{item.counterparty || '—'}</span>
                          )}
                        </td>

                        <td className="py-2.5 pl-2 pr-4 text-right">
                          <Button type="button" size="sm" variant="outline" onClick={() => onEditAsset(item)}>
                            수정
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          );
        })
      )}
    </div>
  );
};
