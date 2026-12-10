'use client';

import { ASSET_KIND_OPTIONS, ASSET_SUBTYPES_BY_KIND, CARD_NO_PERFORMANCE_PERIOD, CARD_RULE_PERIODS, CARD_TYPE_OPTIONS, getCardTypeLabel, type AssetKind, type CardType } from '@repo/domain';
import {
  ResponsiveOverlay,
  ResponsiveOverlayBody,
  ResponsiveOverlayContent,
  ResponsiveOverlayDescription,
  ResponsiveOverlayFooter,
  ResponsiveOverlayHeader,
  ResponsiveOverlayTitle
} from '@repo/ui-composition';
import { Badge, Button, Popover, PopoverContent, PopoverTrigger, cn } from '@repo/ui-core';
import { ChevronRight, CircleHelp, CreditCard, Handshake, Landmark, Link2, PiggyBank, Plus, Wallet, type LucideIcon } from 'lucide-react';
import { useState } from 'react';

import { CardRegistrationDialog } from './CardRegistrationDialog';
import { getCardBillingPeriod } from './cardPaymentDayOptions';

import { MemberAvatar } from '@/entities/ledger';
import type { LedgerSettingsResponseDto } from '@/shared/types';

type Asset = LedgerSettingsResponseDto['assets'][number];
type LedgerCard = LedgerSettingsResponseDto['cards'][number];
type Owner = Pick<LedgerSettingsResponseDto['members'][number], 'id' | 'name' | 'pending'>;

