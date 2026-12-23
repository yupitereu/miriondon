'use client';

import { dialog } from '@repo/ui-composition';
import { Badge, Button, cn } from '@repo/ui-core';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { ArrowUpDown, ChevronRight, Landmark, Lock, Plus, type LucideIcon } from 'lucide-react';
import { useState } from 'react';

import { AssetConnections, OwnerName, type AssetCardOwner } from './AssetCardListParts';
import { SameGroupReorderList, type ReorderGroup } from './SameGroupReorderList';

import { apiClient } from '@/shared/api';
import { useAssistantReview } from '@/shared/lib';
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
}) => {
  const queryClient = useQueryClient();
  const [isReordering, setIsReordering] = useState(false);
  const [orderDraftByGroup, setOrderDraftByGroup] = useState<Record<string, string[]>>({});

  const reorderMutation = useMutation({
    mutationFn: async (assetIds: string[]) => (await apiClient.patch(`/ledgers/${settings.ledger.id}/assets/reorder`, { assetIds })).data,
    onSuccess: async () => {
      await Promise.all([queryClient.invalidateQueries({ queryKey: ['ledger-settings', settings.ledger.id] }), queryClient.invalidateQueries({ queryKey: ['ledgers', settings.ledger.id] })]);
      setIsReordering(false);
      setOrderDraftByGroup({});
    },
    onError: (error) => {
      if (axios.isAxiosError(error) && error.response?.status === 401) return;
      void dialog.alert({ title: '자산 순서를 저장하지 못했어요', description: '잠시 후 다시 시도해 주세요.' });
    }
  });

  const canReorder = settings.ledger.role !== 'member' && groups.some((group) => visibleAssets.filter((asset) => asset.kind === group.value).length > 1);

  const reorderGroups: ReorderGroup[] = groups
    .map((group) => {
      const groupAssets = visibleAssets.filter((asset) => asset.kind === group.value).sort((left, right) => Number(left.inactive) - Number(right.inactive));
      return {
        key: group.value,
        label: group.label,
        icon: group.icon,
        tint: group.tint,
        iconColor: group.iconColor,
        unitLabel: '건',
        items: groupAssets.map((asset) => ({
          id: asset.id,
          name: asset.name,
          subLabel: `${getSubtypeName(asset)}${asset.institution ? ` · ${asset.institution}` : ''}`,
          inactive: asset.inactive
        }))
      };
    })
    .filter((group) => group.items.length > 0);

  const startReorder = () => {
    const initialDrafts: Record<string, string[]> = {};
    for (const group of reorderGroups) {
      initialDrafts[group.key] = group.items.map((item) => item.id);
    }
    setOrderDraftByGroup(initialDrafts);
    setIsReordering(true);
  };

  const moveItem = (groupKey: string, fromIndex: number, toIndex: number) => {
    setOrderDraftByGroup((prev) => {
      const current = prev[groupKey];
      if (!current || toIndex < 0 || toIndex >= current.length || fromIndex === toIndex) return prev;
      const next = [...current];
      const [moved] = next.splice(fromIndex, 1);
      if (!moved) return prev;
      next.splice(toIndex, 0, moved);
      return { ...prev, [groupKey]: next };
    });
  };

  useAssistantReview(settings.ledger.id, ['assetOrder'], () => {
    if (canReorder) startReorder();
    else void dialog.alert({ title: '순서를 변경할 항목이 부족해요', description: '소유자 필터를 해제하고 같은 구분에 두 개 이상의 항목이 있는지 확인해 주세요.' });
  });

  const saveReorder = () => {
    const flattened = reorderGroups.flatMap((group) => orderDraftByGroup[group.key] ?? group.items.map((item) => item.id));
    if (flattened.length > 0) reorderMutation.mutate(flattened);
  };

  return (
    <section aria-label="자산 목록 관리" className="md:rounded-xl md:border md:border-border md:bg-card md:p-5">
      <header className="mb-3 flex flex-wrap items-center justify-between gap-2 md:mb-4">
        <div className="flex items-center gap-1.5">
          <Landmark aria-hidden="true" className="size-4 text-primary" />
          <h2 className="text-base font-bold">자산</h2>
        </div>
        {isReordering ? (
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={reorderMutation.isPending}
              onClick={() => {
                setIsReordering(false);
                setOrderDraftByGroup({});
              }}
            >
              취소
            </Button>
            <Button type="button" variant="primary" size="sm" disabled={reorderMutation.isPending} onClick={saveReorder}>
              {reorderMutation.isPending ? '저장 중…' : '완료'}
            </Button>
          </div>
        ) : (
          <div className="flex items-center gap-1.5">
            {canReorder ? (
              <Button type="button" variant="outline" size="sm" aria-label="자산 순서 변경" onClick={startReorder}>
                <ArrowUpDown className="size-3.5" />
                <span className="hidden sm:inline">순서 변경</span>
              </Button>
            ) : null}
            <Button type="button" variant="primary" size="sm" onClick={onAddAsset}>
              <Plus /> 자산 등록
            </Button>
          </div>
        )}
      </header>
      {isReordering ? (
        <SameGroupReorderList groups={reorderGroups} orderDraftByGroup={orderDraftByGroup} onMove={moveItem} />
      ) : (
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
                        <strong className={cn('flex min-w-0 items-center gap-1 truncate text-[13px] font-bold min-[360px]:text-sm', asset.inactive && 'text-muted-foreground line-through')}>
                          <span className="truncate">{asset.name}</span>
                          {asset.isPrivate ? (
                            <Badge variant="neutral" size="sm" className="shrink-0 gap-0.5">
                              <Lock aria-hidden="true" className="size-2.5" />
                              비공개
                            </Badge>
                          ) : null}
                        </strong>
                        <div className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                          <OwnerName ledgerId={settings.ledger.id} owner={owners.get(asset.ownerMemberId)} />
                          <span className="truncate">
                            {getSubtypeName(asset)}
                            {value === 'liability' && asset.institution ? ` · ${asset.institution}` : ''}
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
                      <th scope="col" className="w-[146px] py-2 pl-2 pr-4 text-left font-medium lg:w-44">
                        {column}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/80">
                    {assets.map((asset) => {
                      const editable = canEdit(asset.ownerMemberId);
                      return (
                        <tr
                          key={asset.id}
                          role={editable ? 'button' : undefined}
                          tabIndex={editable ? 0 : undefined}
                          aria-label={editable ? `${asset.name} 관리` : undefined}
                          onClick={editable ? () => onEditAsset(asset) : undefined}
                          onKeyDown={
                            editable
                              ? (event) => {
                                  if (event.key !== 'Enter' && event.key !== ' ') return;
                                  event.preventDefault();
                                  onEditAsset(asset);
                                }
                              : undefined
                          }
                          className={cn(
                            'transition-colors',
                            editable && 'cursor-pointer hover:bg-muted/35 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary',
                            asset.inactive && 'bg-muted/25 opacity-75'
                          )}
                        >
                          <td className="py-2.5 pl-4 pr-2">
                            <div className="flex min-w-0 items-center gap-1.5">
                              <span className={cn('truncate font-semibold', asset.inactive && 'text-muted-foreground line-through')} title={asset.name}>
                                {asset.name}
                              </span>
                              {asset.isPrivate ? (
                                <Badge variant="neutral" size="sm" className="shrink-0 gap-0.5">
                                  <Lock aria-hidden="true" className="size-2.5" />
                                  비공개
                                </Badge>
                              ) : null}
                              {asset.inactive ? (
                                <Badge variant="neutral" className="shrink-0">
                                  사용 중지
                                </Badge>
                              ) : null}
                            </div>
                            {asset.memo ? <p className="mt-0.5 truncate text-xs text-muted-foreground">{asset.memo}</p> : null}
                          </td>
                          <td className="px-2 py-2.5 text-xs font-medium">
                            <OwnerName ledgerId={settings.ledger.id} owner={owners.get(asset.ownerMemberId)} />
                          </td>
                          <td className="px-2 py-2.5">
                            <p className="truncate text-xs font-medium">{getSubtypeName(asset)}</p>
                            {value === 'cash_account' && asset.institution ? <p className="mt-0.5 truncate text-[11px] text-muted-foreground">{asset.institution}</p> : null}
                          </td>
                          <td className="py-2.5 pl-2 pr-4">
                            {value === 'cash_account' ? (
                              <AssetConnections asset={asset} settings={settings} />
                            ) : (
                              <span className="block truncate text-xs text-muted-foreground">
                                {value === 'receivable_deposit'
                                  ? '—'
                                  : value === 'savings_deposit' || value === 'investment' || value === 'real_estate' || value === 'liability'
                                    ? asset.institution || '—'
                                    : '—'}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
