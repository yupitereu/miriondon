'use client';

import { Badge, Popover, PopoverContent, PopoverTrigger } from '@repo/ui-core';
import { Link2 } from 'lucide-react';

import { MiniCardPlate } from '@/entities/card';
import { MemberAvatar } from '@/entities/ledger';
import type { LedgerSettingsResponseDto } from '@/shared/types';

export type AssetCardOwner = { id: string; name: string; pending: boolean };
type Asset = LedgerSettingsResponseDto['assets'][number];
type LedgerCard = LedgerSettingsResponseDto['cards'][number];

/**
 * 카드사 브랜드 톤과 사용자 지정 스타일(색상·방향)을 반영해 카드 플레이트 썸네일을 표시한다.
 */
export const CardPlate = ({ card }: { card: LedgerCard }) => (
  <MiniCardPlate
    issuer={card.issuer}
    last4={card.lastFour}
    kind={card.cardType === 'debit' ? 'debit' : 'credit'}
    color={card.plateColor}
    orientation={card.plateOrientation ?? 'vertical'}
    label={card.plateLabel}
    inactive={card.status === 'inactive'}
    size="md"
  />
);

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
      <PopoverContent align="end" className="w-72 overflow-hidden p-0 text-xs">
        <div className="border-b border-border bg-muted/40 px-3.5 py-2.5">
          <p className="truncate font-bold text-foreground">{asset.name} 연결 항목</p>
        </div>
        <div className="divide-y divide-border">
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
              <section key={label} className="px-3.5 py-2.5">
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <h4 className="text-[11px] font-semibold text-muted-foreground">{label}</h4>
                  <span className="text-[11px] font-medium text-muted-foreground tabular-nums">{items.length}건</span>
                </div>
                <ul className="space-y-1.5">
                  {items.map(({ id, name, role }) => (
                    <li key={id} className="flex items-center justify-between gap-2">
                      <span className="truncate font-medium text-foreground">{name}</span>
                      {role ? (
                        <Badge variant="neutral" size="sm" className="shrink-0">
                          {role}
                        </Badge>
                      ) : null}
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

/** 자산·카드 소유자의 공통 프로필 아바타와 이름을 표시한다. */
export const OwnerName = ({ ledgerId, owner }: { ledgerId: string; owner?: AssetCardOwner }) => {
  if (!owner) return <span className="truncate">소유자 확인 필요</span>;
  return <MemberAvatar ledgerId={ledgerId} memberId={owner.id} size="xs" variant="compact" />;
};
