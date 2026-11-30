'use client';

import { Badge, cn } from '@repo/ui-core';
import { ChevronRight } from 'lucide-react';

import { SettingsAssetsGroupHeader } from '@/previews/settings/SettingsAssetsGroupHeader';
import { groupSettingsAssets, type LedgerAssetRecord } from '@/previews/settings/settings-model';
import { MemberAvatar } from '@/shared/MemberAvatar';

type SettingsAssetsMobileListProps = {
  assets: readonly LedgerAssetRecord[];
  showOwnerOnRows: boolean;
  isFiltered: boolean;
  onEditAsset: (asset: LedgerAssetRecord) => void;
};

const toShortOwnerLabel = (owner: string) => owner.replace(/\(나\)$/, '');

export const SettingsAssetsMobileList = ({ assets, showOwnerOnRows, isFiltered, onEditAsset }: SettingsAssetsMobileListProps) => {
  const activeGroups = groupSettingsAssets(assets);

  return (
    <div className="flex flex-col gap-3 md:hidden">
      {activeGroups.length === 0 ? (
        <div className="rounded-xl border border-border bg-card px-4 py-6 text-center text-xs text-muted-foreground">{isFiltered ? '선택한 구성원의 자산이 없어요.' : '등록된 자산이 없어요.'}</div>
      ) : (
        <div className="flex flex-col gap-3">
          {activeGroups.map(({ meta, items }) => (
            <div key={meta.key} className="overflow-hidden rounded-xl border border-border-strong/75 bg-card">
              <SettingsAssetsGroupHeader meta={meta} count={items.length} />

              <div className="divide-y divide-border/80">
                {items.map((item) => {
                  const detailParts = [item.typeLabel, item.marketQuote?.unitLabel ?? item.currency, item.counterparty].filter(Boolean);

                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onEditAsset(item)}
                      aria-label={`${item.name} 관리`}
                      className={cn(
                        'flex min-h-11 w-full cursor-pointer items-center justify-between gap-2.5 px-3.5 py-2.5 text-left transition-colors hover:bg-muted/35 focus-visible:outline-2 focus-visible:outline-primary',
                        item.inactive && 'bg-muted/25 opacity-75'
                      )}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <strong className={cn('truncate text-[13px] font-bold text-foreground min-[360px]:text-sm', item.inactive && 'text-muted-foreground line-through')}>{item.name}</strong>
                          {item.includeInLivingBudget ? (
                            <Badge variant="wine" className="shrink-0 max-[359px]:px-1.5 max-[359px]:py-0 max-[359px]:text-[10px]">
                              생활비
                            </Badge>
                          ) : null}
                        </div>
                        <div className="mt-0.5 flex min-w-0 items-center gap-1 text-[11px] text-muted-foreground">
                          {showOwnerOnRows ? (
                            <>
                              <MemberAvatar name={item.owner} size="xs" mode="icon-hover" className="pointer-events-none shrink-0" />
                              <span className="shrink-0">{toShortOwnerLabel(item.owner)}</span>
                              <span aria-hidden="true">·</span>
                            </>
                          ) : null}
                          <span className="min-w-0 truncate">{detailParts.join(' · ')}</span>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        {item.inactive ? <Badge variant="neutral">사용 중지</Badge> : null}
                        <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground" />
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