const ASSET_GROUP_STYLES: Record<AssetKind, { icon: LucideIcon; tint: string; iconColor: string }> = {
  cash_account: { icon: Wallet, tint: 'bg-primary-tint/35', iconColor: 'bg-primary-tint text-primary' },
  savings_investment: { icon: PiggyBank, tint: 'bg-positive-tint/35', iconColor: 'bg-positive-tint text-positive' },
  receivable_deposit: { icon: Handshake, tint: 'bg-warning-tint/35', iconColor: 'bg-warning-tint text-warning' },
  liability: { icon: Landmark, tint: 'bg-destructive-tint/40', iconColor: 'bg-destructive-tint text-destructive' }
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

const subtypeName = (asset: Asset) => ASSET_SUBTYPES[asset.kind]?.find(({ value }) => value === asset.subtype)?.label ?? '유형 확인 필요';
const formatRulePeriod = (rule: LedgerCard['performanceRules'][number]) =>
  rule.periodType === 'none'
    ? CARD_NO_PERFORMANCE_PERIOD
    : rule.periodType === 'fixed' && rule.periodLength === 1 && rule.aggregationType === 'sum'
      ? rule.anchorType === 'calendar_month' && rule.periodOffset === -1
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

const FormattedConditionText = ({ text, fallback }: { text: string | null | undefined; fallback: string }) => {
  const raw = text?.trim();
  if (!raw) return <p className="text-sm leading-relaxed text-muted-foreground">{fallback}</p>;
  const lines = (raw.includes('\n') ? raw : raw.length >= 60 ? raw.replace(/\.\s+(?=[가-힣A-Za-z0-9\[(-])/g, '.\n') : raw)
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  return (
    <div className="flex flex-col gap-1.5 text-sm leading-relaxed text-foreground">
      {lines.map((line, index) => {
        if (/^\[.+\]$/.test(line)) {
          return (
            <p key={index} className="mt-2 text-xs font-bold text-foreground first:mt-0">
              {line.slice(1, -1)}
            </p>
          );
        }
        const bulletMatch = line.match(/^(?:[-•▪◦*])\s+(.+)$/);
        if (bulletMatch) {
          return (
            <div key={index} className="flex items-start gap-2">
              <span aria-hidden="true" className="mt-2 size-1 shrink-0 rounded-full bg-muted-foreground/70" />
              <p className="min-w-0 flex-1 break-keep">{bulletMatch[1]}</p>
            </div>
          );
        }
        return (
          <p key={index} className="break-keep">
            {line}
          </p>
        );
      })}
    </div>
  );
};

const issuerStyles = [
  [/국민|KB/i, 'KB', 'from-[#6D5A47] to-[#4A3C2E]'],
  [/신한/, 'SH', 'from-[#1D4E89] to-[#102E56]'],
  [/현대/, 'HD', 'from-[#2A2D34] to-[#121418]'],
  [/삼성/, 'SS', 'from-[#1E40AF] to-[#172554]'],
  [/롯데/, 'LT', 'from-[#881337] to-[#4C0519]'],
  [/하나/, 'HN', 'from-[#0F766E] to-[#134E4A]'],
  [/우리/, 'WR', 'from-[#0284C7] to-[#075985]'],
  [/농협|NH/i, 'NH', 'from-[#15803D] to-[#14532D]'],
  [/비씨|BC/i, 'BC', 'from-[#B91C1C] to-[#7F1D1D]'],
  [/카카오/, 'KK', 'from-[#3C3522] to-[#262011]']
] as const;

const CardPlate = ({ card }: { card: LedgerCard }) => {
  const [, mark, tone] = issuerStyles.find(([pattern]) => pattern.test(card.issuer)) ?? [null, 'CD', 'from-[#475569] to-[#1E293B]'];
  return (
    <span
      aria-hidden="true"
      className={cn(
        'flex h-11 w-7.5 shrink-0 flex-col justify-between bg-linear-to-br p-1 text-white shadow-xs ring-1 ring-white/15 ring-inset',
        tone,
        card.status === 'inactive' && 'opacity-55 grayscale'
      )}
    >
      <span className="text-[7px] leading-none font-bold">
        {mark}
        <span className="mt-1 block h-2.5 w-2 rounded-[1px] bg-amber-200/85" />
      </span>
      <span className="self-end text-right text-[7px] leading-none font-bold tabular-nums">
        {card.cardType === 'debit' ? <span className="block text-[6px] text-white/65">CHK</span> : null}
        {card.lastFour}
      </span>
    </span>
  );
};

const AssetConnections = ({ asset, settings }: { asset: Asset; settings: LedgerSettingsResponseDto }) => {
  const linkedCards = settings.cards.filter((card) => card.paymentAssetId === asset.id || (card.cardType !== 'debit' && card.fundingAssetId === asset.id));
  const rules = settings.recurringRules.filter((rule) => rule.assetId === asset.id && !rule.cardId);
  if (!linkedCards.length && !rules.length) return <span className="text-xs text-muted-foreground">—</span>;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`${asset.name} 연결 항목 상세 보기`}
          className="inline-flex max-w-full cursor-pointer items-center gap-1 rounded-md border border-border bg-muted/35 px-1.5 py-1 text-xs font-medium transition-colors hover:bg-muted/65 focus-visible:ring-2 focus-visible:ring-ring/30"
        >
          <Link2 aria-hidden="true" className="size-3 shrink-0 text-muted-foreground" />
          <span className="truncate tabular-nums">{[linkedCards.length ? `카드 ${linkedCards.length}` : '', rules.length ? `고정 ${rules.length}` : ''].filter(Boolean).join(' · ')}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-64 p-3 text-xs">
        <p className="font-bold">{asset.name} 연결 항목</p>
        <div className="mt-2 space-y-2.5">
          {[
            {
              label: '연결된 카드',
              items: linkedCards.map((card) => ({ id: card.id, name: card.name, role: card.paymentAssetId === asset.id ? (card.cardType === 'debit' ? '출금' : '결제') : '송금' }))
            },
            { label: '고정 수입', items: rules.filter((rule) => rule.kind === 'income').map(({ id, title }) => ({ id, name: title, role: '' })) },
            { label: '고정 지출', items: rules.filter((rule) => rule.kind === 'expense').map(({ id, title }) => ({ id, name: title, role: '' })) }
          ]
            .filter(({ items }) => items.length)
            .map(({ label, items }) => (
              <section key={label}>
                <h4 className="text-[11px] font-semibold text-muted-foreground">
                  {label} ({items.length})
                </h4>
                <ul className="mt-1 space-y-0.5">
                  {items.map(({ id, name, role }) => (
                    <li key={id} className="flex justify-between gap-2">
                      <span className="truncate">{name}</span>
                      {role ? <span className="shrink-0 text-muted-foreground">{role}</span> : null}
                    </li>
                  ))}
                </ul>
              </section>
            ))}
        </div>
      </PopoverContent>
    </Popover>
  );
};

const OwnerName = ({ owner, iconOnly = false }: { owner?: Owner; iconOnly?: boolean }) => {
  if (!owner) return <span className="truncate">소유자 확인 필요</span>;
  if (!iconOnly) return <MemberAvatar name={owner.name} size="xs" />;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`소유자: ${owner.name}`}
          onClick={(event) => event.stopPropagation()}
          className="relative z-20 inline-flex cursor-pointer items-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary"
        >
          <MemberAvatar name={owner.name} size="xs" mode="icon-hover" />
        </button>
      </PopoverTrigger>
      <PopoverContent side="top" align="start" className="w-auto px-2.5 py-1.5 text-xs font-semibold">
        {owner.name}
      </PopoverContent>
    </Popover>
  );
};

