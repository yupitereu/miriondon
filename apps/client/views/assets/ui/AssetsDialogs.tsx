'use client';

import { metalCentigrams, metalValue, supportsAssetPrincipal, METAL_UNIT_VALUES, type MetalUnit } from '@repo/domain';
import {
  ResponsiveOverlay,
  ResponsiveOverlayBody,
  ResponsiveOverlayContent,
  ResponsiveOverlayDescription,
  ResponsiveOverlayFooter,
  ResponsiveOverlayHeader,
  ResponsiveOverlayTitle
} from '@repo/ui-composition';
import {
  Badge,
  Button,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  NoticeBox,
  NumberInput,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  cn
} from '@repo/ui-core';
import { ChevronDown, Pencil } from 'lucide-react';
import { useState, type FormEvent } from 'react';

import {
  ASSET_GROUP_ORDER,
  computeAssetReturn,
  formatAssetReturnRate,
  formatQuoteRateTimestamp,
  getAssetCurrentValuation,
  getAssetExpectedTotals,
  getAssetSubtypeLabel,
  getCounterpartyRoleLabel,
  groupAssetExpectedFlows
} from '../model/assets-data';

import { InstitutionLogo, MemberAvatar, useLedgerMemberProfile } from '@/entities/ledger';
import { formatSignedWon, formatWon } from '@/shared/lib';
import type { AssetOverviewItemDto, GoldReferenceRateDto, LedgerMemberProfileDto } from '@/shared/types';
import { useUnsavedChanges } from '@/shared/ui';

export type AssetBalanceEditSubmitPayload = {
  assetId: string;
  version: string;
  balance?: string;
  principal?: string | null;
  quantity?: string;
  quantityUnit?: MetalUnit;
};

const parseQuantity = (text: string, ratePerUnit: number | null) => {
  const normalized = text.replace(/,/g, '').trim();
  const parsed = Number(normalized);
  const isValid = normalized.length > 0 && /^\d{1,15}(?:\.\d{1,6})?$/.test(normalized) && Number.isFinite(parsed) && parsed >= 0;
  return {
    isValid,
    normalized,
    quantity: isValid ? parsed : 0,
    computedKrw: isValid && ratePerUnit !== null ? Math.round(parsed * ratePerUnit) : null
  };
};

const formatAssetUpdatedAt = (iso: string): string | undefined => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return undefined;
  return new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  }).format(date);
};

const getAssetAmountLabel = (asset: AssetOverviewItemDto): string => {
  switch (asset.kind) {
    case 'cash_account':
      return '보유량';
    case 'savings_deposit':
      return '보유량';
    case 'investment':
    case 'real_estate':
    case 'other_asset':
      return '평가액';
    case 'receivable_deposit':
      if (asset.subtype === 'loan_receivable') return '대여 원금';
      if (asset.subtype === 'rental_deposit_asset') return '보증금';
      return '평가액';
    case 'liability':
      return asset.subtype === 'rental_deposit_liability' ? '보증금' : '남은 원금';
  }
};

