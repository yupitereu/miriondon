'use client';

import { Badge, Button, cn } from '@repo/ui-core';
import { ChevronRight, Landmark, Plus, type LucideIcon } from 'lucide-react';

import { AssetConnections, OwnerName, type AssetCardOwner } from './AssetCardListParts';

import type { LedgerSettingsResponseDto } from '@/shared/types';

type Asset = LedgerSettingsResponseDto['assets'][number];

export type AssetGroupMeta = {
  value: string;
  label: string;
  icon: LucideIcon;
  tint: string;
  iconColor: string;
  column: string;
};

/**
 * 가계부 자산 목록을 그룹(현금/예적금/채권/부채 등)별로 묶어 모바일 리스트와 데스크톱 테이블로 렌더링하는 섹션.
 */
export const AssetListSection = ({
  settings,
  visibleAssets,
  groups,
  selectedCount,
  owners,
  canEdit,
  getSubtypeName,
  onAddAsset,
  onEditAsset
}: {
  settings: LedgerSettingsResponseDto;
  visibleAssets: Asset[];
  groups: ReadonlyArray<AssetGroupMeta>;
  selectedCount: number;
  owners: Map<string, AssetCardOwner>;
  canEdit: (ownerId: string) => boolean;
  getSubtypeName: (asset: Asset) => string;
  onAddAsset: () => void;
  onEditAsset: (asset: Asset) => void;
}) => (
  <section aria-label="자산 목록 관리" className="md:rounded-xl md:border md:border-border md:bg-card md:p-5">
    <header className="mb-3 flex flex-wrap items-center justify-between gap-2 md:mb-4">
      <div className="flex items-center gap-1.5">
        <Landmark aria-hidden="true" className="size-4 text-primary" />
        <h2 className="text-base font-bold">자산</h2>
        <Badge variant="count" className="tabular-nums">
          {visibleAssets.length}
        </Badge>
      </div>
      <Button type="button" variant="primary" size="sm" onClick={onAddAsset}>
        <Plus /> 자산 등록
      </Button>
    </header>
    <div className="flex flex-col gap-3 md:gap-4">
      {!visibleAssets.length ? (
        <p className="rounded-xl border border-border bg-card px-4 py-6 text-center text-xs text-muted-foreground md:bg-muted/20 md:py-8">
          {selectedCount ? '선택한 구성원의 자산이 없어요.' : '등록된 자산이 없어요.'}
        </p>
      ) : null}
      {groups.map(({ value, label, icon: Icon, tint, iconColor, column }) => {
        const assets = visibleAssets.filter((asset) => asset.kind === value).sort((left, right) => Number(left.inactive) - Number(right.inactive));
        if (!assets.length) return null;
        return (
          <div key={value} className="overflow-hidden rounded-xl border border-border-strong/75 bg-card">
            <header className={cn('flex items-center justify-between gap-2 border-b border-border px-3 py-2', tint)}>
              <div className="flex items-center gap-2">
                <span className={cn('inline-flex size-7 items-center justify-center rounded-lg', iconColor)}>
                  <Icon aria-hidden="true" className="size-4" />
                </span>
                <h3 className="text-xs font-bold">{label}</h3>
              </div>
              <span className="text-[11px] text-muted-foreground tabular-nums">{assets.length}건</span>
            </header>
            <ul className="divide-y divide-border/80 md:hidden">
              {assets.map((asset) => (
                <li
                  key={asset.id}
                  className={cn(
                    'relative flex min-h-11 items-center justify-between gap-2.5 px-3.5 py-2.5',
                    canEdit(asset.ownerMemberId) && 'hover:bg-muted/35',
                    asset.inactive && 'bg-muted/25 opacity-75'
                  )}
                >
                  <div className="min-w-0 flex-1">
                    <strong className={cn('block truncate text-[13px] font-bold min-[360px]:text-sm', asset.inactive && 'text-muted-foreground line-through')}>{asset.name}</strong>
                    <div className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[11px] text-muted-foreground">
                      {selectedCount !== 1 ? <OwnerName owner={owners.get(asset.ownerMemberId)} iconOnly /> : null}
                      <span className="truncate">
                        {getSubtypeName(asset)}
                        {(value === 'receivable_deposit' || value === 'liability') && asset.institution ? ` · ${asset.institution}` : ''}
                      </span>
                    </div>
                  </div>
                  {asset.inactive ? <Badge variant="neutral">사용 중지</Badge> : null}
                  {canEdit(asset.ownerMemberId) ? (
                    <>
                      <button
                        type="button"
                        aria-label={`${asset.name} 관리`}
                        onClick={() => onEditAsset(asset)}
                        className="absolute inset-0 z-10 cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
                      />
                      <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                    </>
                  ) : null}
                </li>
              ))}
            </ul>
            <table className="hidden w-full table-fixed border-collapse text-sm md:table">
              <thead className="border-b border-border bg-background text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className="py-2 pl-4 pr-2 text-left font-medium">
                    {value === 'liability' ? '부채' : '자산'}
                  </th>
                  <th scope="col" className="w-[88px] px-2 py-2 text-left font-medium lg:w-28">
                    소유자
                  </th>
                  <th scope="col" className="w-28 px-2 py-2 text-left font-medium lg:w-36">
                    {value === 'cash_account' ? '유형 · 기관' : '유형'}
                  </th>
                  <th scope="col" className="w-[126px] px-2 py-2 text-left font-medium lg:w-40">
                    {column}
                  </th>
                  <th scope="col" className="w-16 py-2 pl-2 pr-4 text-right font-medium lg:w-[74px]">
                    관리
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/80">
                {assets.map((asset) => (
                  <tr key={asset.id} className={cn('hover:bg-muted/25', asset.inactive && 'bg-muted/25 opacity-75')}>
                    <td className="py-2.5 pl-4 pr-2">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span className={cn('truncate font-semibold', asset.inactive && 'text-muted-foreground line-through')} title={asset.name}>
                          {asset.name}
                        </span>
                        {asset.inactive ? (
                          <Badge variant="neutral" className="shrink-0">
                            사용 중지
                          </Badge>
                        ) : null}
                      </div>
                      {asset.memo ? <p className="mt-0.5 truncate text-xs text-muted-foreground">{asset.memo}</p> : null}
                    </td>
                    <td className="px-2 py-2.5 text-xs font-medium">
                      <OwnerName owner={owners.get(asset.ownerMemberId)} />
                    </td>
                    <td className="px-2 py-2.5">
                      <p className="truncate text-xs font-medium">{getSubtypeName(asset)}</p>
                      {value === 'cash_account' && asset.institution ? <p className="mt-0.5 truncate text-[11px] text-muted-foreground">{asset.institution}</p> : null}
                    </td>
                    <td className="px-2 py-2.5">
                      {value === 'cash_account' ? (
                        <AssetConnections asset={asset} settings={settings} />
                      ) : (
                        <span className="block truncate text-xs text-muted-foreground">
                          {value === 'savings_investment' || value === 'receivable_deposit' || value === 'liability' ? asset.institution || '—' : '—'}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 pl-2 pr-4 text-right">
                      {canEdit(asset.ownerMemberId) ? (
                        <Button type="button" size="sm" variant="outline" aria-label={`${asset.name} 수정`} onClick={() => onEditAsset(asset)}>
                          수정
                        </Button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      })}
    </div>
  </section>
);
