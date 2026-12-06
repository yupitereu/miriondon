'use client';

import { ResponsiveOverlay, ResponsiveOverlayBody, ResponsiveOverlayContent, ResponsiveOverlayFooter, ResponsiveOverlayHeader, ResponsiveOverlayTitle } from '@repo/ui-composition';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger, Badge, Button, Switch } from '@repo/ui-core';
import { ChevronRight } from 'lucide-react';
import { useState } from 'react';

import { SettingsAssetsTab } from '@/previews/settings/SettingsAssetsTab';
import {
  expandCardExclusions,
  formatPerformancePeriodLabel,
  INITIAL_FIXED_EXPENSES,
  INITIAL_FIXED_INCOMES,
  INITIAL_LEDGER_ASSETS,
  INITIAL_LEDGER_CARDS,
  type LedgerCardRecord
} from '@/previews/settings/settings-model';
import { AiReviewActionGroups, AiReviewChanges, reviewRowClassName } from '@/shared/AiReviewActionGroups';
import { MiniCardPlate } from '@/shared/MiniCardPlate';

type CardRow = { action: 'add' | 'edit' | 'delete'; card: LedgerCardRecord; original?: LedgerCardRecord; excluded?: boolean };
const formatRules = (card: LedgerCardRecord) =>
  card.performanceRules
    .map(
      (rule) => `${formatPerformancePeriodLabel(rule)}: ${rule.tiers.map((tier) => `${tier.threshold.toLocaleString()}원 ${tier.benefit} ${tier.limit.toLocaleString()}${tier.limitUnit}`).join(', ')}`
    )
    .join(' / ');
const initialRows = (): CardRow[] => {
  const [first, second, third] = INITIAL_LEDGER_CARDS;
  if (!first || !second || !third) return [];
  return [
    { action: 'add', card: { ...first, id: 'ai-card-new', last4: '' } },
    { action: 'add', card: { ...first, id: 'ai-card-ready', label: '신한카드 생활비', last4: '0072' } },
    { action: 'edit', card: { ...second, dueDay: '25' }, original: second },
    { action: 'delete', card: { ...third, id: 'ai-card-inactive', label: '사용 중지한 카드', inactive: true } },
    { action: 'delete', card: { ...first, id: 'ai-card-active', label: '사용 중인 카드' } }
  ];
};

