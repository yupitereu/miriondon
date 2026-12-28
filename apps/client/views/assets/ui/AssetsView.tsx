'use client';

import { getKstDateParts, type AssetKind } from '@repo/domain';
import { EmptyState, FilterChipGroup, FilterMultiSelect, FilterResetButton, SearchFilterToolbar, SummaryHeroCard, type SummaryHeroMetric } from '@repo/ui-composition';
import {
  Badge,
  Button,
  Card,
  CardContent,
  NoticeBox,
  Popover,
  PopoverContent,
  PopoverTrigger,
  SearchInput,
  Sheet,
  SheetBody,
  SheetContent,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  cn
} from '@repo/ui-core';
import { ArrowUpDown, Calculator, ChevronDown, ChevronRight, CreditCard, Lock, Plus, SlidersHorizontal, StickyNote } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';

import {
  ASSET_GROUP_ORDER,
  ASSET_GROUP_VISUALS,
  computeAssetReturn,
  computeAssetsSummary,
  formatAssetReturnRate,
  formatQuantityWithUnit,
  getAssetCurrentValuation,
  getAssetExpectedTotals,
  getAssetProjectedBalance,
  getAssetSubtypeLabel,
  getCounterpartyRoleLabel
} from '../model/assets-data';

import { AssetDetailDialog, LivingBudgetDiffDialog, type AssetBalanceEditSubmitPayload } from './AssetsDialogs';

import { InstitutionLogo, MemberAvatar, resolveInstitutionLogoCode, type LedgerSummary } from '@/entities/ledger';
import { ASSET_SUBTYPES, SameGroupReorderList, getAssetSubtypeIconMeta, type ReorderGroup } from '@/features/ledger-assets';
import { SAVED_ROW_HIGHLIGHT_CLASS, formatSignedWon, formatWon, useStoredJson } from '@/shared/lib';
import type { AssetOverviewItemDto, AssetsOverviewResponseDto, LedgerMemberProfileDto, LedgerSettingsResponseDto } from '@/shared/types';
import { AppShell } from '@/widgets/app-shell';

const VALID_ASSET_KINDS = new Set<string>(ASSET_GROUP_ORDER.map((g) => g.key));
const EMPTY_COLLAPSED_GROUPS: AssetKind[] = [];
const parseCollapsedKindList = (parsed: unknown): AssetKind[] | null =>
  Array.isArray(parsed) ? parsed.filter((item): item is AssetKind => typeof item === 'string' && VALID_ASSET_KINDS.has(item)) : null;

const AssetMemoPopover = ({ assetName, memo, compact = false }: { assetName: string; memo?: string | null; compact?: boolean }) => {
  if (!memo) return null;

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`${assetName} 메모 보기`}
          className={cn(
            'inline-flex cursor-pointer items-center gap-1 rounded-md border border-border/70 bg-muted/45 text-muted-foreground transition-colors hover:border-primary/40 hover:bg-primary-tint/50 hover:text-primary focus-visible:outline-2 focus-visible:outline-primary',
            compact ? 'size-5 justify-center' : 'px-1.5 py-0.5 text-[11px] font-medium'
          )}
        >
          <StickyNote aria-hidden="true" className="size-3 shrink-0" />
          {!compact ? <span>메모</span> : null}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[min(18rem,calc(100vw-2rem))] p-3 text-xs leading-relaxed text-foreground break-keep">
        <p className="mb-1 text-[11px] font-bold text-muted-foreground">{assetName} 메모</p>
        <p className="whitespace-pre-wrap">{memo}</p>
      </PopoverContent>
    </Popover>
  );
};

const ExpectedAmounts = ({ inflow, outflow }: { inflow: number; outflow: number }) => (
  <span className="flex flex-col gap-0.5 font-semibold">
    {inflow > 0 ? (
      <span className="text-income">
        <span className="md:sr-only">입금 예정 </span>
        {formatSignedWon(inflow)}
      </span>
    ) : null}
    {outflow > 0 ? (
      <span className="text-expense">
        <span className="md:sr-only">출금 예정 </span>
        {formatSignedWon(-outflow)}
      </span>
    ) : null}
  </span>
);

const AssetSubtypeBadge = ({ kind, subtype, label, className }: { kind?: string; subtype: string; label: string; className?: string }) => {
  const { icon: Icon, colorClass } = getAssetSubtypeIconMeta(subtype, kind);
  return (
    <span className={cn('inline-flex min-w-0 items-center gap-1', className)}>
      <Icon aria-hidden="true" className={cn('size-3.5 shrink-0', colorClass)} />
      <span className="truncate">{label}</span>
    </span>
  );
};

const AssetInstitutionCellIcon = ({ institution, kind, subtype }: { institution?: string | null; kind?: string; subtype: string }) => {
  if (resolveInstitutionLogoCode(institution)) {
    return <InstitutionLogo name={institution} size="xs" />;
  }
  const { icon: Icon, colorClass } = getAssetSubtypeIconMeta(subtype, kind);
  return <Icon aria-hidden="true" className={cn('size-3.5 shrink-0', colorClass)} />;
};

const AssetOwnerDescription = ({
  ledgerId,
  assetName,
  member,
  typeLabel,
  memo,
  className
}: {
  ledgerId: string;
  assetName: string;
  member: LedgerMemberProfileDto | undefined;
  typeLabel?: string;
  memo?: string | null;
  className?: string;
}) => (
  <div className={cn('flex min-w-0 items-center gap-1.5 text-muted-foreground', className)}>
    {member ? (
      <>
        <span className="inline-flex shrink-0 md:hidden">
          <MemberAvatar ledgerId={ledgerId} memberId={member.id} size="xs" variant="avatar" />
        </span>
        <span className="hidden shrink-0 md:inline-flex">
          <MemberAvatar ledgerId={ledgerId} memberId={member.id} size="xs" variant="compact" />
        </span>
      </>
    ) : null}
    <span className="hidden shrink-0 md:inline-flex" onClick={(event) => event.stopPropagation()}>
      <AssetMemoPopover assetName={assetName} memo={memo} />
    </span>
    {typeLabel ? <span className="min-w-0 truncate md:hidden">{typeLabel}</span> : null}
    <span className="ml-auto shrink-0 md:hidden" onClick={(event) => event.stopPropagation()}>
      <AssetMemoPopover assetName={assetName} memo={memo} compact />
    </span>
  </div>
);

const getCurrentKstMonthLabel = (): string => {
  return `${getKstDateParts().month}월`;
};