export const AssetCardSettings = ({
  settings,
  selectedOwners,
  onAddAsset,
  onEditAsset,
  onEditCard
}: {
  settings: LedgerSettingsResponseDto;
  selectedOwners: Set<string>;
  onAddAsset: () => void;
  onEditAsset: (asset: Asset) => void;
  onEditCard: (card: LedgerCard) => void;
}) => {
  const [cardId, setCardId] = useState<string | null>(null);
  const [registering, setRegistering] = useState(false);
  const owners = new Map<string, Owner>([...settings.members, ...settings.outsiders.map(({ id, name }) => ({ id, name, pending: false }))].map((owner) => [owner.id, owner]));
  const ownerIds = Array.from(owners.keys());
  const selected = new Set(ownerIds.filter((id) => selectedOwners.has(id)));
  const visibleAssets = settings.assets.filter((asset) => !selected.size || selected.has(asset.ownerMemberId));
  const hasLivingAccount = settings.assets.some((asset) => asset.kind === 'cash_account' && asset.subtype === 'bank_account' && !asset.inactive);
  const canEdit = (ownerId: string) => settings.ledger.role !== 'member' || ownerId === settings.ledger.memberId;
  const card = settings.cards.find((item) => item.id === cardId);
  const filteredCards = settings.cards
    .filter((item) => !selected.size || selected.has(item.ownerMemberId))
    .sort((left, right) => Number(left.status === 'inactive') - Number(right.status === 'inactive'));

  return (
    <div className="flex flex-col gap-4">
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
              {selected.size ? '선택한 구성원의 자산이 없어요.' : '등록된 자산이 없어요.'}
            </p>
          ) : null}
          {ASSET_GROUPS.map(({ value, label, icon: Icon, tint, iconColor, column }) => {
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
                          {selected.size !== 1 ? <OwnerName owner={owners.get(asset.ownerMemberId)} iconOnly /> : null}
                          <span className="truncate">
                            {subtypeName(asset)}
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
                          <p className="truncate text-xs font-medium">{subtypeName(asset)}</p>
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
      <section aria-label="카드 목록 관리" className="md:rounded-xl md:border md:border-border md:bg-card md:p-5">
        <header className="mb-3 flex flex-wrap items-center justify-between gap-2 md:mb-4">
          <div className="flex items-center gap-1.5">
            <CreditCard aria-hidden="true" className="size-4 text-primary" />
            <h2 className="text-base font-bold">카드</h2>
            <Badge variant="count" className="tabular-nums">
              {filteredCards.length}
            </Badge>
            <Popover>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  aria-label="카드 관리 안내"
                  className="inline-flex size-6 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground"
                >
                  <CircleHelp aria-hidden="true" className="size-3.5" />
                </button>
              </PopoverTrigger>
              <PopoverContent align="start" className="w-[min(18rem,calc(100vw-2rem))] p-3 text-xs leading-relaxed break-keep">
                여기에서는 카드 표시명, 마지막 4자리, 결제·송금 계좌와 실적 조건을 관리해요. 월별 이용 실적과 단계별 달성 현황은 결산에서 확인할 수 있어요.
              </PopoverContent>
            </Popover>
          </div>
          <Button type="button" variant="primary" size="sm" disabled={!hasLivingAccount} onClick={() => setRegistering(true)}>
            <Plus /> 카드 등록
          </Button>
        </header>
        {!hasLivingAccount ? (
          <p className="mb-4 rounded-lg border border-border bg-muted/35 px-3 py-2 text-xs text-muted-foreground break-keep">생활비로 사용하는 계좌를 1개 이상 등록하면 카드를 등록할 수 있어요.</p>
        ) : null}
        <div className="flex flex-col gap-3 md:gap-4">
          {!filteredCards.length ? (
            <p className="rounded-xl border border-border bg-card px-4 py-6 text-center text-xs text-muted-foreground md:bg-muted/20 md:py-8">
              {selected.size ? '선택한 구성원의 카드가 없어요.' : '등록된 카드가 없어요.'}
            </p>
          ) : null}
          {CARD_GROUPS.map(({ value, label, icon: Icon, tint, iconColor }) => {
            const groupCards = filteredCards.filter((item) => (item.cardType === 'debit' ? 'debit' : 'credit') === value);
            if (!groupCards.length) return null;
            return (
              <div key={value} className="overflow-hidden rounded-xl border border-border-strong/75 bg-card">
                <header className={cn('flex items-center justify-between gap-2 border-b border-border px-3 py-2', tint)}>
                  <div className="flex items-center gap-2">
                    <span className={cn('inline-flex size-7 items-center justify-center rounded-lg', iconColor)}>
                      <Icon aria-hidden="true" className="size-4" />
                    </span>
                    <h3 className="text-xs font-bold">{label}</h3>
                  </div>
                  <span className="text-[11px] text-muted-foreground tabular-nums">{groupCards.length}장</span>
                </header>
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
                          'relative flex min-w-0 items-center justify-between gap-3 px-3.5 py-3 transition-colors hover:bg-muted/25',
                          item.status === 'inactive' && 'bg-muted/25 opacity-75'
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
                            <strong className={cn('truncate text-sm font-bold', item.status === 'inactive' && 'text-muted-foreground line-through')}>{item.name}</strong>
                            <div className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground tabular-nums">
                              {selected.size !== 1 ? <OwnerName owner={owner} iconOnly /> : null}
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
                      <th scope="col" className="w-[88px] px-2 py-2 text-left font-medium lg:w-28">
                        소유자
                      </th>
                      <th scope="col" className="w-32 px-2 py-2 text-left font-medium lg:w-40">
                        {value === 'credit' ? '결제일 · 이용기간' : '유형'}
                      </th>
                      <th scope="col" className="w-[126px] px-2 py-2 text-left font-medium lg:w-40">
                        {value === 'credit' ? '결제 계좌' : '출금 계좌'}
                      </th>
                      <th scope="col" className="w-[92px] py-2 pl-2 pr-4 text-right font-medium lg:w-24">
                        관리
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
                        <tr key={item.id} className={cn('hover:bg-muted/25', item.status === 'inactive' && 'bg-muted/25 opacity-75')}>
                          <td className="py-2.5 pl-4 pr-2">
                            <div className="flex min-w-0 items-center gap-3">
                              <CardPlate card={item} />
                              <div className="min-w-0 flex-1">
                                <div className="flex min-w-0 items-center gap-1.5">
                                  <span className={cn('truncate font-semibold', item.status === 'inactive' && 'text-muted-foreground line-through')} title={item.name}>
                                    {item.name}
                                  </span>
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
                                <p className="mt-0.5 truncate text-[11px] text-muted-foreground">{item.issuer}</p>
                              </div>
                            </div>
                          </td>
                          <td className="px-2 py-2.5 text-xs font-medium">
                            <OwnerName owner={owner} />
                          </td>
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
                          <td className="px-2 py-2.5 text-xs text-muted-foreground">
                            <span className="block truncate" title={paymentAssetName}>
                              {paymentAssetName}
                            </span>
                          </td>
                          <td className="py-2.5 pl-2 pr-4 text-right">
                            <Button type="button" size="sm" variant="outline" aria-label={`${item.name} 카드 정보`} onClick={() => setCardId(item.id)}>
                              카드 정보
                            </Button>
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
              <ResponsiveOverlayTitle>{card.name} 카드 정보</ResponsiveOverlayTitle>
              <ResponsiveOverlayDescription>
                {card.issuer} · {cardKind(card)}
                {owners.has(card.ownerMemberId) ? ` · ${owners.get(card.ownerMemberId)?.name}` : ''}
              </ResponsiveOverlayDescription>
            </ResponsiveOverlayHeader>
            <ResponsiveOverlayBody sheetClassName="gap-4" dialogClassName="gap-4">
              <section className="flex flex-col gap-2">
                <h3 className="text-sm font-bold">카드 정보</h3>
                <div className="rounded-xl border border-border p-3.5 sm:p-4">
                  <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
                    {[
                      ['카드 상품명', card.productName ?? card.name],
                      ['소유자', owners.get(card.ownerMemberId)?.name ?? '소유자 확인 필요'],
                      ['마지막 4자리', card.lastFour],
                      ...(card.cardType !== 'debit'
                        ? [
                            ['결제일', card.paymentDay ? (card.paymentDay === 31 ? '매월 말일 (31일)' : `매월 ${card.paymentDay}일`) : '미설정'],
                            ['송금 계좌', settings.assets.find((asset) => asset.id === card.fundingAssetId)?.name ?? '계좌 확인 필요']
                          ]
                        : []),
                      [card.cardType === 'debit' ? '출금 계좌' : '결제 계좌', settings.assets.find((asset) => asset.id === card.paymentAssetId)?.name ?? '계좌 확인 필요']
                    ].map(([label, value]) => (
                      <div key={label} className={label === '카드 상품명' || label === '소유자' ? 'flex flex-col gap-0.5 sm:col-span-2' : 'flex flex-col gap-0.5'}>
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
                    <FormattedConditionText text={card.performanceDescription} fallback="실적 조건 없음" />
                  ) : (
                    <>
                      <h4 className="mb-1 text-xs font-bold">실적 산정 기준</h4>
                      <FormattedConditionText text={card.performanceDescription} fallback="확인 필요" />
                    </>
                  )}
                  {card.performanceRules.length && extractPerformanceBasis(card.performanceDescription) ? (
                    <>
                      <h4 className="mt-3 mb-1 text-xs font-bold">실적 산정 기준</h4>
                      <FormattedConditionText text={extractPerformanceBasis(card.performanceDescription)} fallback="확인 필요" />
                    </>
                  ) : null}
                  {!isNoPerformanceCard(card) || card.exclusionText?.trim() ? (
                    <>
                      <h4 className="mt-3 mb-1 text-xs font-bold">실적 제외 조건</h4>
                      <FormattedConditionText text={card.exclusionText} fallback="확인 필요" />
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
                  <FormattedConditionText text={card.benefitDescription} fallback="혜택 정보를 확인하지 못했어요." />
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
      {registering ? <CardRegistrationDialog settings={settings} onClose={() => setRegistering(false)} /> : null}
    </div>
  );
};