export const AiCardReviewExample = ({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) => {
  const [rows, setRows] = useState(initialRows);
  const [editingId, setEditingId] = useState<string | null>(null);
  const editing = rows.find((row) => row.card.id === editingId);
  const issuesFor = (row: CardRow) => [...(!/^[0-9]{4}$/.test(row.card.last4) ? ['카드 번호 확인'] : []), ...(row.action === 'delete' && !row.card.inactive ? ['사용 중지 필요'] : [])];
  const needsReview = rows.filter((row) => !row.excluded && issuesFor(row).length > 0);
  const ready = rows.filter((row) => !row.excluded && issuesFor(row).length === 0);
  const excluded = rows.filter((row) => row.excluded);
  const renderRows = (items: CardRow[]) => (
    <ul className="divide-y divide-border">
      {items.map((row) => (
        <li key={row.card.id} className={reviewRowClassName(row.action, row.excluded, issuesFor(row).length > 0)}>
          <button
            type="button"
            className="flex w-full cursor-pointer items-center gap-3 px-3.5 pt-3.5 pb-1 text-left hover:bg-muted/35 focus-visible:outline-2 focus-visible:outline-primary"
            onClick={() => setEditingId(row.card.id)}
          >
            <MiniCardPlate issuer={row.card.issuer} last4={row.card.last4} kind={row.card.kind} inactive={row.card.inactive} size="sm" />
            <span className="min-w-0 flex-1 space-y-1">
              <span className="flex flex-wrap items-center gap-1.5">
                <strong className="text-sm">{row.card.label}</strong>
                {row.card.inactive ? <Badge variant="neutral">사용 중지</Badge> : null}
              </span>
              <span className="block text-xs text-muted-foreground">
                {row.card.owner} · {row.card.kind === 'credit' ? `신용 · 매월 ${row.card.dueDay}일 결제` : '체크카드'}
              </span>
            </span>
            <span className="flex shrink-0 items-center gap-1">
              {row.card.last4 ? <span className="text-xs tabular-nums">끝 {row.card.last4}</span> : <Badge variant="destructive">카드 번호 확인</Badge>}
              <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
            </span>
          </button>
          <div className="flex min-h-11 items-center justify-between gap-2 px-3.5">
            <div className="flex flex-wrap items-center gap-1">
              {row.action === 'edit' && row.original ? (
                <AiReviewChanges
                  changes={[
                    { label: '카드 표시명', before: row.original.label, after: row.card.label },
                    { label: '마지막 4자리', before: row.original.last4, after: row.card.last4 },
                    { label: '결제일', before: `매월 ${row.original.dueDay}일`, after: `매월 ${row.card.dueDay}일` },
                    { label: '청구 대상 기간', before: row.original.billingPeriod ?? '', after: row.card.billingPeriod ?? '' },
                    { label: '카드 발급일', before: row.original.issuedAt ?? '', after: row.card.issuedAt ?? '' },
                    {
                      label: '결제 계좌',
                      before: INITIAL_LEDGER_ASSETS.find((asset) => asset.id === row.original?.paymentAccountId)?.name ?? '',
                      after: INITIAL_LEDGER_ASSETS.find((asset) => asset.id === row.card.paymentAccountId)?.name ?? ''
                    },
                    {
                      label: '송금 계좌',
                      before: INITIAL_LEDGER_ASSETS.find((asset) => asset.id === row.original?.transferSourceAccountId)?.name ?? '',
                      after: INITIAL_LEDGER_ASSETS.find((asset) => asset.id === row.card.transferSourceAccountId)?.name ?? ''
                    },
                    { label: '할인 거래 실적', before: row.original.discountRule, after: row.card.discountRule },
                    { label: '할부 실적 반영', before: row.original.installmentRule ?? '', after: row.card.installmentRule ?? '' },
                    { label: '실적 기준 · 단계', before: formatRules(row.original), after: formatRules(row.card) },
                    { label: '실적 제외 항목', before: expandCardExclusions(row.original.exclusions).join(', '), after: expandCardExclusions(row.card.exclusions).join(', ') }
                  ]}
                />
              ) : null}
              {row.action === 'delete' && !row.card.inactive ? (
                <>
                  <Badge variant="destructive">사용 중지 후 삭제 가능</Badge>
                  {!row.excluded ? <span className="text-xs text-destructive">적용을 해제해 주세요.</span> : null}
                </>
              ) : null}
            </div>
            <Switch
              aria-label={`${row.card.label} 적용`}
              checked={!row.excluded}
              onCheckedChange={(checked) => setRows((prev) => prev.map((item) => (item.card.id === row.card.id ? { ...item, excluded: !checked } : item)))}
              label={row.excluded ? '적용 안 함' : '적용'}
            />
          </div>
        </li>
      ))}
    </ul>
  );
  return (
    <>
      <ResponsiveOverlay open={open} onOpenChange={onOpenChange}>
        <ResponsiveOverlayContent size="lg" aria-describedby={undefined}>
          <ResponsiveOverlayHeader>
            <ResponsiveOverlayTitle>카드 내역 검토</ResponsiveOverlayTitle>
          </ResponsiveOverlayHeader>
          <ResponsiveOverlayBody>
            <p className="text-xs text-muted-foreground">AI에게 요청한 내용이 잘 반영되었는지 검토하고 저장해 주세요.</p>
            <Accordion key={needsReview.length ? 'needs' : 'ready'} type="multiple" defaultValue={[needsReview.length ? 'needs' : 'ready']}>
              {needsReview.length ? (
                <AccordionItem value="needs">
                  <AccordionTrigger>확인 필요 {needsReview.length}건</AccordionTrigger>
                  <AccordionContent>
                    <AiReviewActionGroups items={needsReview} renderRows={renderRows} />
                  </AccordionContent>
                </AccordionItem>
              ) : null}
              {ready.length ? (
                <AccordionItem value="ready">
                  <AccordionTrigger>준비 완료 {ready.length}건</AccordionTrigger>
                  <AccordionContent>
                    <AiReviewActionGroups items={ready} renderRows={renderRows} />
                  </AccordionContent>
                </AccordionItem>
              ) : null}
              {excluded.length ? (
                <AccordionItem value="excluded">
                  <AccordionTrigger>적용 안 함 {excluded.length}건</AccordionTrigger>
                  <AccordionContent>
                    <AiReviewActionGroups items={excluded} renderRows={renderRows} />
                  </AccordionContent>
                </AccordionItem>
              ) : null}
            </Accordion>
          </ResponsiveOverlayBody>
          <ResponsiveOverlayFooter>
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              닫기
            </Button>
            <Button disabled={needsReview.length > 0 || !ready.length} onClick={() => onOpenChange(false)}>
              저장
            </Button>
          </ResponsiveOverlayFooter>
        </ResponsiveOverlayContent>
      </ResponsiveOverlay>
      {editing ? (
        <SettingsAssetsTab
          key={editing.card.id}
          owners={['영수', '영숙']}
          assets={INITIAL_LEDGER_ASSETS}
          cards={[editing.card]}
          fixedIncomes={INITIAL_FIXED_INCOMES}
          fixedExpenses={INITIAL_FIXED_EXPENSES}
          onAssetsChange={() => {}}
          onCardsChange={(updater) => {
            const updated = updater([editing.card])[0];
            if (updated) setRows((prev) => prev.map((row) => (row.card.id === editing.card.id ? { ...row, card: updated } : row)));
          }}
          reviewCard={{ card: editing.card, onClose: () => setEditingId(null) }}
        />
      ) : null}
    </>
  );
};
