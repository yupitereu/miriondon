'use client';

import { Popover, PopoverContent, PopoverTrigger, cn } from '@repo/ui-core';
import { Link2 } from 'lucide-react';

import { MemberAvatar } from '@/entities/ledger';
import type { LedgerSettingsResponseDto } from '@/shared/types';

export type AssetCardOwner = { id: string; name: string; pending: boolean };
type Asset = LedgerSettingsResponseDto['assets'][number];
type LedgerCard = LedgerSettingsResponseDto['cards'][number];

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

/**
 * 카드사 브랜드 톤과 마지막 4자리를 표시하는 세로형 카드 플레이트 썸네일.
 */
export const CardPlate = ({ card }: { card: LedgerCard }) => {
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

/**
 * 계좌 자산에 연결된 카드(출금·결제·송금)와 고정 수입·지출 규칙을 요약해 팝오버로 보여주는 배지.
 */
export const AssetConnections = ({ asset, settings }: { asset: Asset; settings: LedgerSettingsResponseDto }) => {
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

/**
 * 자산·카드 소유자 아바타를 표시하며, 모바일(`iconOnly`)에서는 탭 시 전체 이름을 팝오버로 노출하는 컴포넌트.
 */
export const OwnerName = ({ owner, iconOnly = false }: { owner?: AssetCardOwner; iconOnly?: boolean }) => {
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