export const AssetsView = ({
  data,
  memberProfiles,
  ledgers,
  activeLedgerId,
  onLedgerChange,
  isSavingBalance,
  onSaveBalance,
  onAddAsset,
  onEditAssetInfo,
  inactiveAssets = [],
  onEditInactiveAsset,
  highlightedAssetId,
  reopenDetailRequest,
  canReorderAssets = false,
  isReordering = false,
  reorderGroups = [],
  orderDraftByGroup = {},
  isSavingOrder = false,
  onStartReorder,
  onCancelReorder,
  onSaveReorder,
  onMoveReorderItem,
  overlays
}: {
  data: AssetsOverviewResponseDto;
  memberProfiles: readonly LedgerMemberProfileDto[];
  ledgers: LedgerSummary[];
  activeLedgerId: string;
  onLedgerChange: (ledgerId: string) => void;
  isSavingBalance: boolean;
  onSaveBalance: (payload: AssetBalanceEditSubmitPayload, onDone: () => void) => void;
  onAddAsset: () => void;
  onEditAssetInfo: (assetId: string) => void;
  inactiveAssets?: readonly LedgerSettingsResponseDto['assets'][number][];
  onEditInactiveAsset?: (asset: LedgerSettingsResponseDto['assets'][number]) => void;
  highlightedAssetId?: string | null;
  reopenDetailRequest?: { assetId: string; nonce: number } | null;
  canReorderAssets?: boolean;
  isReordering?: boolean;
  reorderGroups?: readonly ReorderGroup[];
  orderDraftByGroup?: Record<string, string[]>;
  isSavingOrder?: boolean;
  onStartReorder?: () => void;
  onCancelReorder?: () => void;
  onSaveReorder?: () => void;
  onMoveReorderItem?: (groupKey: string, fromIndex: number, toIndex: number) => void;
  overlays?: ReactNode;
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedOwners, setSelectedOwners] = useState<Set<string>>(() => new Set());
  const [selectedKinds, setSelectedKinds] = useState<Set<string>>(() => new Set());
  const [selectedInstitutions, setSelectedInstitutions] = useState<Set<string>>(() => new Set());
  const [filterOpen, setFilterOpen] = useState(false);
  const [hasToggledGroup, setHasToggledGroup] = useState(false);
  const [collapsedGroupList, setCollapsedGroupList] = useStoredJson<AssetKind[]>(
    activeLedgerId ? `miriondon:assets:collapsed:${activeLedgerId}` : '',
    EMPTY_COLLAPSED_GROUPS,
    parseCollapsedKindList
  );
  const collapsedGroups = useMemo(() => new Set(collapsedGroupList), [collapsedGroupList]);

  const [detailAssetState, setDetailAssetState] = useState<{ open: boolean; assetId: string | null; nonce: number }>({
    open: false,
    assetId: null,
    nonce: 0
  });
  const [diffDialogOpen, setDiffDialogOpen] = useState(false);
  const [inactiveExpanded, setInactiveExpanded] = useState(false);

  const memberById = useMemo(() => new Map(memberProfiles.map((member) => [member.id, member])), [memberProfiles]);
  const ownerOptions = useMemo(() => memberProfiles.map((member) => member.name), [memberProfiles]);
  const memberByName = useMemo(() => new Map(memberProfiles.map((member) => [member.name, member])), [memberProfiles]);

  const toggleGroupCollapsed = (key: AssetKind) => {
    setHasToggledGroup(true);
    setCollapsedGroupList((prev) => (prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]));
  };

  const selectedOwnerIds = useMemo(() => {
    if (selectedOwners.size === 0) return null;
    const ids = new Set<string>();
    for (const name of selectedOwners) {
      const m = memberByName.get(name);
      if (m) ids.add(m.id);
    }
    return ids;
  }, [selectedOwners, memberByName]);

  const getCounterpartyName = useCallback(
    (asset: AssetOverviewItemDto) => (asset.counterpartyMemberId ? (memberById.get(asset.counterpartyMemberId)?.name ?? '구성원') : asset.counterparty),
    [memberById]
  );

  const groupLabelByKey = useMemo(() => new Map(ASSET_GROUP_ORDER.map((group) => [group.key, group.label])), []);
  const groupKeyByLabel = useMemo(() => new Map(ASSET_GROUP_ORDER.map((group) => [group.label, group.key])), []);
  const assetTypeOptions = useMemo(() => ASSET_GROUP_ORDER.map((group) => group.label), []);
  const institutionOptions = useMemo(() => {
    const institutions = new Set<string>();
    for (const item of data.assets) {
      const value = item.institution?.trim();
      if (value) institutions.add(value);
    }
    return Array.from(institutions).sort((a, b) => a.localeCompare(b, 'ko'));
  }, [data.assets]);
  const filteredAssets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return data.assets.filter((item) => {
      if (selectedOwnerIds && !selectedOwnerIds.has(item.ownerMemberId)) return false;
      if (selectedKinds.size && !selectedKinds.has(groupLabelByKey.get(item.kind) ?? '')) return false;
      if (selectedInstitutions.size && !selectedInstitutions.has(item.institution?.trim() ?? '')) return false;
      if (!q) return true;
      const groupLabel = groupLabelByKey.get(item.kind) ?? '';
      const ownerName = memberById.get(item.ownerMemberId)?.name ?? '';
      const typeLabel = getAssetSubtypeLabel(item.kind, item.subtype);
      return [item.name, item.institution ?? '', typeLabel, ownerName, getCounterpartyName(item) ?? '', groupLabel].some((field) => field.toLowerCase().includes(q));
    });
  }, [data.assets, searchQuery, selectedOwnerIds, selectedKinds, selectedInstitutions, groupLabelByKey, memberById, getCounterpartyName]);

  const summaryAssets = useMemo(() => filteredAssets.filter((item) => !item.isPrivate), [filteredAssets]);
  const privateAssets = useMemo(() => filteredAssets.filter((item) => Boolean(item.isPrivate)), [filteredAssets]);
  const privateSummary = useMemo(() => computeAssetsSummary(privateAssets), [privateAssets]);

  const overallSummary = useMemo(() => computeAssetsSummary(summaryAssets), [summaryAssets]);
  const overallExpectedNet = useMemo(
    () =>
      summaryAssets.reduce((sum, item) => {
        if (item.kind === 'liability' || item.currentValuation === null) return sum;
        const { inflow, outflow } = getAssetExpectedTotals(item);
        return sum + inflow - outflow;
      }, 0),
    [summaryAssets]
  );
  const overallProjectedNetWorth = overallSummary.netWorth + overallExpectedNet;

  const livingAssets = useMemo(() => data.assets.filter((item) => !item.isPrivate && item.kind === 'cash_account'), [data.assets]);
  const livingProjectedTotal = useMemo(() => livingAssets.reduce((sum, item) => sum + (getAssetProjectedBalance(item) ?? 0), 0), [livingAssets]);
  const livingBudgetDiff = livingProjectedTotal - data.livingBudgetBaseline;
  const currentMonthLabel = useMemo(() => getCurrentKstMonthLabel(), []);

  const groupedAssets = useMemo(
    () => ASSET_GROUP_ORDER.map((meta) => ({ meta, items: summaryAssets.filter((item) => item.kind === meta.key) })).filter(({ items }) => items.length > 0),
    [summaryAssets]
  );

  const filterCount = selectedOwners.size + selectedKinds.size + selectedInstitutions.size;
  const hasActiveFilters = Boolean(searchQuery.trim() || selectedOwners.size || selectedKinds.size || selectedInstitutions.size);

  const detailAsset = useMemo(() => data.assets.find((item) => item.id === detailAssetState.assetId) ?? null, [data.assets, detailAssetState.assetId]);

  const handleResetFilters = () => {
    setSearchQuery('');
    setSelectedOwners(new Set());
    setSelectedKinds(new Set());
    setSelectedInstitutions(new Set());
  };

  const handleOpenAssetDetail = (asset: AssetOverviewItemDto) => {
    setDetailAssetState((prev) => ({ open: true, assetId: asset.id, nonce: prev.nonce + 1 }));
  };

  useEffect(() => {
    if (!reopenDetailRequest) return;
    setDetailAssetState((prev) => ({ open: true, assetId: reopenDetailRequest.assetId, nonce: prev.nonce + 1 }));
  }, [reopenDetailRequest]);

  const handleRowKeyDown = (event: React.KeyboardEvent<HTMLElement>, asset: AssetOverviewItemDto) => {
    if (event.target !== event.currentTarget && event.target instanceof HTMLElement && event.target.closest('button, a')) {
      return;
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      handleOpenAssetDetail(asset);
    }
  };

  const memberFilter = {
    label: '구성원',
    options: ownerOptions,
    selected: selectedOwners,
    onChange: setSelectedOwners,
    renderOption: (option: string) => {
      const member = memberByName.get(option);
      return member ? <MemberAvatar ledgerId={activeLedgerId} memberId={member.id} size="xs" variant="compact" /> : <span>{option}</span>;
    }
  };
  const typeFilter = {
    label: '자산 유형',
    options: assetTypeOptions,
    selected: selectedKinds,
    onChange: setSelectedKinds,
    renderOption: (option: string) => {
      const key = groupKeyByLabel.get(option);
      const visual = key ? ASSET_GROUP_VISUALS[key] : undefined;
      const Icon = visual?.icon;
      return (
        <span className="inline-flex items-center gap-1.5">
          {Icon && visual ? (
            <span aria-hidden="true" className={cn('inline-flex size-4 shrink-0 items-center justify-center rounded-sm', visual.iconBoxClass)}>
              <Icon className="size-3" />
            </span>
          ) : null}
          <span>{option}</span>
        </span>
      );
    }
  };
  const institutionFilter = {
    label: '금융기관',
    options: institutionOptions,
    selected: selectedInstitutions,
    onChange: setSelectedInstitutions,
    renderOption: (option: string) => (
      <span className="inline-flex items-center gap-1.5">
        <InstitutionLogo name={option} size="xs" />
        <span>{option}</span>
      </span>
    )
  };

  const summaryItems = useMemo<SummaryHeroMetric[]>(
    () => [
      {
        label: '총자산',
        value: formatWon(overallSummary.totalAssets),
        helpLabel: '총자산 계산 기준 안내',
        helpText: '부채를 제외한 수동 보유금과 평가액(외화·금·은 참고 환산 포함) 합계예요.'
      },
      {
        label: '총부채',
        value: formatWon(overallSummary.totalDebt),
        helpLabel: '총부채 계산 기준 안내',
        helpText: '대출 남은 원금과 차입금·임대 보증금 등 부채 항목 합계예요.'
      }
    ],
    [overallSummary.totalAssets, overallSummary.totalDebt]
  );

  const topNotice =
    livingAssets.length > 0 && livingBudgetDiff !== 0 ? (
      <NoticeBox variant="warning">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs leading-5 font-medium text-foreground tabular-nums break-keep">
            생활비 예상 잔액이 {currentMonthLabel} 남은 예산보다{' '}
            <strong className="font-bold text-warning">
              {formatWon(Math.abs(livingBudgetDiff))} {livingBudgetDiff > 0 ? '더 많아요' : '더 적어요'}
            </strong>
            .
          </span>
          <button
            type="button"
            onClick={() => setDiffDialogOpen(true)}
            className="inline-flex shrink-0 cursor-pointer items-center gap-1 text-xs font-bold text-warning underline-offset-2 hover:underline"
          >
            <Calculator className="size-3.5" />
            <span>계산 내역 보기</span>
          </button>
        </div>
      </NoticeBox>
    ) : null;

  const renderHeaderActions = (size: 'sm' | 'md') =>
    isReordering ? (
      <div className="flex shrink-0 items-center gap-1.5">
        <Button type="button" variant="outline" size={size} disabled={isSavingOrder} onClick={onCancelReorder}>
          취소
        </Button>
        <Button type="button" variant="primary" size={size} disabled={isSavingOrder} onClick={onSaveReorder}>
          {isSavingOrder ? '저장 중…' : '완료'}
        </Button>
      </div>
    ) : (
      <div className="flex shrink-0 items-center gap-1.5">
        {!hasActiveFilters && canReorderAssets && onStartReorder ? (
          <Button type="button" variant="outline" size={size} aria-label="자산 순서 변경" onClick={onStartReorder}>
            <ArrowUpDown className="size-3.5" />
            <span>순서 변경</span>
          </Button>
        ) : null}
        <Button type="button" variant="primary" size={size} onClick={onAddAsset} className="gap-1">
          <Plus className="size-4" />
          <span>자산 추가</span>
        </Button>
      </div>
    );

  return (
    <AppShell
      activeNav="assets"
      title="자산 현황"
      ledgers={ledgers}
      ledgerId={activeLedgerId}
      onLedgerChange={onLedgerChange}
      topNotice={isReordering ? null : topNotice}
      mobileActions={renderHeaderActions('sm')}
      desktopActions={renderHeaderActions('md')}
      overlays={overlays}
    >
      {isReordering && onMoveReorderItem ? (
        <SameGroupReorderList groups={reorderGroups} orderDraftByGroup={orderDraftByGroup} onMove={onMoveReorderItem} />
      ) : (
      <>
      <section aria-label="자산 요약">
        <SummaryHeroCard
          variant="hero"
          title="순자산"
          titleAs="span"
          action={
            hasActiveFilters ? (
              <span className="rounded-full border border-hero-foreground/25 bg-hero-foreground/15 px-3 py-0.5 text-[11px] font-semibold text-hero-foreground">검색 결과</span>
            ) : null
          }
          helpLabel="순자산 계산 기준 안내"
          helpText={
            overallExpectedNet !== 0 ? (
              <>
                <strong className="font-bold">순자산 = 현재 순자산 + 예정 순변동</strong>
                <span className="mt-1 block text-muted-foreground">외화·금·은은 참고 환산가를 적용해요.</span>
              </>
            ) : (
              <>
                <strong className="font-bold">순자산 = 총자산 − 총부채</strong>이며, 직접 입력한 현재 잔액·평가액(외화·금·은 참고 환산 포함)만 합산해요.
              </>
            )
          }
          value={formatWon(overallProjectedNetWorth)}
          items={overallExpectedNet === 0 ? summaryItems : undefined}
          groups={
            overallExpectedNet !== 0
              ? [
                  {
                    key: 'assets-debt',
                    items: [
                      { label: '총자산', value: formatWon(overallSummary.totalAssets) },
                      { label: '총부채', value: formatWon(overallSummary.totalDebt) }
                    ]
                  },
                  {
                    key: 'current-expected',
                    items: [
                      { label: '현재 순자산', value: formatWon(overallSummary.netWorth) },
                      {
                        label: '예정 순변동',
                        value: formatSignedWon(overallExpectedNet),
                        helpLabel: '예정 순변동 안내',
                        helpText: '자산 계좌에 잡힌 예정 입금과 예정 출금(카드 대금·고정지출 등)을 합산한 금액이에요.'
                      }
                    ]
                  }
                ]
              : undefined
          }
        />
      </section>

      <Link
        href="/settings/cards"
        className="group flex min-w-0 items-center justify-between gap-2.5 rounded-xl border border-income/20 bg-linear-to-b from-income-tint/35 to-card px-3 py-2.5 text-left transition-colors hover:border-income/45 hover:from-income-tint/55 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-primary md:p-3.5"
      >
        <div className="flex min-w-0 flex-1 items-center gap-2.5 lg:gap-3">
          <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-income-tint text-income ring-1 ring-inset ring-income/15 md:size-9">
            <CreditCard aria-hidden="true" className="size-4" />
          </span>
          <div className="min-w-0 flex flex-col gap-0.5">
            <span className="truncate text-xs font-bold text-foreground md:text-sm">카드 관리</span>
            <span className="truncate text-[11px] font-medium text-muted-foreground md:text-xs">신용·체크카드 및 결제 계좌·실적 조건을 관리해요</span>
          </div>
        </div>
        <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-income" />
      </Link>

      <SearchFilterToolbar
        ariaLabel="자산 검색 및 필터"
        search={<SearchInput size="md" value={searchQuery} onValueChange={setSearchQuery} placeholder="내역 검색" aria-label="자산 검색" wrapperClassName="min-w-0 flex-1" />}
        mobileAction={
          <button
            type="button"
            aria-label={filterCount > 0 ? `상세 검색 ${filterCount}개 선택됨` : '상세 검색'}
            onClick={() => setFilterOpen(true)}
            className={cn(
              'inline-flex min-h-control-md shrink-0 items-center justify-center gap-1.5 rounded-lg border px-3 text-xs transition-colors md:hidden',
              filterCount > 0 ? 'border-primary bg-primary-tint font-bold text-primary' : 'border-border bg-card font-semibold text-foreground hover:bg-muted/40'
            )}
          >
            <SlidersHorizontal className="size-4 shrink-0" />
            <span className="hidden min-[360px]:inline">상세 검색</span>
            {filterCount > 0 ? (
              <span className="inline-flex min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-extrabold text-primary-foreground tabular-nums">{filterCount}</span>
            ) : null}
          </button>
        }
        filters={
          <>
            <FilterMultiSelect {...typeFilter} />
            {institutionOptions.length > 0 ? <FilterMultiSelect {...institutionFilter} /> : null}
            {ownerOptions.length > 1 ? <FilterMultiSelect {...memberFilter} /> : null}
            {hasActiveFilters ? <FilterResetButton onClick={handleResetFilters} /> : null}
          </>
        }
        filtersClassName="md:gap-2"
      />

      {/* 자산 유형별 내역 */}
      {data.assets.length === 0 ? (
        <Card padding="none">
          <CardContent className="p-0">
            <EmptyState
              title="등록된 자산·부채가 없어요"
              description="계좌, 현금, 저축·투자, 부채 항목을 등록하면 자산 현황을 한눈에 확인할 수 있어요."
              actions={
                <Button type="button" variant="primary" size="sm" onClick={onAddAsset}>
                  <Plus className="size-4" />
                  <span>자산 추가</span>
                </Button>
              }
            />
          </CardContent>
        </Card>
      ) : groupedAssets.length === 0 ? (
        <Card padding="none">
          <CardContent className="p-0">
            <EmptyState
              title="조건에 맞는 자산·부채 항목이 없어요"
              description="검색어와 필터를 초기화해 전체 현황을 확인해 보세요."
              actions={
                hasActiveFilters ? (
                  <Button type="button" variant="outline" size="sm" onClick={handleResetFilters}>
                    필터 초기화
                  </Button>
                ) : undefined
              }
            />
          </CardContent>
        </Card>
      ) : (
        <div className="flex flex-col gap-5">
          {groupedAssets.map(({ meta, items }) => {
            const visual = ASSET_GROUP_VISUALS[meta.key];
            const GroupIcon = visual.icon;
            const isLiquid = meta.key === 'cash_account';
            const showExpectedFlow = isLiquid || meta.key === 'savings_deposit';
            const isInvestmentGroup = meta.key === 'investment';
            const showCounterpartyColumn = meta.key === 'receivable_deposit' || meta.key === 'liability';
            const isDebtGroup = meta.key === 'liability';
            const showInstitutionColumn = items.some((item) => Boolean(item.institution));
            const groupCurrentTotal = items.reduce((sum, item) => sum + (getAssetCurrentValuation(item) ?? 0), 0);
            const groupHasExpected = showExpectedFlow && items.some((item) => item.expectedFlows.length > 0);
            const groupProjectedTotal = showExpectedFlow ? items.reduce((sum, item) => sum + (getAssetProjectedBalance(item) ?? 0), 0) : groupCurrentTotal;
            const isCollapsed = !hasActiveFilters && collapsedGroups.has(meta.key);

            return (
              <section key={meta.key} aria-label={meta.label} className="flex flex-col overflow-hidden rounded-xl border border-border bg-card">
                <button
                  type="button"
                  aria-expanded={!isCollapsed}
                  onClick={() => toggleGroupCollapsed(meta.key)}
                  className={cn(
                    'flex w-full cursor-pointer items-center justify-between gap-2 px-list-x py-list-y text-left transition-colors hover:brightness-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/30 md:px-4',
                    !isCollapsed && 'border-b border-border',
                    visual.headerBgClass
                  )}
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    <span className={cn('inline-flex size-7 shrink-0 items-center justify-center rounded-lg', visual.iconBoxClass)}>
                      <GroupIcon className="size-4" />
                    </span>
                    <div className="flex min-w-0 flex-wrap items-center gap-x-1 gap-y-0.5 md:gap-1.5">
                      <h3 className="text-[13px] font-extrabold tracking-tight break-keep text-foreground min-[360px]:text-sm min-[360px]:whitespace-nowrap sm:text-base">{meta.label}</h3>
                      <Badge size="sm" variant="count" className="shrink-0">
                        {items.length}건
                      </Badge>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2 tabular-nums">
                    <div className="flex flex-col items-end gap-0.5">
                      <span className={cn('text-[13px] font-extrabold tracking-tight min-[360px]:text-sm sm:text-lg', visual.totalTextClass)}>{formatWon(groupCurrentTotal)}</span>
                      {groupHasExpected ? <span className="text-right text-[11px] font-bold text-primary min-[360px]:text-xs sm:text-sm">예상 잔액 {formatWon(groupProjectedTotal)}</span> : null}
                    </div>
                    <ChevronDown aria-hidden="true" className={cn('size-4 shrink-0 text-muted-foreground transition-transform duration-200', !isCollapsed && 'rotate-180')} />
                  </div>
                </button>

                <div
                  aria-hidden={isCollapsed}
                  className={cn(
                    'grid motion-reduce:transition-none',
                    hasToggledGroup && 'transition-[grid-template-rows,opacity] duration-200 ease-out',
                    isCollapsed ? 'grid-rows-[0fr] opacity-0' : 'grid-rows-[1fr] opacity-100'
                  )}
                >
                  <div className="min-h-0 overflow-hidden" inert={isCollapsed || undefined}>
                    {/* Mobile Stacked Rows (< 768px) */}
                    <div className="divide-y divide-border/80 md:hidden">
                      {items.map((item) => {
                        const currentVal = getAssetCurrentValuation(item);
                        const assetReturn = computeAssetReturn(currentVal, item.principal);
                        const { inflow, outflow } = getAssetExpectedTotals(item);
                        const hasExpected = showExpectedFlow && (inflow > 0 || outflow > 0);
                        const projectedVal = getAssetProjectedBalance(item);
                        const isQuoteAsset = Boolean(item.marketQuote);
                        const typeLabel = getAssetSubtypeLabel(item.kind, item.subtype);
                        const { icon: SubtypeIcon, colorClass: subtypeColorClass } = getAssetSubtypeIconMeta(item.subtype, item.kind);
                        const isNegativeCurrent = !isDebtGroup && currentVal !== null && currentVal < 0;
                        const isNegativeProjected = !isDebtGroup && projectedVal !== null && projectedVal < 0;
                        const hasNegative = isNegativeCurrent || isNegativeProjected;

                        return (
                          <div
                            key={item.id}
                            role="button"
                            tabIndex={0}
                            onClick={() => handleOpenAssetDetail(item)}
                            onKeyDown={(event) => handleRowKeyDown(event, item)}
                            className={cn(
                              'flex cursor-pointer flex-col gap-0.5 px-list-x py-3 transition-colors duration-500',
                              item.id === highlightedAssetId
                                ? SAVED_ROW_HIGHLIGHT_CLASS
                                : hasNegative
                                  ? 'bg-destructive-tint/25 hover:bg-destructive-tint/35'
                                  : 'hover:bg-muted/25'
                            )}
                          >
                            <div className="flex min-w-0 items-center gap-2.5 text-left">
                              {resolveInstitutionLogoCode(item.institution) ? (
                                <InstitutionLogo name={item.institution} size="lg" showNameOnHover />
                              ) : (
                                <span
                                  aria-hidden="true"
                                  className={cn('inline-flex size-8 shrink-0 items-center justify-center rounded-full', visual.iconBoxClass)}
                                >
                                  <SubtypeIcon className={cn('size-4', subtypeColorClass)} />
                                </span>
                              )}
                              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                                <div className="flex min-w-0 items-center justify-between gap-2">
                                  <div className="min-w-0 flex-1">
                                    <span className="flex min-w-0 items-center gap-1 min-[360px]:gap-1.5">
                                      <span className="truncate text-[13px] font-bold text-foreground min-[360px]:text-sm">{item.name}</span>
                                    </span>
                                  </div>
                                  <span className="flex shrink-0 items-center gap-0.5 tabular-nums">
                                    <span
                                      className={cn(
                                        'text-[13px] min-[360px]:text-sm',
                                        isNegativeCurrent
                                          ? 'font-extrabold text-destructive'
                                          : isDebtGroup && !isQuoteAsset
                                            ? 'font-bold text-destructive'
                                            : 'font-bold text-foreground'
                                      )}
                                    >
                                      {isQuoteAsset && item.marketQuote ? formatQuantityWithUnit(item.marketQuote) : currentVal !== null ? formatWon(currentVal) : '—'}
                                    </span>
                                  </span>
                                </div>
                                <div className="min-w-0 flex flex-col gap-0.5">
                                  <div className="flex min-w-0 items-center justify-between gap-2">
                                    <div className="min-w-0">
                                      <AssetOwnerDescription
                                        ledgerId={activeLedgerId}
                                        assetName={item.name}
                                        member={ownerOptions.length > 1 ? memberById.get(item.ownerMemberId) : undefined}
                                        typeLabel={typeLabel}
                                        memo={item.memo}
                                        className="text-xs"
                                      />
                                    </div>
                                    {isQuoteAsset ? (
                                      <span className="shrink-0 whitespace-nowrap text-xs font-bold text-primary tabular-nums min-[360px]:text-sm">
                                        {currentVal !== null ? `≈ ${formatWon(currentVal)}` : '—'}
                                      </span>
                                    ) : assetReturn ? (
                                      <span className="shrink-0 whitespace-nowrap text-right text-[10px] font-medium text-muted-foreground tabular-nums min-[360px]:text-[11px]">
                                        손익{' '}
                                        <span className={cn('font-semibold', assetReturn.profit > 0 ? 'text-income' : assetReturn.profit < 0 ? 'text-expense' : 'text-muted-foreground')}>
                                          {formatSignedWon(assetReturn.profit)}
                                          {assetReturn.ratePct !== null ? ` (${formatAssetReturnRate(assetReturn.ratePct)})` : ''}
                                        </span>
                                      </span>
                                    ) : null}
                                  </div>
                                  {isQuoteAsset && assetReturn ? (
                                    <span className="self-end text-right text-[10px] font-medium text-muted-foreground tabular-nums min-[360px]:text-[11px]">
                                      손익{' '}
                                      <span className={cn('font-semibold', assetReturn.profit > 0 ? 'text-income' : assetReturn.profit < 0 ? 'text-expense' : 'text-muted-foreground')}>
                                        {formatSignedWon(assetReturn.profit)}
                                        {assetReturn.ratePct !== null ? ` (${formatAssetReturnRate(assetReturn.ratePct)})` : ''}
                                      </span>
                                    </span>
                                  ) : null}
                                </div>
                              </div>
                            </div>

                            {hasExpected ? (
                              <div className={cn('mt-1 flex w-full flex-wrap items-center justify-between gap-2 rounded-lg px-3 py-1.5 text-[11px] tabular-nums', isNegativeProjected ? 'bg-destructive-tint/60' : 'bg-muted/45')}>
                                <ExpectedAmounts inflow={inflow} outflow={outflow} />
                                <span className={cn('shrink-0', isNegativeProjected ? 'font-extrabold text-destructive' : 'font-semibold text-primary')}>
                                  예상 잔액 {projectedVal !== null ? formatWon(projectedVal) : '—'}
                                </span>
                              </div>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>

                    {/* Tablet / PC Table (>= 768px) */}
                    <div className="hidden overflow-x-auto md:block">
                      {showExpectedFlow ? (
                        <table className="w-full table-fixed border-collapse text-sm">
                          <thead>
                            <tr className="border-b border-border/80 bg-muted/30 text-[11px] font-medium text-muted-foreground">
                              <th className="py-2 pl-4 pr-2 text-left font-medium">자산 항목</th>
                              {showInstitutionColumn ? <th className="w-32 px-2 py-2 text-left font-medium whitespace-nowrap lg:w-36">금융기관</th> : null}
                              <th className="w-28 px-2 py-2 text-left font-medium whitespace-nowrap lg:w-32">유형</th>
                              <th className="w-28 px-2 py-2 text-right font-medium whitespace-nowrap lg:w-32">현재 잔액</th>
                              <th className="w-24 px-2 py-2 text-right font-medium whitespace-nowrap lg:w-28">입출금 예정</th>
                              <th className="w-40 py-2 pl-2 pr-4 text-right font-medium whitespace-nowrap lg:w-44">예상 잔액</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border/80">
                            {items.map((item) => {
                              const currentVal = getAssetCurrentValuation(item);
                              const assetReturn = computeAssetReturn(currentVal, item.principal);
                              const { inflow, outflow } = getAssetExpectedTotals(item);
                              const hasExpected = inflow > 0 || outflow > 0;
                              const projectedVal = getAssetProjectedBalance(item);
                              const typeLabel = getAssetSubtypeLabel(item.kind, item.subtype);
                              const isNegativeCurrent = currentVal !== null && currentVal < 0;
                              const isNegativeProjected = projectedVal !== null && projectedVal < 0;
                              const hasNegative = isNegativeCurrent || isNegativeProjected;
                              return (
                                <tr
                                  key={item.id}
                                  tabIndex={0}
                                  onClick={() => handleOpenAssetDetail(item)}
                                  onKeyDown={(event) => handleRowKeyDown(event, item)}
                                  className={cn(
                                    'cursor-pointer transition-colors duration-500',
                                    item.id === highlightedAssetId
                                      ? SAVED_ROW_HIGHLIGHT_CLASS
                                      : hasNegative
                                        ? 'bg-destructive-tint/25 hover:bg-destructive-tint/35'
                                        : 'hover:bg-muted/25'
                                  )}
                                >
                                  <td className="min-w-0 py-3 pl-4 pr-2">
                                    <div className="flex min-w-0 flex-col gap-0.5">
                                      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                                        <span className="truncate text-left font-bold text-foreground">{item.name}</span>
                                      </div>
                                      <AssetOwnerDescription
                                        ledgerId={activeLedgerId}
                                        assetName={item.name}
                                        member={ownerOptions.length > 1 ? memberById.get(item.ownerMemberId) : undefined}
                                        typeLabel={typeLabel}
                                        memo={item.memo}
                                        className="text-xs"
                                      />
                                    </div>
                                  </td>
                                  {showInstitutionColumn ? (
                                    <td className="min-w-0 px-2 py-3 text-xs text-muted-foreground">
                                      {item.institution ? (
                                        <span className="inline-flex min-w-0 items-center gap-1.5 font-medium text-foreground">
                                          <AssetInstitutionCellIcon institution={item.institution} kind={item.kind} subtype={item.subtype} />
                                          <span className="truncate">{item.institution}</span>
                                        </span>
                                      ) : (
                                        <span>—</span>
                                      )}
                                    </td>
                                  ) : null}
                                  <td className="px-2 py-3 text-xs text-muted-foreground break-keep">
                                    <AssetSubtypeBadge kind={item.kind} subtype={item.subtype} label={typeLabel} />
                                  </td>
                                  <td className="px-2 py-3 text-right tabular-nums whitespace-nowrap">
                                    <span
                                      className={cn(
                                        isNegativeCurrent ? 'font-extrabold text-destructive' : 'font-bold text-foreground'
                                      )}
                                    >
                                      {item.marketQuote ? formatQuantityWithUnit(item.marketQuote) : currentVal !== null ? formatWon(currentVal) : '—'}
                                    </span>
                                  </td>
                                  <td className="px-2 py-3 text-right text-xs tabular-nums whitespace-nowrap">
                                    {hasExpected ? <ExpectedAmounts inflow={inflow} outflow={outflow} /> : <span className="text-muted-foreground">—</span>}
                                  </td>
                                  <td className="py-3 pl-2 pr-4 text-right tabular-nums whitespace-nowrap">
                                    <span className="flex flex-col items-end gap-0.5">
                                      <span
                                        className={cn(
                                          isNegativeProjected
                                            ? 'font-extrabold text-destructive'
                                            : hasExpected || item.marketQuote
                                              ? 'font-bold text-primary'
                                              : 'font-bold text-foreground'
                                        )}
                                      >
                                        {projectedVal !== null ? `${item.marketQuote ? '≈ ' : ''}${formatWon(projectedVal)}` : '—'}
                                      </span>
                                      {item.marketQuote ? (
                                        <span className="text-[10px] font-normal text-muted-foreground">
                                          {item.marketQuote.ratePerUnit !== null ? `1 ${item.marketQuote.unitLabel} = ${formatWon(item.marketQuote.ratePerUnit)}` : '참고 시세 미등록'}
                                        </span>
                                      ) : null}
                                      {assetReturn ? (
                                        <span className="text-[10px] font-normal text-muted-foreground">
                                          손익{' '}
                                          <span className={cn('font-semibold', assetReturn.profit > 0 ? 'text-income' : assetReturn.profit < 0 ? 'text-expense' : 'text-muted-foreground')}>
                                            {formatSignedWon(assetReturn.profit)}
                                            {assetReturn.ratePct !== null ? ` (${formatAssetReturnRate(assetReturn.ratePct)})` : ''}
                                          </span>
                                        </span>
                                      ) : null}
                                    </span>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      ) : isInvestmentGroup || (meta.key === 'other_asset' && items.some((item) => Boolean(item.marketQuote))) ? (
                        <table className="w-full table-fixed border-collapse text-sm">
                          <thead>
                            <tr className="border-b border-border/80 bg-muted/30 text-[11px] font-medium text-muted-foreground">
                              <th className="py-2 pl-4 pr-2 text-left font-medium">자산 항목</th>
                              {showInstitutionColumn ? <th className="w-32 px-2 py-2 text-left font-medium whitespace-nowrap lg:w-36">금융기관</th> : null}
                              <th className="w-28 px-2 py-2 text-left font-medium whitespace-nowrap lg:w-32">유형</th>
                              <th className="w-28 px-2 py-2 text-right font-medium whitespace-nowrap lg:w-36">원금 / 보유량</th>
                              <th className="w-44 py-2 pl-2 pr-4 text-right font-medium whitespace-nowrap lg:w-52">평가액</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border/80">
                            {items.map((item) => {
                              const currentVal = getAssetCurrentValuation(item);
                              const assetReturn = computeAssetReturn(currentVal, item.principal);
                              const typeLabel = getAssetSubtypeLabel(item.kind, item.subtype);
                              const isFxAsset = item.marketQuote?.assetKind === 'fx';
                              return (
                                <tr
                                  key={item.id}
                                  tabIndex={0}
                                  onClick={() => handleOpenAssetDetail(item)}
                                  onKeyDown={(event) => handleRowKeyDown(event, item)}
                                  className={cn('cursor-pointer transition-colors duration-500 hover:bg-muted/25', item.id === highlightedAssetId && SAVED_ROW_HIGHLIGHT_CLASS)}
                                >
                                  <td className="min-w-0 py-3 pl-4 pr-2">
                                    <div className="flex min-w-0 flex-col gap-0.5">
                                      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                                        <span className="truncate text-left font-bold text-foreground">{item.name}</span>
                                      </div>
                                      <AssetOwnerDescription
                                        ledgerId={activeLedgerId}
                                        assetName={item.name}
                                        member={ownerOptions.length > 1 ? memberById.get(item.ownerMemberId) : undefined}
                                        typeLabel={typeLabel}
                                        memo={item.memo}
                                        className="text-xs"
                                      />
                                    </div>
                                  </td>
                                  {showInstitutionColumn ? (
                                    <td className="min-w-0 px-2 py-3 text-xs text-muted-foreground">
                                      {item.institution ? (
                                        <span className="inline-flex min-w-0 items-center gap-1.5 font-medium text-foreground">
                                          <AssetInstitutionCellIcon institution={item.institution} kind={item.kind} subtype={item.subtype} />
                                          <span className="truncate">{item.institution}</span>
                                        </span>
                                      ) : (
                                        <span>—</span>
                                      )}
                                    </td>
                                  ) : null}
                                  <td className="px-2 py-3 text-xs text-muted-foreground break-keep">
                                    <AssetSubtypeBadge kind={item.kind} subtype={item.subtype} label={typeLabel} />
                                  </td>
                                  <td className="px-2 py-3 text-right text-xs tabular-nums whitespace-nowrap">
                                    {item.marketQuote ? (
                                      <span className="flex flex-col items-end gap-0.5">
                                        <span className="font-semibold text-foreground">{formatQuantityWithUnit(item.marketQuote)}</span>
                                        <span className="text-[10px] text-muted-foreground">
                                          {item.marketQuote.ratePerUnit !== null
                                            ? isFxAsset
                                              ? `1 ${item.marketQuote.unitLabel} = ${formatWon(item.marketQuote.ratePerUnit)}`
                                              : `1${item.marketQuote.unitLabel} = ${formatWon(item.marketQuote.ratePerUnit)}`
                                            : '참고 시세 미등록'}
                                        </span>
                                      </span>
                                    ) : item.principal !== null ? (
                                      <span className="font-medium text-muted-foreground">{formatWon(item.principal)}</span>
                                    ) : (
                                      <span className="text-muted-foreground">—</span>
                                    )}
                                  </td>
                                  <td className="py-3 pl-2 pr-4 text-right tabular-nums whitespace-nowrap">
                                    <span className="flex flex-col items-end gap-0.5">
                                      <span className={cn('text-sm font-bold', item.marketQuote ? 'text-primary' : 'text-foreground')}>
                                        {currentVal !== null ? `${item.marketQuote ? '≈ ' : ''}${formatWon(currentVal)}` : '—'}
                                      </span>
                                      {assetReturn ? (
                                        <span className="text-[10px] font-normal text-muted-foreground">
                                          손익{' '}
                                          <span className={cn('font-semibold', assetReturn.profit > 0 ? 'text-income' : assetReturn.profit < 0 ? 'text-expense' : 'text-muted-foreground')}>
                                            {formatSignedWon(assetReturn.profit)}
                                            {assetReturn.ratePct !== null ? ` (${formatAssetReturnRate(assetReturn.ratePct)})` : ''}
                                          </span>
                                        </span>
                                      ) : null}
                                    </span>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      ) : (
                        <table className="w-full table-fixed border-collapse text-sm">
                          <thead>
                            <tr className="border-b border-border/80 bg-muted/30 text-[11px] font-medium text-muted-foreground">
                              <th className="py-2 pl-4 pr-2 text-left font-medium">{isDebtGroup ? '부채 항목' : '자산 항목'}</th>
                              {showInstitutionColumn ? <th className="w-32 px-2 py-2 text-left font-medium whitespace-nowrap lg:w-36">금융기관</th> : null}
                              <th className="w-28 px-2 py-2 text-left font-medium whitespace-nowrap lg:w-32">유형</th>
                              {showCounterpartyColumn ? <th className="w-28 px-2 py-2 text-right font-medium whitespace-nowrap lg:w-32">{getCounterpartyRoleLabel(meta.key)}</th> : null}
                              <th className="w-60 py-2 pl-2 pr-4 text-right font-medium whitespace-nowrap lg:w-[272px]">{isDebtGroup ? '남은 원금' : '평가액'}</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border/80">
                            {items.map((item) => {
                              const currentVal = getAssetCurrentValuation(item);
                              const assetReturn = !showCounterpartyColumn ? computeAssetReturn(currentVal, item.principal) : null;
                              const typeLabel = getAssetSubtypeLabel(item.kind, item.subtype);
                              return (
                                <tr
                                  key={item.id}
                                  tabIndex={0}
                                  onClick={() => handleOpenAssetDetail(item)}
                                  onKeyDown={(event) => handleRowKeyDown(event, item)}
                                  className={cn('cursor-pointer transition-colors duration-500 hover:bg-muted/25', item.id === highlightedAssetId && SAVED_ROW_HIGHLIGHT_CLASS)}
                                >
                                  <td className="min-w-0 py-3 pl-4 pr-2">
                                    <div className="flex min-w-0 flex-col gap-0.5">
                                      <div className="flex min-w-0 items-center gap-1.5">
                                        <span className="truncate text-left font-bold text-foreground">{item.name}</span>
                                      </div>
                                      <AssetOwnerDescription
                                        ledgerId={activeLedgerId}
                                        assetName={item.name}
                                        member={ownerOptions.length > 1 ? memberById.get(item.ownerMemberId) : undefined}
                                        typeLabel={typeLabel}
                                        memo={item.memo}
                                        className="text-xs"
                                      />
                                    </div>
                                  </td>
                                  {showInstitutionColumn ? (
                                    <td className="min-w-0 px-2 py-3 text-xs text-muted-foreground">
                                      {item.institution ? (
                                        <span className="inline-flex min-w-0 items-center gap-1.5 font-medium text-foreground">
                                          <AssetInstitutionCellIcon institution={item.institution} kind={item.kind} subtype={item.subtype} />
                                          <span className="truncate">{item.institution}</span>
                                        </span>
                                      ) : (
                                        <span>—</span>
                                      )}
                                    </td>
                                  ) : null}
                                  <td className="px-2 py-3 text-xs text-muted-foreground break-keep">
                                    <AssetSubtypeBadge kind={item.kind} subtype={item.subtype} label={typeLabel} />
                                  </td>
                                  {showCounterpartyColumn ? (
                                    <td className="min-w-0 px-2 py-3 text-right text-xs text-muted-foreground">
                                      {getCounterpartyName(item) ? <span className="font-medium text-foreground break-keep">{getCounterpartyName(item)}</span> : null}
                                    </td>
                                  ) : null}
                                  <td className={cn('py-3 pl-2 pr-4 text-right text-sm font-bold tabular-nums whitespace-nowrap', isDebtGroup ? 'text-destructive' : 'text-foreground')}>
                                    <span className="flex flex-col items-end gap-0.5">
                                      <span>{currentVal !== null ? formatWon(currentVal) : '—'}</span>
                                      {assetReturn ? (
                                        <span className="text-[10px] font-normal text-muted-foreground">
                                          손익{' '}
                                          <span className={cn('font-semibold', assetReturn.profit > 0 ? 'text-income' : assetReturn.profit < 0 ? 'text-expense' : 'text-muted-foreground')}>
                                            {formatSignedWon(assetReturn.profit)}
                                            {assetReturn.ratePct !== null ? ` (${formatAssetReturnRate(assetReturn.ratePct)})` : ''}
                                          </span>
                                        </span>
                                      ) : null}
                                    </span>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      )}
                    </div>
                  </div>
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* Private Assets Section (Owner Only, Excluded from Default Totals) */}
      {privateAssets.length > 0 ? (
        <section aria-label="비공개 자산" className="overflow-hidden rounded-xl border border-border bg-card">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/40 px-list-x py-list-y md:px-4">
            <div className="flex min-w-0 items-center gap-2">
              <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                <Lock aria-hidden="true" className="size-3.5" />
              </span>
              <h2 className="text-sm font-bold text-foreground">비공개 자산</h2>
              <Badge size="sm" variant="count" className="shrink-0">
                {privateAssets.length}건
              </Badge>
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs tabular-nums">
              <span className="text-muted-foreground">
                자산 <strong className="font-bold text-foreground">{formatWon(privateSummary.totalAssets)}</strong>
              </span>
              {privateSummary.totalDebt > 0 ? (
                <span className="text-muted-foreground">
                  부채 <strong className="font-bold text-destructive">{formatWon(privateSummary.totalDebt)}</strong>
                </span>
              ) : null}
              <span className="text-muted-foreground">
                순자산 <strong className={cn('font-extrabold', privateSummary.netWorth < 0 ? 'text-destructive' : 'text-primary')}>{formatWon(privateSummary.netWorth)}</strong>
              </span>
            </div>
          </div>
          <div className="divide-y divide-border">
            {privateAssets.map((item) => {
              const currentVal = getAssetCurrentValuation(item);
              const isDebt = item.kind === 'liability';
              const typeLabel = getAssetSubtypeLabel(item.kind, item.subtype);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleOpenAssetDetail(item)}
                  className={cn(
                    'flex w-full cursor-pointer items-center justify-between gap-3 px-list-x py-3 text-left transition-colors duration-500 hover:bg-muted/25 md:px-4',
                    item.id === highlightedAssetId && SAVED_ROW_HIGHLIGHT_CLASS
                  )}
                >
                  <div className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold text-foreground">{item.name}</span>
                    <span className="mt-0.5 block truncate text-[11px] font-medium text-muted-foreground">
                      <AssetSubtypeBadge kind={item.kind} subtype={item.subtype} label={typeLabel} />
                      {item.institution ? ` · ${item.institution}` : ''}
                    </span>
                  </div>
                  <span className={cn('shrink-0 text-sm font-bold tabular-nums', isDebt || (currentVal !== null && currentVal < 0) ? 'text-destructive' : 'text-foreground')}>
                    {currentVal !== null ? formatWon(currentVal) : '—'}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      ) : null}

      {/* Inactive Assets Section (for reactivation or deletion) */}
      {inactiveAssets.length > 0 && onEditInactiveAsset ? (
        <section aria-label="사용 중지 자산" className="overflow-hidden rounded-xl border border-border bg-card">
          <button
            type="button"
            aria-expanded={inactiveExpanded}
            onClick={() => setInactiveExpanded((prev) => !prev)}
            className="flex w-full cursor-pointer items-center justify-between gap-2 bg-muted/35 px-list-x py-list-y text-left transition-colors hover:bg-muted/55 md:px-4"
          >
            <div className="flex min-w-0 items-center gap-2">
              <h2 className="text-sm font-bold text-muted-foreground">사용 중지 자산</h2>
              <Badge size="sm" variant="neutral" className="shrink-0">
                {inactiveAssets.length}건
              </Badge>
            </div>
            <ChevronDown aria-hidden="true" className={cn('size-4 shrink-0 text-muted-foreground transition-transform duration-200', inactiveExpanded && 'rotate-180')} />
          </button>
          {inactiveExpanded ? (
            <div className="divide-y divide-border/80 border-t border-border">
              {inactiveAssets.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onEditInactiveAsset(item)}
                  className={cn(
                    'flex w-full cursor-pointer items-center justify-between gap-3 px-list-x py-3 text-left transition-colors duration-500 hover:bg-muted/25 md:px-4',
                    item.id === highlightedAssetId && SAVED_ROW_HIGHLIGHT_CLASS
                  )}
                >
                  <div className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-muted-foreground line-through">{item.name}</span>
                    <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">
                      {ASSET_SUBTYPES[item.kind]?.find(({ value }) => value === item.subtype)?.label ?? '유형 확인 필요'}
                      {item.institution ? ` · ${item.institution}` : ''}
                    </span>
                  </div>
                  <span className="shrink-0 text-xs font-semibold text-primary">관리</span>
                </button>
              ))}
            </div>
          ) : null}
        </section>
      ) : null}
      </>
      )}

      {/* Dialogs */}
      {detailAsset ? (
        <AssetDetailDialog
          key={`${detailAsset.id}-${detailAssetState.nonce}`}
          ledgerId={activeLedgerId}
          open={detailAssetState.open}
          onOpenChange={(open) => setDetailAssetState((prev) => ({ ...prev, open }))}
          asset={{
            ...detailAsset,
            expectedFlows: detailAsset.expectedFlows.map((flow) => {
              if (!flow.counterpartyMemberId) return flow;
              const memberName = memberById.get(flow.counterpartyMemberId)?.name;
              if (!memberName) return flow;
              return { ...flow, subLabel: `${memberName} · ${flow.subLabel}` };
            })
          }}
          ownerMember={memberById.get(detailAsset.ownerMemberId)}
          showOwner={ownerOptions.length > 1}
          metalReferenceRate={detailAsset.marketQuote?.assetKind === 'silver' ? data.silverReferenceRate : detailAsset.marketQuote?.assetKind === 'gold' ? data.goldReferenceRate : null}
          isSaving={isSavingBalance}
          onSave={(payload) => onSaveBalance(payload, () => setDetailAssetState((prev) => ({ ...prev, open: false })))}
          onEditInfo={
            detailAsset.canEdit
              ? () => {
                  setDetailAssetState((prev) => ({ ...prev, open: false }));
                  onEditAssetInfo(detailAsset.id);
                }
              : undefined
          }
        />
      ) : null}

      <LivingBudgetDiffDialog
        open={diffDialogOpen}
        onOpenChange={setDiffDialogOpen}
        livingAssets={livingAssets}
        livingBudgetBaseline={data.livingBudgetBaseline}
        currentMonthLabel={currentMonthLabel}
      />

      <Sheet open={filterOpen} onOpenChange={setFilterOpen}>
        <SheetContent side="bottom" aria-describedby={undefined}>
          <SheetHeader>
            <SheetTitle>상세 검색</SheetTitle>
          </SheetHeader>
          <SheetBody className="gap-4">
            <FilterChipGroup {...typeFilter} />
            {institutionOptions.length > 0 ? <FilterChipGroup {...institutionFilter} /> : null}
            {ownerOptions.length > 1 ? <FilterChipGroup {...memberFilter} /> : null}
          </SheetBody>
          <SheetFooter className="grid grid-cols-3 gap-2">
            <Button variant="outline" disabled={!hasActiveFilters} onClick={handleResetFilters}>
              초기화
            </Button>
            <Button className="col-span-2 tabular-nums" onClick={() => setFilterOpen(false)}>
              {filteredAssets.length}건 보기
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </AppShell>
  );
};