export const AssetDetailDialog = ({
  ledgerId,
  open,
  onOpenChange,
  asset,
  ownerMember,
  showOwner = true,
  metalReferenceRate,
  isSaving,
  onSave,
  onEditInfo
}: {
  ledgerId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  asset: AssetOverviewItemDto;
  ownerMember?: LedgerMemberProfileDto;
  showOwner?: boolean;
  metalReferenceRate: GoldReferenceRateDto | null;
  isSaving: boolean;
  onSave: (payload: AssetBalanceEditSubmitPayload) => void;
  onEditInfo?: () => void;
}) => {
  const counterpartyProfile = useLedgerMemberProfile(ledgerId, asset.counterpartyMemberId ?? undefined);
  const quote = asset.marketQuote;
  const amountLabel = getAssetAmountLabel(asset);
  const [initialAsset] = useState(asset);

  const [quantityText, setQuantityText] = useState<string>(() => (quote ? String(quote.quantity) : ''));
  const [unitLabel, setUnitLabel] = useState<MetalUnit>(() => (quote?.unitLabel === 'kg' ? 'kg' : quote?.unitLabel === 'g' ? 'g' : '돈'));
  const [manualAmount, setManualAmount] = useState<number | null>(() => getAssetCurrentValuation(asset));
  const [principalInput, setPrincipalInput] = useState<number | null>(() => asset.principal);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const supportsPrincipal = supportsAssetPrincipal(asset.kind, asset.subtype);
  const effectiveRatePerUnit = quote && quote.assetKind !== 'fx' ? (metalReferenceRate ? Number(metalValue(metalReferenceRate.gramPrice, unitLabel)) : null) : (quote?.ratePerUnit ?? null);

  const parsedQuantity = quote ? parseQuantity(quantityText, effectiveRatePerUnit) : null;
  const counterpartyName = asset.counterpartyMemberId ? counterpartyProfile.name : asset.counterparty;
  const initialQuote = initialAsset.marketQuote;
  const quantityChanged = Boolean(
    initialQuote && parsedQuantity?.isValid && (parsedQuantity.quantity !== initialQuote.quantity || (initialQuote.assetKind !== 'fx' && unitLabel !== initialQuote.unitLabel))
  );
  const balanceChanged = !quote && manualAmount !== getAssetCurrentValuation(initialAsset);
  const principalChanged = supportsPrincipal && principalInput !== initialAsset.principal;
  const hasChanges = asset.canEdit ? (quote ? quantityChanged || principalChanged : balanceChanged || principalChanged) : false;
  useUnsavedChanges(open && hasChanges);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!asset.canEdit || isSaving || !hasChanges) return;

    if (supportsPrincipal && principalInput !== null && (!Number.isSafeInteger(principalInput) || principalInput < 0 || principalInput > 999_999_999_999_999)) {
      setErrorMessage('투자 원금을 0 이상의 정수로 입력해 주세요.');
      return;
    }

    const principalField = principalChanged ? { principal: principalInput !== null ? String(principalInput) : null } : {};

    if (quote) {
      if (quantityChanged) {
        const { isValid, normalized } = parseQuantity(quantityText, effectiveRatePerUnit);
        if (!isValid) {
          setErrorMessage(`0 이상의 보유량(${quote.assetKind !== 'fx' ? unitLabel : quote.unitLabel})을 입력해 주세요.`);
          return;
        }
        setErrorMessage(null);
        onSave({
          assetId: asset.id,
          version: initialAsset.version,
          quantity: normalized,
          ...(quote.assetKind !== 'fx' ? { quantityUnit: unitLabel } : {}),
          ...principalField
        });
        return;
      }
      setErrorMessage(null);
      onSave({
        assetId: asset.id,
        version: initialAsset.version,
        ...principalField
      });
      return;
    }

    if (balanceChanged) {
      if (manualAmount === null || !Number.isSafeInteger(manualAmount)) {
        setErrorMessage(`${amountLabel}을 정수로 입력해 주세요.`);
        return;
      }
      setErrorMessage(null);
      onSave({
        assetId: asset.id,
        version: initialAsset.version,
        balance: String(manualAmount),
        ...principalField
      });
      return;
    }

    setErrorMessage(null);
    onSave({
      assetId: asset.id,
      version: initialAsset.version,
      ...principalField
    });
  };

  const displayUnit = quote ? (quote.assetKind !== 'fx' ? unitLabel : quote.unitLabel) : '';
  const computedKrw = metalReferenceRate && parsedQuantity?.isValid ? Number(metalValue(metalReferenceRate.gramPrice, unitLabel, parsedQuantity.normalized)) : (parsedQuantity?.computedKrw ?? null);
  const rateTimestamp = formatQuoteRateTimestamp(quote?.rateUpdatedAt ?? metalReferenceRate?.quotedAt ?? null);
  const counterpartyRole = getCounterpartyRoleLabel(asset.kind);
  const groupLabel = ASSET_GROUP_ORDER.find((group) => group.key === asset.kind)?.label ?? asset.kind;
  const subtypeLabel = getAssetSubtypeLabel(asset.kind, asset.subtype);
  const updatedAtLabel = formatAssetUpdatedAt(asset.updatedAt);

  const current = getAssetCurrentValuation(asset);
  const previewValuation = asset.canEdit ? (quote ? computedKrw : manualAmount) : current;
  const previewPrincipal = asset.canEdit ? principalInput : asset.principal;
  const previewReturn = supportsPrincipal ? computeAssetReturn(previewValuation, previewPrincipal) : null;
  const [expectedFlowsOpen, setExpectedFlowsOpen] = useState(false);
  const [expandedFlowIds, setExpandedFlowIds] = useState<Set<string>>(() => new Set());
  const toggleFlowExpanded = (flowId: string) => {
    setExpandedFlowIds((prev) => {
      const next = new Set(prev);
      if (next.has(flowId)) next.delete(flowId);
      else next.add(flowId);
      return next;
    });
  };
  const { inflow, outflow } = getAssetExpectedTotals(asset);
  const projected = current !== null ? current + inflow - outflow : null;
  const displayFlows = groupAssetExpectedFlows(asset.expectedFlows);
  const hasExpectedFlows = displayFlows.length > 0;

  const visibleOwnerMember = showOwner ? ownerMember : undefined;
  const metaItemCount =
    Number(Boolean(asset.institution)) +
    Number(Boolean(visibleOwnerMember)) +
    Number(Boolean(counterpartyName)) +
    Number(Boolean(asset.currency)) +
    Number(Boolean(updatedAtLabel));
  const hasMetaItems = Boolean(metaItemCount > 0 || asset.memo);

  return (
    <ResponsiveOverlay open={open} onOpenChange={onOpenChange}>
      <ResponsiveOverlayContent size="md" preventOutsideDismiss={hasChanges}>
        <ResponsiveOverlayHeader>
          <ResponsiveOverlayTitle className="break-keep">{asset.name}</ResponsiveOverlayTitle>
          <ResponsiveOverlayDescription>
            {groupLabel} · {subtypeLabel}
          </ResponsiveOverlayDescription>
        </ResponsiveOverlayHeader>

        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <ResponsiveOverlayBody sheetClassName="max-h-[70dvh] gap-4 pb-1" dialogClassName="max-h-[75vh] gap-4 overflow-y-auto py-3">
            {hasMetaItems ? (
              <div className="flex flex-col gap-3 rounded-xl bg-muted/40 p-3.5 text-xs">
                <div className="grid grid-cols-2 gap-x-4 gap-y-2.5">
                  {asset.institution ? (
                    <div className={cn('flex flex-col gap-0.5', metaItemCount % 2 === 1 && 'col-span-2')}>
                      <span className="text-[11px] text-muted-foreground">금융기관</span>
                      <span className="inline-flex min-w-0 items-center gap-1.5 font-semibold text-foreground">
                        <InstitutionLogo name={asset.institution} size="xs" showFallback={false} />
                        <span className="truncate">{asset.institution}</span>
                      </span>
                    </div>
                  ) : null}
                  {visibleOwnerMember ? (
                    <div className="flex flex-col gap-0.5">
                      <span className="text-[11px] text-muted-foreground">소유자</span>
                      <MemberAvatar ledgerId={ledgerId} memberId={visibleOwnerMember.id} size="xs" variant="compact" />
                    </div>
                  ) : null}
                  {counterpartyName ? (
                    <div className="flex flex-col gap-0.5">
                      <span className="text-[11px] text-muted-foreground">{counterpartyRole}</span>
                      <span className="font-semibold text-foreground">{counterpartyName}</span>
                    </div>
                  ) : null}
                  {asset.currency ? (
                    <div className="flex flex-col gap-0.5">
                      <span className="text-[11px] text-muted-foreground">통화</span>
                      <span className="font-semibold text-foreground">{asset.currency}</span>
                    </div>
                  ) : null}
                  {updatedAtLabel ? (
                    <div className="flex flex-col gap-0.5">
                      <span className="text-[11px] text-muted-foreground">최근 수정</span>
                      <span className="font-medium text-foreground tabular-nums">{updatedAtLabel}</span>
                    </div>
                  ) : null}
                </div>

                {asset.memo ? (
                  <div className="border-t border-border/70 pt-2.5">
                    <p className="mb-0.5 text-[11px] text-muted-foreground">메모</p>
                    <p className="leading-relaxed whitespace-pre-wrap text-foreground break-keep">{asset.memo}</p>
                  </div>
                ) : null}
              </div>
            ) : null}

            {hasExpectedFlows ? (
              <div className="flex flex-col gap-2.5 border-t border-border pt-3">
                <dl className="grid grid-cols-3 divide-x divide-border/70 rounded-xl bg-muted/40 py-2.5 text-center text-xs tabular-nums">
                  <div className="flex flex-col gap-0.5 px-2">
                    <dt className="text-[11px] font-medium text-muted-foreground">보유량</dt>
                    <dd className={cn('truncate text-xs font-bold sm:text-sm', current !== null && current < 0 ? 'text-destructive' : 'text-foreground')}>{current !== null ? formatWon(current) : '—'}</dd>
                  </div>
                  <div className="flex flex-col gap-0.5 px-2">
                    <dt className="text-[11px] font-medium text-muted-foreground">입출금 예정</dt>
                    <dd className="flex flex-col items-center gap-0.5 leading-tight">
                      {inflow > 0 ? <strong className="text-xs font-bold text-income">{formatSignedWon(inflow)}</strong> : null}
                      {outflow > 0 ? <strong className="text-xs font-bold text-expense">{formatSignedWon(-outflow)}</strong> : null}
                    </dd>
                  </div>
                  <div className="flex flex-col gap-0.5 px-2">
                    <dt className="text-[11px] font-medium text-muted-foreground">예상 잔액</dt>
                    <dd className={cn('truncate text-xs font-extrabold sm:text-sm', projected !== null && projected < 0 ? 'text-destructive' : 'text-primary')}>
                      {projected !== null ? formatWon(projected) : '—'}
                    </dd>
                  </div>
                </dl>

                <div className="overflow-hidden rounded-xl border border-border bg-card">
                  <button
                    type="button"
                    aria-expanded={expectedFlowsOpen}
                    onClick={() => setExpectedFlowsOpen((prev) => !prev)}
                    className="flex w-full cursor-pointer items-center justify-between gap-2 bg-muted/35 px-3.5 py-2.5 text-left text-xs transition-colors hover:bg-muted/60"
                  >
                    <span className="inline-flex items-center gap-1.5 font-bold text-foreground">
                      <span>입출금 예정 내역</span>
                      <Badge size="sm" variant="neutral" className="tabular-nums">
                        {displayFlows.length}건
                      </Badge>
                    </span>
                    <ChevronDown aria-hidden="true" className={cn('size-4 shrink-0 text-muted-foreground transition-transform duration-200', expectedFlowsOpen && 'rotate-180')} />
                  </button>

                  <div
                    aria-hidden={!expectedFlowsOpen}
                    className={cn(
                      'grid transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none',
                      expectedFlowsOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                    )}
                  >
                    <div className="min-h-0 overflow-hidden" inert={!expectedFlowsOpen || undefined}>
                      <div className="divide-y divide-border border-t border-border">
                        {displayFlows.map((flow) => {
                          const hasChildren = Boolean(flow.children && flow.children.length > 1);
                          const isExpanded = hasChildren && expandedFlowIds.has(flow.id);

                          if (!hasChildren) {
                            return (
                              <div key={flow.id} className="flex items-center justify-between gap-3 px-list-x py-list-y text-sm">
                                <div className="min-w-0 flex-1">
                                  <p className="wrap-anywhere font-semibold text-foreground">{flow.label}</p>
                                  <p className="wrap-anywhere text-xs text-muted-foreground">{flow.subLabel}</p>
                                </div>
                                <div className="flex shrink-0 flex-col items-end gap-0.5 leading-tight tabular-nums">
                                  {flow.inflowAmount !== null ? <strong className="font-bold text-income">{formatSignedWon(flow.inflowAmount)}</strong> : null}
                                  {flow.outflowAmount !== null ? <strong className="font-bold text-expense">{formatSignedWon(-flow.outflowAmount)}</strong> : null}
                                </div>
                              </div>
                            );
                          }

                          return (
                            <div key={flow.id} className="flex flex-col">
                              <button
                                type="button"
                                aria-expanded={isExpanded}
                                onClick={() => toggleFlowExpanded(flow.id)}
                                className="flex w-full cursor-pointer items-center justify-between gap-3 px-list-x py-list-y text-left text-sm transition-colors hover:bg-muted/35"
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-1.5">
                                    <p className="wrap-anywhere font-semibold text-foreground">{flow.label}</p>
                                    <ChevronDown aria-hidden="true" className={cn('size-3.5 shrink-0 text-muted-foreground transition-transform duration-200', isExpanded && 'rotate-180')} />
                                  </div>
                                  <p className="wrap-anywhere text-xs text-muted-foreground">{flow.subLabel}</p>
                                </div>
                                <div className="flex shrink-0 flex-col items-end gap-0.5 leading-tight tabular-nums">
                                  {flow.inflowAmount !== null ? <strong className="font-bold text-income">{formatSignedWon(flow.inflowAmount)}</strong> : null}
                                  {flow.outflowAmount !== null ? <strong className="font-bold text-expense">{formatSignedWon(-flow.outflowAmount)}</strong> : null}
                                </div>
                              </button>
                              <div
                                aria-hidden={!isExpanded}
                                className={cn(
                                  'grid transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none',
                                  isExpanded ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                                )}
                              >
                                <div className="min-h-0 overflow-hidden" inert={!isExpanded || undefined}>
                                  <div className="divide-y divide-border/70 border-t border-border/70 bg-muted/30">
                                    {flow.children!.map((child) => (
                                      <div key={child.id} className="flex items-center justify-between gap-3 py-2 pl-5 pr-4 text-xs">
                                        <div className="min-w-0 flex-1">
                                          <p className="wrap-anywhere font-medium text-foreground">{child.label}</p>
                                          <p className="wrap-anywhere text-[11px] text-muted-foreground">{child.subLabel}</p>
                                        </div>
                                        <div className="flex shrink-0 flex-col items-end gap-0.5 leading-tight tabular-nums">
                                          {child.inflowAmount !== null ? <span className="font-semibold text-income">{formatSignedWon(child.inflowAmount)}</span> : null}
                                          {child.outflowAmount !== null ? <span className="font-semibold text-expense">{formatSignedWon(-child.outflowAmount)}</span> : null}
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ) : null}

            {asset.canEdit ? (
              quote ? (
                <div className="flex flex-col gap-3 border-t border-border pt-3">
                  {quote.assetKind !== 'fx' ? (
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="asset-metal-unit" className="text-xs font-semibold text-foreground">
                        단위
                      </label>
                      <Select
                        value={unitLabel}
                        onValueChange={(next) => {
                          // 표기 단위만 바꿀 때 보유 중량이 달라지지 않도록 소수 여섯 자리 정수로 환산한다.
                          const raw = parsedQuantity?.normalized;
                          setUnitLabel(next as MetalUnit);
                          setErrorMessage(null);
                          if (!raw || !parsedQuantity.isValid) return;
                          const [whole, part = ''] = raw.split('.');
                          const scaled = BigInt(whole + part.padEnd(6, '0')) * metalCentigrams(unitLabel);
                          const divisor = metalCentigrams(next);
                          const converted = scaled / divisor;
                          if (scaled % divisor !== 0n || converted >= 10n ** 21n) {
                            setQuantityText('');
                            setErrorMessage('선택한 단위로 정확히 환산할 수 없어요. 보유량을 직접 입력해 주세요.');
                            return;
                          }
                          const digits = converted.toString().padStart(7, '0');
                          setQuantityText(digits.slice(0, -6) + ('.' + digits.slice(-6)).replace(/\.?0+$/, ''));
                        }}
                      >
                        <SelectTrigger id="asset-metal-unit">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {METAL_UNIT_VALUES.map((u) => (
                            <SelectItem key={u} value={u}>
                              {u}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  ) : null}

                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="asset-quote-quantity" className="text-xs font-semibold text-foreground">
                      보유량 ({displayUnit})
                    </label>
                    <Input
                      id="asset-quote-quantity"
                      size="md"
                      inputMode="decimal"
                      placeholder={quote.assetKind === 'fx' ? '예: 1200' : '예: 10'}
                      className="tabular-nums"
                      suffix={displayUnit}
                      value={quantityText}
                      invalid={Boolean(errorMessage)}
                      onChange={(event) => {
                        setQuantityText(event.target.value);
                        setErrorMessage(null);
                      }}
                    />
                  </div>

                  <div className="flex flex-col gap-1 rounded-xl border border-border bg-muted/40 p-3 text-xs tabular-nums">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-muted-foreground">원화 환산 평가액</span>
                      <strong className="text-sm font-extrabold text-primary">{effectiveRatePerUnit === null ? '—' : computedKrw !== null ? formatWon(computedKrw) : '보유량 입력'}</strong>
                    </div>
                    {effectiveRatePerUnit !== null ? (
                      <span className="text-[11px] text-muted-foreground">
                        {quote.rateSource ?? metalReferenceRate?.provider ?? '참고 시세'}
                        {quote.assetKind === 'silver' ? ' · 국제 은 시세' : ''} · {quote.assetKind === 'fx' ? `1 ${displayUnit}` : `1${displayUnit}`} = {formatWon(effectiveRatePerUnit)}
                      </span>
                    ) : (
                      <span className="text-[11px] text-muted-foreground">등록된 참고 시세가 없어 평가액은 ‘—’로 표시되고 합계에서 제외돼요.</span>
                    )}
                    {rateTimestamp && effectiveRatePerUnit !== null ? <span className="text-[11px] text-muted-foreground">({rateTimestamp} 기준)</span> : null}
                  </div>
                </div>
              ) : (
                <div className="flex flex-col gap-1.5 border-t border-border pt-3">
                  <label htmlFor="asset-manual-amount" className="text-xs font-semibold text-foreground">
                    {amountLabel}
                  </label>
                  <NumberInput
                    id="asset-manual-amount"
                    size="md"
                    allowNegative
                    placeholder="0"
                    suffix="원"
                    value={manualAmount}
                    onValueChange={(next) => {
                      setManualAmount(next);
                      setErrorMessage(null);
                    }}
                  />
                  {asset.kind === 'cash_account' && asset.expectedFlows.length > 0 ? (
                    <p className="text-[11px] text-muted-foreground">예정 입출금을 제외한 현재 실제 계좌·현금 잔액을 입력해 주세요.</p>
                  ) : null}
                </div>
              )
            ) : (
              <div className="flex flex-col gap-1.5 rounded-xl border border-border bg-muted/35 p-3 text-xs tabular-nums">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">{amountLabel}</span>
                  <strong className={cn('text-sm font-extrabold', current !== null && current < 0 ? 'text-destructive' : 'text-foreground')}>{current !== null ? formatWon(current) : '—'}</strong>
                </div>
                {quote ? (
                  <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                    <span>보유량</span>
                    <span>
                      {quote.quantity} {displayUnit}
                    </span>
                  </div>
                ) : null}
                {supportsPrincipal && asset.principal !== null ? (
                  <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                    <span>투자 원금</span>
                    <span className="font-medium text-foreground">{formatWon(asset.principal)}</span>
                  </div>
                ) : null}
                {previewReturn ? (
                  <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                    <span>평가손익(수익률)</span>
                    <strong className={cn('font-bold', previewReturn.profit > 0 ? 'text-income' : previewReturn.profit < 0 ? 'text-expense' : 'text-muted-foreground')}>
                      {formatSignedWon(previewReturn.profit)}
                      {previewReturn.ratePct !== null ? ` (${formatAssetReturnRate(previewReturn.ratePct)})` : ''}
                    </strong>
                  </div>
                ) : null}
              </div>
            )}

            {asset.canEdit && supportsPrincipal ? (
              <div className="flex flex-col gap-2">
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="asset-principal-amount" className="text-xs font-semibold text-foreground">
                    투자 원금 <span className="text-[11px] font-normal text-muted-foreground">(선택)</span>
                  </label>
                  <NumberInput
                    id="asset-principal-amount"
                    size="md"
                    placeholder="비워두면 미입력"
                    suffix="원"
                    value={principalInput}
                    onValueChange={(next) => {
                      setPrincipalInput(next);
                      setErrorMessage(null);
                    }}
                  />
                </div>
                {previewReturn ? (
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-muted/40 px-3 py-list-y text-xs tabular-nums">
                    <span className="text-muted-foreground">평가손익(수익률)</span>
                    <strong className={cn('text-sm font-extrabold', previewReturn.profit > 0 ? 'text-income' : previewReturn.profit < 0 ? 'text-expense' : 'text-muted-foreground')}>
                      {formatSignedWon(previewReturn.profit)}
                      {previewReturn.ratePct !== null ? ` (${formatAssetReturnRate(previewReturn.ratePct)})` : ''}
                    </strong>
                  </div>
                ) : null}
              </div>
            ) : null}

            {errorMessage ? (
              <p role="alert" className="text-xs font-medium text-destructive">
                {errorMessage}
              </p>
            ) : null}
          </ResponsiveOverlayBody>

          {onEditInfo || asset.canEdit ? (
            <ResponsiveOverlayFooter>
              {onEditInfo ? (
                <Button type="button" variant="outline" onClick={onEditInfo} className="w-full gap-1 sm:mr-auto sm:w-auto">
                  <Pencil aria-hidden="true" className="size-3.5" />
                  <span>정보 수정</span>
                </Button>
              ) : null}
              {asset.canEdit ? (
                <>
                  {hasChanges ? (
                    <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={isSaving} className="w-full sm:w-auto">
                      취소
                    </Button>
                  ) : null}
                  <Button type="submit" variant="primary" disabled={isSaving || !hasChanges} className="w-full sm:w-auto">
                    {isSaving ? '저장 중…' : '저장'}
                  </Button>
                </>
              ) : null}
            </ResponsiveOverlayFooter>
          ) : null}
        </form>
      </ResponsiveOverlayContent>
    </ResponsiveOverlay>
  );
};

export const LivingBudgetDiffDialog = ({
  open,
  onOpenChange,
  livingAssets,
  livingBudgetBaseline,
  currentMonthLabel
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  livingAssets: AssetOverviewItemDto[];
  livingBudgetBaseline: number;
  currentMonthLabel: string;
}) => {
  const livingCurrentTotal = livingAssets.reduce((sum, item) => sum + (getAssetCurrentValuation(item) ?? 0), 0);
  const livingIds = new Set(livingAssets.map((item) => item.id));
  const totals = livingAssets.map((item) => getAssetExpectedTotals(item, livingIds));
  const livingInflowTotal = totals.reduce((sum, item) => sum + item.inflow, 0);
  const livingOutflowTotal = totals.reduce((sum, item) => sum + item.outflow, 0);
  const livingProjectedTotal = livingCurrentTotal + livingInflowTotal - livingOutflowTotal;
  const diff = livingProjectedTotal - livingBudgetBaseline;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>생활비 예상 잔액 대조 내역</DialogTitle>
          <DialogDescription>생활 자금 계좌·현금의 예상 잔액 합계와 {currentMonthLabel} 남은 예산을 비교한 내역이에요.</DialogDescription>
        </DialogHeader>

        <DialogBody className="flex flex-col gap-3.5 py-3">
          <div className="flex items-center justify-between gap-2 rounded-xl bg-muted/45 px-3.5 py-2.5 text-xs tabular-nums">
            <span className="font-semibold text-muted-foreground">예산 대비 차액</span>
            <strong className={cn('text-base font-extrabold', diff > 0 ? 'text-positive' : diff < 0 ? 'text-warning' : 'text-foreground')}>{formatSignedWon(diff)}</strong>
          </div>

          <div className="flex flex-col gap-2 rounded-xl border border-border bg-card p-3.5 text-xs tabular-nums">
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">생활 자금 현재 잔액</span>
              <span className="font-semibold text-foreground">{formatWon(livingCurrentTotal)}</span>
            </div>
            <div className="flex items-center justify-between gap-2 text-income">
              <span>+ 입금 예정 · 받을 돈</span>
              <span className="font-semibold">{formatSignedWon(livingInflowTotal)}</span>
            </div>
            <div className="flex items-center justify-between gap-2 text-expense">
              <span>− 출금 예정</span>
              <span className="font-semibold">{formatSignedWon(-livingOutflowTotal)}</span>
            </div>
            <div className="mt-0.5 flex items-center justify-between gap-2 border-t border-border pt-2 font-bold text-foreground">
              <span>생활비 예상 잔액</span>
              <span className="text-primary">{formatWon(livingProjectedTotal)}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">{currentMonthLabel} 남은 예산 합계</span>
              <span className="font-semibold text-foreground">{formatWon(livingBudgetBaseline)}</span>
            </div>
          </div>

          <NoticeBox variant="warning">
            <p className="text-xs leading-relaxed text-foreground break-keep">차액은 초기 잔액·미등록 거래·이월 잔여 등에서 발생할 수 있어요. 실제 잔액이 다르면 각 계좌를 눌러 맞출 수 있어요.</p>
          </NoticeBox>
        </DialogBody>

        <DialogFooter>
          <Button type="button" variant="primary" onClick={() => onOpenChange(false)}>
            확인
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
