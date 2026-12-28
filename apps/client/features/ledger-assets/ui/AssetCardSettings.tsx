'use client';

import {
  ASSET_KIND_OPTIONS,
  ASSET_SUBTYPES_BY_KIND,
  CARD_INSTALLMENT_RULE_OPTIONS,
  CARD_NO_PERFORMANCE_PERIOD,
  CARD_RULE_PERIODS,
  CARD_TYPE_OPTIONS,
  getCardTypeLabel,
  type AssetKind,
  type CardType
} from '@repo/domain';
import {
  ResponsiveOverlay,
  ResponsiveOverlayBody,
  ResponsiveOverlayContent,
  ResponsiveOverlayDescription,
  ResponsiveOverlayFooter,
  ResponsiveOverlayHeader,
  ResponsiveOverlayTitle,
  dialog
} from '@repo/ui-composition';
import { Badge, Button, cn } from '@repo/ui-core';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { ArrowUpDown, ChevronRight, CreditCard, Plus, Wallet, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';

import { ASSET_KIND_ICON_META, type AssetIconComponent } from '../model/asset-icons';

import { CardPlate, OwnerName } from './AssetCardListParts';
import { CardRegistrationDialog } from './CardRegistrationDialog';
import { SameGroupReorderList, resolveGroupedOrderDraft, type ReorderGroup } from './SameGroupReorderList';
import { getCardBillingPeriod } from './cardPaymentDayOptions';

import { CardConditionText } from '@/entities/card';
import { InstitutionLogo, hasLedgerSettingsMultiplePeople, useLedgerMemberProfiles } from '@/entities/ledger';
import { apiClient } from '@/shared/api';
import { SAVED_ROW_HIGHLIGHT_CLASS, useAssistantReview } from '@/shared/lib';
import type { LedgerSettingsResponseDto } from '@/shared/types';

type LedgerCard = LedgerSettingsResponseDto['cards'][number];
type Owner = { id: string; name: string; pending: boolean };

const ASSET_GROUP_STYLES: Record<AssetKind, { icon: AssetIconComponent; tint: string; iconColor: string }> = {
  cash_account: { icon: ASSET_KIND_ICON_META.cash_account.icon, tint: 'bg-primary-tint/35', iconColor: 'bg-primary-tint text-primary' },
  savings_deposit: { icon: ASSET_KIND_ICON_META.savings_deposit.icon, tint: 'bg-positive-tint/35', iconColor: 'bg-positive-tint text-positive' },
  investment: { icon: ASSET_KIND_ICON_META.investment.icon, tint: 'bg-income-tint/35', iconColor: 'bg-income-tint text-income' },
  real_estate: { icon: ASSET_KIND_ICON_META.real_estate.icon, tint: 'bg-muted/60', iconColor: 'bg-accent text-foreground' },
  other_asset: { icon: ASSET_KIND_ICON_META.other_asset.icon, tint: 'bg-brand-secondary/8', iconColor: 'bg-brand-secondary/15 text-brand-secondary' },
  receivable_deposit: { icon: ASSET_KIND_ICON_META.receivable_deposit.icon, tint: 'bg-warning-tint/35', iconColor: 'bg-warning-tint text-warning' },
  liability: { icon: ASSET_KIND_ICON_META.liability.icon, tint: 'bg-destructive-tint/40', iconColor: 'bg-destructive-tint text-destructive' }
};

const CARD_GROUP_STYLES: Record<CardType, { icon: LucideIcon; tint: string; iconColor: string }> = {
  credit: { icon: CreditCard, tint: 'bg-primary-tint/35', iconColor: 'bg-primary-tint text-primary' },
  debit: { icon: Wallet, tint: 'bg-positive-tint/35', iconColor: 'bg-positive-tint text-positive' }
};

export const ASSET_GROUPS = ASSET_KIND_OPTIONS.map((option) => ({
  ...option,
  column: option.counterpartyColumn,
  ...ASSET_GROUP_STYLES[option.value]
}));

const CARD_GROUPS = CARD_TYPE_OPTIONS.map((option) => ({
  ...option,
  ...CARD_GROUP_STYLES[option.value]
}));

export const ASSET_SUBTYPES: Record<string, readonly { value: string; label: string }[]> = ASSET_SUBTYPES_BY_KIND;

const formatRulePeriod = (rule: LedgerCard['performanceRules'][number]) =>
  rule.periodType === 'none'
    ? CARD_NO_PERFORMANCE_PERIOD
    : rule.periodType === 'fixed' && rule.periodLength === 1 && rule.aggregationType === 'sum'
      ? rule.anchorType === 'annual_fee_month'
        ? '연회비 결제월 전전월부터 12개월 · 같은 소유자의 동일 카드사 합산'
        : rule.anchorType === 'calendar_month' && rule.periodOffset === -1
          ? CARD_RULE_PERIODS.PREV_MONTH
          : rule.anchorType === 'calendar_month' && rule.periodOffset === 0
            ? CARD_RULE_PERIODS.CURRENT_MONTH
            : rule.anchorType === 'calendar_quarter' && rule.periodOffset === -1
              ? '직전 분기'
              : rule.anchorType === 'calendar_quarter' && rule.periodOffset === 0
                ? '이번 분기'
                : '산정 기간 확인 필요'
      : '산정 기간 확인 필요';

const groupRulesByThreshold = (rules: LedgerCard['performanceRules']) => {
  type TierBucket = { threshold: string | null; items: Array<{ label: string; detail: string | null }> };
  type PeriodGroup = { isNoCondition: boolean; noConditionLabels: string[]; tiers: Map<string, TierBucket> };
  const byPeriod = new Map<string, PeriodGroup>();

  for (const rule of rules) {
    const period = formatRulePeriod(rule);
    const group: PeriodGroup = byPeriod.get(period) ?? { isNoCondition: rule.periodType === 'none', noConditionLabels: [], tiers: new Map() };
    if (rule.periodType === 'none') {
      if (rule.name && !group.noConditionLabels.includes(rule.name)) group.noConditionLabels.push(rule.name);
      byPeriod.set(period, group);
      continue;
    }
    for (const tier of rule.tiers) {
      const key = tier.threshold ?? 'unknown';
      const bucket: TierBucket = group.tiers.get(key) ?? { threshold: tier.threshold, items: [] };
      const label = rule.name || '실적 기준';
      const detail = tier.benefitText ?? null;
      if (!bucket.items.some((item) => item.label === label && item.detail === detail)) {
        bucket.items.push({ label, detail });
      }
      group.tiers.set(key, bucket);
    }
    byPeriod.set(period, group);
  }

  return Array.from(byPeriod.entries()).map(([period, group]) => ({
    period,
    isNoCondition: group.isNoCondition,
    noConditionLabels: group.noConditionLabels,
    buckets: Array.from(group.tiers.values()).sort((a, b) => {
      if (a.threshold === null) return 1;
      if (b.threshold === null) return -1;
      return Number(BigInt(a.threshold) - BigInt(b.threshold));
    })
  }));
};

const cardKind = (card: LedgerCard) => getCardTypeLabel(card.cardType);

const isNoPerformanceCard = (card: LedgerCard) =>
  (card.performanceRules.length > 0 && card.performanceRules.every((rule) => rule.periodType === 'none')) ||
  (!card.performanceRules.length && Boolean(card.performanceDescription && /(?:실적|이용\s*금액)\s*조건\s*없음/.test(card.performanceDescription)));

const extractPerformanceBasis = (text: string | null | undefined): string | null => {
  const lines = (text ?? '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .filter((line) => !/^(?:[-•▪◦*]\s*)?산정\s*기간\s*:/.test(line))
    .map((line) => line.replace(/^(?:[-•▪◦*]\s*)?기준\s*금액\s*:\s*/, '').trim())
    .filter(Boolean);
  return lines.length ? lines.join('\n') : null;
};

/**
 * 가계부의 카드 목록을 소유자 필터에 따라 표시하고 등록·수정·상세 모달을 연결하는 설정 컴포넌트.
 */
export const AssetCardSettings = ({
  settings,
  selectedOwners,
  onEditCard,
  highlightedCardId
}: {
  settings: LedgerSettingsResponseDto;
  selectedOwners: Set<string>;
  onEditCard: (card: LedgerCard) => void;
  highlightedCardId?: string | null;
}) => {
  const queryClient = useQueryClient();
  const memberProfiles = useLedgerMemberProfiles(settings.ledger.id);
  const profileById = new Map(memberProfiles.data?.profiles.map((profile) => [profile.id, profile]) ?? []);
  const [cardId, setCardId] = useState<string | null>(null);
  const [proposedQuery, setProposedQuery] = useState<string>();
  const [registering, setRegistering] = useState(false);
  const [isReorderingCards, setIsReorderingCards] = useState(false);
  const [cardOrderDraftByGroup, setCardOrderDraftByGroup] = useState<Record<string, string[]>>({});
  const owners = new Map<string, Owner>([
    ...settings.members.map((member) => [member.id, { id: member.id, name: profileById.get(member.id)?.name ?? '구성원', pending: member.pending }] as const),
    ...settings.outsiders.map((person) => [person.id, { id: person.id, name: profileById.get(person.id)?.name ?? '구성원', pending: false }] as const)
  ]);
  const showOwner = hasLedgerSettingsMultiplePeople(settings);
  const ownerIds = Array.from(owners.keys());
  const selected = new Set(ownerIds.filter((id) => selectedOwners.has(id)));
  const hasLivingAccount = settings.assets.some((asset) => asset.kind === 'cash_account' && asset.subtype === 'bank_account' && !asset.inactive);
  const canEdit = (ownerId: string) => settings.ledger.role !== 'member' || ownerId === settings.ledger.memberId;
  const card = settings.cards.find((item) => item.id === cardId);
  const filteredCards = settings.cards
    .filter((item) => !selected.size || selected.has(item.ownerMemberId))
    .sort((left, right) => Number(left.status === 'inactive') - Number(right.status === 'inactive'));

  const reorderCardsMutation = useMutation({
    mutationFn: async (cardIds: string[]) => (await apiClient.patch(`/ledgers/${settings.ledger.id}/cards/reorder`, { cardIds })).data,
    onSuccess: async () => {
      await Promise.all([queryClient.invalidateQueries({ queryKey: ['ledger-settings', settings.ledger.id] }), queryClient.invalidateQueries({ queryKey: ['ledgers', settings.ledger.id] })]);
      setIsReorderingCards(false);
      setCardOrderDraftByGroup({});
    },
    onError: (error) => {
      if (axios.isAxiosError(error) && error.response?.status === 401) return;
      void dialog.alert({ title: '카드 순서를 저장하지 못했어요', description: '잠시 후 다시 시도해 주세요.' });
    }
  });

  const canReorderCards = settings.ledger.role !== 'member' && selected.size === 0 && CARD_GROUPS.some((group) => filteredCards.filter((item) => (item.cardType === 'debit' ? 'debit' : 'credit') === group.value).length > 1);

  const cardReorderGroups: ReorderGroup[] = CARD_GROUPS.map((group) => {
    const groupCards = filteredCards.filter((item) => (item.cardType === 'debit' ? 'debit' : 'credit') === group.value);
    return {
      key: group.value,
      label: group.label,
      icon: group.icon,
      tint: group.tint,
      iconColor: group.iconColor,
      unitLabel: '장',
      items: groupCards.map((item) => ({
        id: item.id,
        name: item.name,
        subLabel: item.lastFour ? `${item.issuer} · ${item.lastFour}` : item.issuer,
        inactive: item.status === 'inactive'
      }))
    };
  }).filter((group) => group.items.length > 0);

  const startCardReorder = (proposedDraft?: Record<string, string[]>) => {
    if (proposedDraft) {
      setCardOrderDraftByGroup(proposedDraft);
      setIsReorderingCards(true);
      return;
    }
    const initialDrafts: Record<string, string[]> = {};
    for (const group of cardReorderGroups) {
      initialDrafts[group.key] = group.items.map((item) => item.id);
    }
    setCardOrderDraftByGroup(initialDrafts);
    setIsReorderingCards(true);
  };

  const moveCardItem = (groupKey: string, fromIndex: number, toIndex: number) => {
    setCardOrderDraftByGroup((prev) => {
      const current = prev[groupKey];
      if (!current || toIndex < 0 || toIndex >= current.length || fromIndex === toIndex) return prev;
      const next = [...current];
      const [moved] = next.splice(fromIndex, 1);
      if (!moved) return prev;
      next.splice(toIndex, 0, moved);
      return { ...prev, [groupKey]: next };
    });
  };

  useAssistantReview(settings.ledger.id, ['cardCreate', 'cardOrder'], ({ kind, targetId, value }) => {
    if (kind === 'cardOrder') {
      if (canReorderCards) startCardReorder(resolveGroupedOrderDraft(cardReorderGroups, value, targetId));
      else void dialog.alert({ title: '순서를 변경할 항목이 부족해요', description: '소유자 필터를 해제하고 같은 구분에 두 개 이상의 항목이 있는지 확인해 주세요.' });
    } else if (hasLivingAccount) {
      setProposedQuery(value ?? undefined);
      setRegistering(true);
    }
  });

  const saveCardReorder = () => {
    const flattened = cardReorderGroups.flatMap((group) => cardOrderDraftByGroup[group.key] ?? group.items.map((item) => item.id));
    if (flattened.length > 0) reorderCardsMutation.mutate(flattened);
  };

  const visibleCardGroups = CARD_GROUPS.map((group) => ({
    ...group,
    groupCards: filteredCards.filter((item) => (item.cardType === 'debit' ? 'debit' : 'credit') === group.value)
  })).filter((group) => group.groupCards.length > 0);

  const headerActions = isReorderingCards ? (
    <div className="flex items-center gap-1.5">
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={reorderCardsMutation.isPending}
        onClick={() => {
          setIsReorderingCards(false);
          setCardOrderDraftByGroup({});
        }}
      >
        취소
      </Button>
      <Button type="button" variant="primary" size="sm" disabled={reorderCardsMutation.isPending} onClick={saveCardReorder}>
        {reorderCardsMutation.isPending ? '저장 중…' : '완료'}
      </Button>
    </div>
  ) : (
    <div className="flex items-center gap-1.5">
      {canReorderCards ? (
        <Button type="button" variant="outline" size="sm" aria-label="카드 순서 변경" onClick={() => startCardReorder()}>
          <ArrowUpDown className="size-3.5" />
          <span>순서 변경</span>
        </Button>
      ) : null}
      <Button type="button" variant="primary" size="sm" disabled={!hasLivingAccount} onClick={() => setRegistering(true)}>
        <Plus /> 카드 등록
      </Button>
    </div>
  );

  return (
    <div className="flex flex-col gap-4">
      <section aria-label="카드 목록 관리">
        {isReorderingCards || visibleCardGroups.length === 0 ? (
          <header className="mb-3 flex flex-wrap items-center justify-end gap-2 md:mb-4">{headerActions}</header>
        ) : null}
        {!hasLivingAccount ? (
          <p className="mb-4 rounded-lg border border-border bg-muted/35 px-3 py-2 text-xs text-muted-foreground break-keep">
            <Link href="/assets" className="font-semibold text-primary underline underline-offset-2">
              자산 현황
            </Link>
            에서 생활비로 사용하는 계좌를 1개 이상 등록하면 카드를 등록할 수 있어요.
          </p>
        ) : null}
        {isReorderingCards ? (
          <SameGroupReorderList groups={cardReorderGroups} orderDraftByGroup={cardOrderDraftByGroup} onMove={moveCardItem} />
        ) : (
          <div className="flex flex-col gap-4 md:gap-5">
            {!visibleCardGroups.length ? (
              <p className="rounded-xl border border-border bg-card px-4 py-6 text-center text-xs text-muted-foreground md:bg-muted/20 md:py-8">
                {selected.size ? '선택한 구성원의 카드가 없어요.' : '등록된 카드가 없어요.'}
              </p>
            ) : null}
            {visibleCardGroups.map(({ value, label, icon: Icon, iconColor, groupCards }, groupIndex) => (
              <div key={value} className="flex flex-col gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className={cn('inline-flex size-7 items-center justify-center rounded-lg', iconColor)}>
                      <Icon aria-hidden="true" className="size-4" />
                    </span>
                    <h3 className="text-sm font-bold">{label}</h3>
                    <span className="text-xs text-muted-foreground tabular-nums">{groupCards.length}장</span>
                  </div>
                  {groupIndex === 0 ? headerActions : null}
                </div>
                <div className="overflow-hidden rounded-xl border border-border-strong/75 bg-card">
                  <ul className="divide-y divide-border/80 md:hidden">
                    {groupCards.map((item) => {
                      const owner = owners.get(item.ownerMemberId);
                      const paymentAssetName = settings.assets.find((asset) => asset.id === item.paymentAssetId)?.name ?? '출금 계좌 확인 필요';
                      const detailLabel =
                        item.cardType === 'debit'
                          ? `${item.issuer} · ${paymentAssetName}`
                          : `${item.issuer} · ${item.paymentDay ? (item.paymentDay === 31 ? '매월 말일 결제' : `매월 ${item.paymentDay}일 결제`) : '결제일 미설정'}`;
                      return (
                        <li
                          key={item.id}
                          className={cn(
                            'relative flex min-w-0 items-center justify-between gap-3 px-3.5 py-3 transition-colors duration-500 hover:bg-muted/25',
                            item.status === 'inactive' && 'bg-muted/25 opacity-75',
                            item.id === highlightedCardId && SAVED_ROW_HIGHLIGHT_CLASS
                          )}
                        >
                          <button
                            type="button"
                            aria-label={`${item.name} 카드 정보`}
                            onClick={() => setCardId(item.id)}
                            className="absolute inset-0 z-10 cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
                          />
                          <div className="flex min-w-0 flex-1 items-center gap-3">
                            <CardPlate card={item} />
                            <div className="flex min-w-0 flex-col gap-0.5">
                              {item.status === 'inactive' ? (
                                <Badge variant="neutral" className="self-start">
                                  사용 중지
                                </Badge>
                              ) : !item.conditionId ? (
                                <Badge variant="warning" className="self-start">
                                  조건 확인 필요
                                </Badge>
                              ) : null}
                              <div className="flex min-w-0 items-baseline gap-1">
                                <strong className={cn('truncate text-sm font-bold', item.status === 'inactive' && 'text-muted-foreground line-through')}>{item.name}</strong>
                                {item.lastFour ? <span className="shrink-0 text-xs font-normal text-muted-foreground tabular-nums">({item.lastFour})</span> : null}
                              </div>
                              <div className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground tabular-nums">
                                {showOwner ? <OwnerName ledgerId={settings.ledger.id} owner={owner} /> : null}
                                <span className="truncate">{detailLabel}</span>
                              </div>
                            </div>
                          </div>
                          <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                        </li>
                      );
                    })}
                  </ul>
                  <table className="hidden w-full table-fixed border-collapse text-sm md:table">
                    <thead className="border-b border-border bg-background text-xs text-muted-foreground">
                      <tr>
                        <th scope="col" className="py-2 pl-4 pr-2 text-left font-medium">
                          카드
                        </th>
                        <th scope="col" className="w-24 px-2 py-2 text-left font-medium lg:w-28">
                          카드사
                        </th>
                        {showOwner ? (
                          <th scope="col" className="w-[88px] px-2 py-2 text-left font-medium lg:w-28">
                            소유자
                          </th>
                        ) : null}
                        <th scope="col" className="w-32 px-2 py-2 text-left font-medium lg:w-40">
                          {value === 'credit' ? '결제일 · 이용기간' : '유형'}
                        </th>
                        <th scope="col" className="w-[150px] py-2 pl-2 pr-4 text-left font-medium lg:w-48">
                          {value === 'credit' ? '결제 계좌' : '출금 계좌'}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/80">
                      {groupCards.map((item) => {
                        const owner = owners.get(item.ownerMemberId);
                        const paymentAssetName = settings.assets.find((asset) => asset.id === item.paymentAssetId)?.name ?? '계좌 확인 필요';
                        const paymentDayText = item.paymentDay ? (item.paymentDay === 31 ? '매월 말일' : `매월 ${item.paymentDay}일`) : '미설정';
                        const billingPeriod = value === 'credit' ? getCardBillingPeriod(item.issuer, item.paymentDay, settings.cardBillingPeriodsByIssuer) : undefined;
                        return (
                          <tr
                            key={item.id}
                            role="button"
                            tabIndex={0}
                            aria-label={`${item.name} 카드 정보`}
                            onClick={() => setCardId(item.id)}
                            onKeyDown={(event) => {
                              if (event.key !== 'Enter' && event.key !== ' ') return;
                              event.preventDefault();
                              setCardId(item.id);
                            }}
                            className={cn(
                              'cursor-pointer transition-colors duration-500 hover:bg-muted/35 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary',
                              item.status === 'inactive' && 'bg-muted/25 opacity-75',
                              item.id === highlightedCardId && SAVED_ROW_HIGHLIGHT_CLASS
                            )}
                          >
                            <td className="py-2.5 pl-4 pr-2">
                              <div className="flex min-w-0 items-center gap-3">
                                <CardPlate card={item} />
                                <div className="min-w-0 flex-1">
                                  <div className="flex min-w-0 items-center gap-1.5">
                                    <span className={cn('truncate font-semibold', item.status === 'inactive' && 'text-muted-foreground line-through')} title={item.name}>
                                      {item.name}
                                    </span>
                                    {item.lastFour ? <span className="shrink-0 text-xs font-normal text-muted-foreground tabular-nums">({item.lastFour})</span> : null}
                                    {item.status === 'inactive' ? (
                                      <Badge variant="neutral" className="shrink-0">
                                        사용 중지
                                      </Badge>
                                    ) : !item.conditionId ? (
                                      <Badge variant="warning" className="shrink-0">
                                        조건 확인 필요
                                      </Badge>
                                    ) : null}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="px-2 py-2.5 text-xs text-muted-foreground">
                              <span className="inline-flex min-w-0 max-w-full items-center gap-1.5">
                                <InstitutionLogo name={item.issuer} size="xs" />
                                <span className="truncate" title={item.issuer}>
                                  {item.issuer}
                                </span>
                              </span>
                            </td>
                            {showOwner ? (
                              <td className="px-2 py-2.5 text-xs font-medium">
                                <OwnerName ledgerId={settings.ledger.id} owner={owner} />
                              </td>
                            ) : null}
                            <td className="px-2 py-2.5">
                              {value === 'credit' ? (
                                <>
                                  <p className="truncate text-xs font-medium tabular-nums">{paymentDayText}</p>
                                  {billingPeriod ? (
                                    <p className="mt-0.5 truncate text-[11px] text-muted-foreground tabular-nums" title={billingPeriod}>
                                      {billingPeriod}
                                    </p>
                                  ) : null}
                                </>
                              ) : (
                                <p className="truncate text-xs font-medium">체크카드</p>
                              )}
                            </td>
                            <td className="py-2.5 pl-2 pr-4 text-xs text-muted-foreground">
                              <span className="block truncate" title={paymentAssetName}>
                                {paymentAssetName}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
      {card ? (
        <ResponsiveOverlay
          open
          onOpenChange={(open) => {
            if (!open) setCardId(null);
          }}
        >
          <ResponsiveOverlayContent size="lg">
            <ResponsiveOverlayHeader>
              <div className="flex items-center gap-3 pr-6">
                <CardPlate card={card} />
                <div className="min-w-0">
                  <ResponsiveOverlayTitle className="truncate">{card.name} 카드 정보</ResponsiveOverlayTitle>
                  <ResponsiveOverlayDescription className="mt-0.5 truncate">
                    <OwnerName ledgerId={settings.ledger.id} owner={owners.get(card.ownerMemberId)} />
                  </ResponsiveOverlayDescription>
                </div>
              </div>
            </ResponsiveOverlayHeader>
            <ResponsiveOverlayBody sheetClassName="gap-4" dialogClassName="gap-4">
              <section className="flex flex-col gap-2">
                <h3 className="text-sm font-bold">카드 정보</h3>
                <div className="rounded-xl border border-border p-3.5 sm:p-4">
                  <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
                    <div className="flex flex-col gap-0.5">
                      <dt className="text-xs text-muted-foreground">카드사</dt>
                      <dd className="inline-flex min-w-0 items-center gap-1.5 font-medium text-foreground">
                        <InstitutionLogo name={card.issuer} size="xs" />
                        <span className="truncate">{card.issuer}</span>
                      </dd>
                    </div>
                    <div className="flex flex-col gap-0.5">
                      <dt className="text-xs text-muted-foreground">카드 상품명</dt>
                      <dd className="font-medium break-words text-foreground">{card.productName ?? card.name}</dd>
                    </div>
                    {[
                      ['카드 종류', cardKind(card)],
                      ['마지막 4자리', card.lastFour || '미입력'],
                      ...(card.performanceRules.some((rule) => rule.anchorType === 'annual_fee_month') ? [['연회비 결제월', card.annualFeeMonth ? `${card.annualFeeMonth}월` : '모름']] : []),
                      ...(card.cardType === 'credit' ? [['할부 이용 실적', CARD_INSTALLMENT_RULE_OPTIONS.find((rule) => rule.value === card.installmentRule)?.label ?? '승인월 전액 반영']] : []),
                      ...(card.cardType !== 'debit'
                        ? [
                            ['결제일', card.paymentDay ? (card.paymentDay === 31 ? '매월 말일 (31일)' : `매월 ${card.paymentDay}일`) : '미설정'],
                            ['송금 계좌', settings.assets.find((asset) => asset.id === card.fundingAssetId)?.name ?? '계좌 확인 필요']
                          ]
                        : []),
                      [card.cardType === 'debit' ? '출금 계좌' : '결제 계좌', settings.assets.find((asset) => asset.id === card.paymentAssetId)?.name ?? '계좌 확인 필요']
                    ].map(([label, value]) => (
                      <div key={label} className="flex flex-col gap-0.5">
                        <dt className="text-xs text-muted-foreground">{label}</dt>
                        <dd className="font-medium break-words tabular-nums text-foreground">{value}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              </section>
              <section className="flex flex-col gap-2">
                <h3 className="text-sm font-bold">실적 조건</h3>
                <div className="rounded-xl border border-border p-3.5 sm:p-4">
                  {card.performanceRules.length ? (
                    <div className="flex flex-col gap-3">
                      {groupRulesByThreshold(card.performanceRules).map((group) => (
                        <div key={group.period}>
                          <h4 className="mb-1.5 text-xs font-bold text-foreground">{group.period}</h4>
                          <div className="rounded-lg border border-border bg-muted/20 p-2.5">
                            {group.isNoCondition ? (
                              <p className="text-sm leading-relaxed text-foreground">
                                {group.noConditionLabels.length ? `${group.noConditionLabels.join(', ')} — 실적 조건 없이 제공` : '전월·연간 실적 조건 없이 혜택을 받는 카드예요.'}
                              </p>
                            ) : group.buckets.length ? (
                              <div className="flex flex-col gap-1.5">
                                {group.buckets.map((bucket) => (
                                  <div key={bucket.threshold ?? 'unknown'} className="flex flex-col gap-1 rounded-md bg-card px-2.5 py-2 text-xs tabular-nums">
                                    <span className="font-bold text-foreground">
                                      {bucket.threshold !== null ? `${BigInt(bucket.threshold).toLocaleString('ko-KR')}원 이상` : '기준 금액 확인 필요'}
                                    </span>
                                    <ul className="flex flex-col gap-0.5 text-muted-foreground">
                                      {bucket.items.map((item, idx) => (
                                        <li key={idx} className="min-w-0 break-keep text-foreground whitespace-pre-line">
                                          {item.detail ?? item.label}
                                        </li>
                                      ))}
                                    </ul>
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <p className="text-xs text-muted-foreground">등록된 실적 단계가 없어요.</p>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : isNoPerformanceCard(card) ? (
                    <CardConditionText text={card.performanceDescription} fallback="실적 조건 없음" />
                  ) : (
                    <>
                      <h4 className="mb-1 text-xs font-bold">실적 산정 기준</h4>
                      <CardConditionText text={card.performanceDescription} fallback="확인 필요" />
                    </>
                  )}
                  {card.performanceRules.length && extractPerformanceBasis(card.performanceDescription) ? (
                    <>
                      <h4 className="mt-3 mb-1 text-xs font-bold">실적 산정 기준</h4>
                      <CardConditionText text={extractPerformanceBasis(card.performanceDescription)} fallback="확인 필요" />
                    </>
                  ) : null}
                  {!isNoPerformanceCard(card) || card.exclusionText?.trim() ? (
                    <>
                      <h4 className="mt-3 mb-1 text-xs font-bold">실적 제외 조건</h4>
                      <CardConditionText text={card.exclusionText} fallback="확인 필요" />
                    </>
                  ) : null}
                </div>
              </section>
              <section className="flex flex-col gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold">카드 혜택 안내</h3>
                  {card.conditionSourceUrl?.startsWith('https://') ? (
                    <Button asChild variant="outline" size="sm">
                      <a href={card.conditionSourceUrl} target="_blank" rel="noreferrer">
                        {card.conditionSourceUrl.includes('web.archive.org/web/')
                          ? `${
                              card.conditionSourceUrl
                                .match(/\/web\/(\d{4})(\d{2})(\d{2})/)
                                ?.slice(1)
                                .join('-') ?? ''
                            } 보존 자료 · 현재 조건 확인 필요`
                          : card.conditionSourceUrl.includes('card-gorilla.com/')
                            ? '카드고릴라에서 보기'
                            : '카드사 사이트에서 보기'}
                      </a>
                    </Button>
                  ) : null}
                </div>
                <div className="rounded-xl border border-border p-3.5 sm:p-4">
                  <CardConditionText text={card.benefitDescription} fallback="혜택 정보를 확인하지 못했어요." />
                </div>
              </section>
            </ResponsiveOverlayBody>
            <ResponsiveOverlayFooter>
              {canEdit(card.ownerMemberId) ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setCardId(null);
                    onEditCard(card);
                  }}
                >
                  수정
                </Button>
              ) : null}
              <Button type="button" variant="primary" onClick={() => setCardId(null)}>
                닫기
              </Button>
            </ResponsiveOverlayFooter>
          </ResponsiveOverlayContent>
        </ResponsiveOverlay>
      ) : null}
      {registering ? (
        <CardRegistrationDialog
          initialQuery={proposedQuery}
          settings={settings}
          onClose={() => {
            setProposedQuery(undefined);
            setRegistering(false);
          }}
        />
      ) : null}
    </div>
  );
};
