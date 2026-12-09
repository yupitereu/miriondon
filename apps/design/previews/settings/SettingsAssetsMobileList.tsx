'use client';

import { Badge, Popover, PopoverContent, PopoverTrigger, cn } from '@repo/ui-core';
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
                    <div
                      key={item.id}
                      className={cn(
                        'relative flex min-h-11 w-full items-center justify-between gap-2.5 px-3.5 py-2.5 text-left transition-colors hover:bg-muted/35',
                        item.inactive && 'bg-muted/25 opacity-75'
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => onEditAsset(item)}
                        aria-label={`${item.name} 관리`}
                        className="absolute inset-0 z-10 cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <strong className={cn('truncate text-[13px] font-bold text-foreground min-[360px]:text-sm', item.inactive && 'text-muted-foreground line-through')}>{item.name}</strong>
                        </div>
                        <div className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[11px] text-muted-foreground">
                          {showOwnerOnRows ? (
                            <Popover>
                              <PopoverTrigger asChild>
                                <button
                                  type="button"
                                  aria-label={`소유자: ${item.owner}`}
                                  onClick={(event) => event.stopPropagation()}
                                  className="relative z-20 inline-flex shrink-0 cursor-pointer items-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary"
                                >
                                  <MemberAvatar name={item.owner} size="xs" mode="icon-hover" className="pointer-events-none shrink-0" />
                                </button>
                              </PopoverTrigger>
                              <PopoverContent side="top" align="start" className="w-auto px-2.5 py-1.5 text-xs font-semibold">
                                {item.owner}
                              </PopoverContent>
                            </Popover>
                          ) : null}
                          <span className="min-w-0 truncate">{detailParts.join(' · ')}</span>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        {item.inactive ? <Badge variant="neutral">사용 중지</Badge> : null}
                        <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground" />
                      </div>
                    </div>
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
