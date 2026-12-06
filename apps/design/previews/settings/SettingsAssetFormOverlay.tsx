'use client';

import {
  ResponsiveOverlay,
  ResponsiveOverlayBody,
  ResponsiveOverlayContent,
  ResponsiveOverlayDescription,
  ResponsiveOverlayFooter,
  ResponsiveOverlayHeader,
  ResponsiveOverlayTitle
} from '@repo/ui-composition';
import { Badge, Button, Checkbox, Input, NumberInput, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, cn } from '@repo/ui-core';
import { useState, type ReactNode, type SubmitEvent } from 'react';

import { ASSET_GROUP_ORDER, getCounterpartyRoleLabel, type AssetGroupKey, type AssetMarketQuote } from '@/previews/assets/assets-model';
import { ASSET_SUBTYPE_OPTIONS, CASH_CURRENCY_OPTIONS, FX_CURRENCY_OPTIONS, GOLD_UNIT_OPTIONS, getReferenceRateForUnit, type LedgerAssetRecord } from '@/previews/settings/settings-model';
import { AiChatEntryPrompt } from '@/shared/AiChatEntryPrompt';
import { MarketQuoteValuationFields, calculateQuoteValuation } from '@/shared/MarketQuoteValuationFields';
import { showValidationAlert } from '@/shared/design-validation';

const DEFAULT_QUOTE_RATE_UPDATED_AT = '11.04 09:00';

export type SettingsAssetSavePayload = {
  id: string | null;
  name: string;
  institution: string;
  group: AssetGroupKey;
  typeLabel: string;
  currency?: string;
  owner: string;
  includeInLivingBudget: boolean;
  currentBalance: number;
  counterparty?: string;
  memo?: string;
  marketQuote?: AssetMarketQuote;
};

type AssetFormState = {
  name: string;
  institution: string;
  group: AssetGroupKey;
  typeLabel: string;
  owner: string;
  includeInLivingBudget: boolean;
  counterparty: string;
  memo: string;
  currentBalance: number | null;
  unitLabel: string;
  quantityText: string;
};

const getNamePlaceholder = (group: AssetGroupKey, typeLabel: string): string => {
  if (group === 'debt') return '예: 전세자금 대출, 학자금 대출';
  if (group === 'loan-deposit') return '예: 신혼집 전세 보증금';
  if (group === 'savings-invest') return '예: S&P500 ETF, 우리 자유적금';
  if (typeLabel === '현금') return '예: 영수 현금, 여행용 USD 현금';
  return '예: 우리 생활비 통장';
};

const getMemoPlaceholder = (group: AssetGroupKey): string => {
  if (group === 'debt') return '예: 매월 1일 이자 출금, 만기 2028.05';
  if (group === 'loan-deposit') return '예: 만기 2027.10, 전세대출 연계';
  return '예: 카드 대금 결제용, 급여 입금, 비상금 통장';
};

const getInitialBalanceLabel = (group: AssetGroupKey): string => {
  if (group === 'debt') return '초기 남은 원금';
  if (group === 'cash-liquid') return '초기 잔액';
  return '초기 평가액';
};

const createInitialFormState = (editingAsset: LedgerAssetRecord | null, owners: readonly string[]): AssetFormState => {
  if (!editingAsset) {
    return {
      name: '',
      institution: '',
      group: 'cash-liquid',
      typeLabel: ASSET_SUBTYPE_OPTIONS['cash-liquid'][0] ?? '일반계좌',
      owner: owners[0] ?? '영수',
      includeInLivingBudget: true,
      counterparty: '',
      memo: '',
      currentBalance: 0,
      unitLabel: 'KRW',
      quantityText: ''
    };
  }

  return {
    name: editingAsset.name,
    institution: editingAsset.institution,
    group: editingAsset.group,
    typeLabel: editingAsset.typeLabel,
    owner: editingAsset.owner,
    includeInLivingBudget: editingAsset.includeInLivingBudget,
    counterparty: editingAsset.counterparty ?? '',
    memo: editingAsset.memo ?? '',
    currentBalance: editingAsset.currentBalance,
    unitLabel: editingAsset.marketQuote?.unitLabel ?? editingAsset.currency ?? (editingAsset.typeLabel.startsWith('금 ') ? '돈' : editingAsset.typeLabel === '현금' ? 'KRW' : 'USD'),
    quantityText: editingAsset.marketQuote ? String(editingAsset.marketQuote.quantity) : ''
  };
};

type SettingsAssetFormOverlayProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingAsset: LedgerAssetRecord | null;
  owners: readonly string[];
  hasConnections: boolean;
  onSave: (payload: SettingsAssetSavePayload) => void;
  onToggleStatus?: () => void;
  onDelete?: () => void;
  draftAsset?: LedgerAssetRecord;
  initialReviewFields?: readonly ('name' | 'balance')[];
  reviewContent?: ReactNode;
  duplicateReview?: { decision: '' | 'exclude' | 'include'; onExclude: () => void };
};

export const SettingsAssetFormOverlay = ({
  open,
  onOpenChange,
  editingAsset,
  owners,
  hasConnections,
  onSave,
  onToggleStatus,
  onDelete,
  draftAsset,
  initialReviewFields = [],
  reviewContent,
  duplicateReview
}: SettingsAssetFormOverlayProps) => {
  const [form, setForm] = useState<AssetFormState>(() => {
    const initial = createInitialFormState(editingAsset ?? draftAsset ?? null, owners);
    return initialReviewFields.includes('balance') ? { ...initial, currentBalance: null } : initial;
  });
  const [invalidFields, setInvalidFields] = useState<Set<string>>(() => new Set(initialReviewFields));
  const [baselineSession, setBaselineSession] = useState<{ key: string; json: string } | null>(null);
  const sessionKey = open ? (editingAsset?.id ?? 'new') : null;
  if (sessionKey && baselineSession?.key !== sessionKey) {
    setBaselineSession({ key: sessionKey, json: JSON.stringify(form) });
  } else if (!sessionKey && baselineSession !== null) {
    setBaselineSession(null);
  }
  const isDirty = Boolean(baselineSession && JSON.stringify(form) !== baselineSession.json);

  const isEdit = Boolean(editingAsset);
  const isInactive = Boolean(editingAsset?.inactive);
  const isDebt = form.group === 'debt';
  const isCounterpartyGroup = form.group === 'loan-deposit' || isDebt;
  const isCash = form.typeLabel === '현금';
  const isFxAccount = form.typeLabel === '외화 계좌';
  const isFx = isFxAccount || (isCash && form.unitLabel !== 'KRW');
  const isGold = form.typeLabel === '금 통장' || form.typeLabel === '금 실물';
  const isQuoteAsset = isFx || isGold;
  const showInstitution = !isCounterpartyGroup && !isCash && form.typeLabel !== '금 실물' && form.typeLabel !== '부동산';
  const showCurrencySelect = isCash || isFxAccount;
  const showGoldUnitSelect = isGold;
  const isKrwCashOrAccount = form.group === 'cash-liquid' && (!isCash || form.unitLabel === 'KRW');

  const isGroupLocked = isEdit && (hasConnections || editingAsset?.group === 'debt');
  const isTypeLocked = isEdit && hasConnections;
  const isCurrencyLocked = isEdit && Boolean(editingAsset?.currency || editingAsset?.marketQuote?.assetKind === 'fx');
  const isGoldUnitLocked = isEdit && editingAsset?.marketQuote?.assetKind === 'gold';

  const existingMatchingQuote = editingAsset?.marketQuote && editingAsset.marketQuote.assetKind === (isFx ? 'fx' : 'gold') ? editingAsset.marketQuote : null;
  const needsQuoteQuantity = isQuoteAsset && !existingMatchingQuote;

  const clearInvalid = (key: string) => {
    setInvalidFields((prev) => {
      if (!prev.has(key)) return prev;
      const next = new Set(prev);
      next.delete(key);
      return next;
    });
  };

  const handleSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (duplicateReview?.decision === 'exclude') {
      duplicateReview.onExclude();
      return;
    }

    const errors: string[] = [];
    if (duplicateReview && !duplicateReview.decision) errors.push('중복 자산 여부를 선택해 주세요.');
    const nextInvalid = new Set<string>();
    const trimmedName = form.name.trim();
    const quoteKind: 'fx' | 'gold' = isFx ? 'fx' : 'gold';
    const ratePerUnit = getReferenceRateForUnit(quoteKind, form.unitLabel);
    const quoteValuation = calculateQuoteValuation(form.quantityText, ratePerUnit);

    if (!trimmedName) {
      nextInvalid.add('name');
      errors.push(isDebt ? '부채명을 입력해 주세요.' : '자산명을 입력해 주세요.');
    }

    if (needsQuoteQuantity) {
      if (!quoteValuation.isValid || quoteValuation.computedKrw === null) {
        nextInvalid.add('quantity');
        errors.push(`보유량(${form.unitLabel})을 0 이상 숫자로 입력해 주세요.`);
      }
    } else if (!isEdit && (form.currentBalance == null || !Number.isSafeInteger(form.currentBalance) || form.currentBalance < 0)) {
      nextInvalid.add('balance');
      errors.push(`${getInitialBalanceLabel(form.group)}은 0원 이상의 정수로 입력해 주세요.`);
    }

    if (errors.length > 0) {
      setInvalidFields(nextInvalid);
      void showValidationAlert(errors);
      return;
    }

    const resolvedGroup = isGroupLocked && editingAsset ? editingAsset.group : form.group;
    const resolvedTypeLabel = isTypeLocked && editingAsset ? editingAsset.typeLabel : form.typeLabel;
    const resolvedUnitLabel =
      isCurrencyLocked && editingAsset
        ? (editingAsset.marketQuote?.unitLabel ?? editingAsset.currency ?? form.unitLabel)
        : isGoldUnitLocked && editingAsset?.marketQuote
          ? editingAsset.marketQuote.unitLabel
          : form.unitLabel;

    let nextQuote: AssetMarketQuote | undefined;
    let nextBalance = editingAsset ? editingAsset.currentBalance : (form.currentBalance ?? 0);

    if (isQuoteAsset) {
      if (existingMatchingQuote) {
        nextQuote = existingMatchingQuote;
        nextBalance = editingAsset?.currentBalance ?? nextBalance;
      } else {
        nextQuote = {
          assetKind: quoteKind,
          unitLabel: resolvedUnitLabel,
          quantity: quoteValuation.quantity,
          ratePerUnit,
          rateSource: isFx ? '공통 환율 참고 시세' : '공통 금 참고 시세',
          rateUpdatedAt: DEFAULT_QUOTE_RATE_UPDATED_AT,
          valuationMode: 'reference-rate'
        };
        nextBalance = quoteValuation.computedKrw ?? 0;
      }
    }

    onSave({
      id: editingAsset?.id ?? null,
      name: trimmedName,
      institution: showInstitution ? form.institution.trim() : '',
      group: resolvedGroup,
      typeLabel: resolvedTypeLabel,
      currency: isCash ? resolvedUnitLabel : undefined,
      owner: editingAsset ? editingAsset.owner : form.owner,
      includeInLivingBudget: isKrwCashOrAccount ? form.includeInLivingBudget : false,
      currentBalance: nextBalance,
      counterparty: isCounterpartyGroup ? form.counterparty.trim() || undefined : undefined,
      memo: form.memo.trim() || undefined,
      marketQuote: nextQuote
    });
  };

  const renderCurrencyOrUnitSelect = (mode: 'currency' | 'gold', locked: boolean) => (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs font-semibold text-foreground">{mode === 'currency' ? '통화' : '단위'}</span>
      <Select
        value={form.unitLabel}
        disabled={locked}
        onValueChange={(next) => {
          setInvalidFields(new Set());
          setForm((prev) => ({
            ...prev,
            unitLabel: next,
            includeInLivingBudget: mode === 'currency' && prev.typeLabel === '현금' && next !== 'KRW' ? false : prev.includeInLivingBudget
          }));
        }}
      >
        <SelectTrigger>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {mode === 'currency'
            ? (isCash ? CASH_CURRENCY_OPTIONS : FX_CURRENCY_OPTIONS).map((currency) => (
                <SelectItem key={currency.code} value={currency.code}>
                  {currency.label}
                </SelectItem>
              ))
            : GOLD_UNIT_OPTIONS.map((goldUnit) => (
                <SelectItem key={goldUnit.unit} value={goldUnit.unit}>
                  {goldUnit.label}
                </SelectItem>
              ))}
        </SelectContent>
      </Select>
      {locked ? <p className="text-[11px] text-muted-foreground">{mode === 'currency' ? '등록된 자산의 통화는 바꿀 수 없어요.' : '단위와 보유량 변경은 자산 현황에서 할 수 있어요.'}</p> : null}
    </div>
  );

  const isUnitInRow2 = !isCounterpartyGroup && !showInstitution && (showCurrencySelect || showGoldUnitSelect);
  const isUnitInRow3 = !isUnitInRow2 && (showCurrencySelect || showGoldUnitSelect);
  const nameColSpanClass = !isCounterpartyGroup && !showInstitution && !isUnitInRow2 ? 'sm:col-span-2' : '';

  return (
    <ResponsiveOverlay open={open} onOpenChange={onOpenChange}>
      <ResponsiveOverlayContent>
        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden">
          <ResponsiveOverlayHeader>
            <ResponsiveOverlayTitle>{isEdit ? '자산 정보 수정' : '자산 등록'}</ResponsiveOverlayTitle>
            <ResponsiveOverlayDescription>
              {!isEdit
                ? '새 자산·계좌·부채를 등록해요.'
                : !onToggleStatus && !onDelete
                  ? '자산 정보를 확인하고 수정해요.'
                  : isInactive
                    ? '속성 변경과 재사용·삭제를 관리해요.'
                    : '속성 변경과 사용 중지 여부를 관리해요.'}
            </ResponsiveOverlayDescription>
          </ResponsiveOverlayHeader>

          <ResponsiveOverlayBody sheetClassName="gap-3.5" dialogClassName="gap-3.5 max-h-[min(36rem,calc(100dvh-10rem))]">
            {!isEdit && !draftAsset ? <AiChatEntryPrompt source="asset" isDirty={isDirty} onBeforeNavigate={() => onOpenChange(false)} /> : null}
            {reviewContent}

            {isEdit && isInactive ? (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-muted/35 px-3 py-2.5">
                <div className="min-w-0">
                  <Badge variant="neutral">사용 중지</Badge>
                  <p className="mt-1 text-xs text-muted-foreground break-keep">새 거래 선택에서 제외돼요.</p>
                </div>
                {onToggleStatus ? (
                  <Button type="button" size="sm" variant="outline" className="shrink-0" onClick={onToggleStatus}>
                    다시 사용
                  </Button>
                ) : null}
              </div>
            ) : null}

            {/* 1행: 자산 구분 · 세부 유형 */}
            <div className="flex flex-col gap-1.5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <span className="text-xs font-semibold text-foreground">자산 구분</span>
                  <Select
                    value={form.group}
                    disabled={isGroupLocked}
                    onValueChange={(nextGroup) => {
                      const group = nextGroup as AssetGroupKey;
                      const nextType = ASSET_SUBTYPE_OPTIONS[group][0] ?? '';
                      setInvalidFields(new Set());
                      setForm((prev) => ({
                        ...prev,
                        group,
                        typeLabel: nextType,
                        unitLabel: nextType.startsWith('금 ') ? '돈' : nextType === '현금' ? 'KRW' : 'USD',
                        includeInLivingBudget: group === 'cash-liquid' ? prev.includeInLivingBudget : false
                      }));
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {ASSET_GROUP_ORDER.map((meta) => (
                        <SelectItem key={meta.key} value={meta.key} disabled={isEdit && editingAsset?.group !== 'debt' && meta.key === 'debt'}>
                          {meta.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="flex flex-col gap-1.5">
                  <span className="text-xs font-semibold text-foreground">세부 유형</span>
                  <Select
                    value={form.typeLabel}
                    disabled={isTypeLocked}
                    onValueChange={(nextType) => {
                      setInvalidFields(new Set());
                      setForm((prev) => {
                        const nextUnit = nextType.startsWith('금 ') ? '돈' : nextType === '현금' ? 'KRW' : nextType === '외화 계좌' ? 'USD' : prev.unitLabel;
                        return {
                          ...prev,
                          typeLabel: nextType,
                          unitLabel: nextUnit,
                          includeInLivingBudget: prev.group === 'cash-liquid' && (nextType !== '현금' || nextUnit === 'KRW') ? prev.includeInLivingBudget : false
                        };
                      });
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {ASSET_SUBTYPE_OPTIONS[form.group].map((option) => (
                        <SelectItem key={option} value={option}>
                          {option}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              {isEdit && hasConnections ? (
                <p className="text-[11px] text-muted-foreground">카드·고정 거래에 연결된 계좌는 구분과 유형을 바꿀 수 없어요.</p>
              ) : isEdit && editingAsset?.group === 'debt' ? (
                <p className="text-[11px] text-muted-foreground">등록된 부채는 다른 자산 구분으로 바꿀 수 없어요.</p>
              ) : null}
            </div>

            {/* 2행: 자산명(부채명) · 금융기관 / 채무자·채권자 / 통화·단위 */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className={cn('flex flex-col gap-1.5', nameColSpanClass)}>
                <label htmlFor="asset-form-name" className="text-xs font-semibold text-foreground">
                  {isDebt ? '부채명' : '자산명'}
                </label>
                <Input
                  id="asset-form-name"
                  maxLength={40}
                  placeholder={getNamePlaceholder(form.group, form.typeLabel)}
                  value={form.name}
                  invalid={invalidFields.has('name')}
                  onChange={(event) => {
                    setForm((prev) => ({ ...prev, name: event.target.value }));
                    clearInvalid('name');
                  }}
                />
              </div>

              {isCounterpartyGroup ? (
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="asset-form-counterparty" className="text-xs font-semibold text-foreground">
                    {getCounterpartyRoleLabel(form.group)} (사람 또는 기관)
                  </label>
                  <Input
                    id="asset-form-counterparty"
                    maxLength={30}
                    placeholder={form.group === 'loan-deposit' ? '예: 임대인 김OO, 광수(미참여)' : '예: 카카오뱅크, 세입자 김OO'}
                    value={form.counterparty}
                    onChange={(event) => setForm((prev) => ({ ...prev, counterparty: event.target.value }))}
                  />
                </div>
              ) : showInstitution ? (
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="asset-form-inst" className="text-xs font-semibold text-foreground">
                    금융기관(선택)
                  </label>
                  <Input
                    id="asset-form-inst"
                    maxLength={30}
                    placeholder="예: 우리은행"
                    value={form.institution}
                    onChange={(event) => setForm((prev) => ({ ...prev, institution: event.target.value }))}
                  />
                </div>
              ) : isUnitInRow2 ? (
                showCurrencySelect ? (
                  renderCurrencyOrUnitSelect('currency', isCurrencyLocked)
                ) : (
                  renderCurrencyOrUnitSelect('gold', isGoldUnitLocked)
                )
              ) : null}
            </div>

            {/* 3행: 외화 계좌·금 통장의 통화/단위 또는 일반 자산 초기 금액 */}
            {isUnitInRow3 ? (showCurrencySelect ? renderCurrencyOrUnitSelect('currency', isCurrencyLocked) : renderCurrencyOrUnitSelect('gold', isGoldUnitLocked)) : null}

            {!isEdit && !isQuoteAsset ? (
              <div className="flex flex-col gap-1.5">
                <label htmlFor="asset-form-balance" className="text-xs font-semibold text-foreground">
                  {getInitialBalanceLabel(form.group)}
                </label>
                <NumberInput
                  id="asset-form-balance"
                  suffix="원"
                  value={form.currentBalance}
                  invalid={invalidFields.has('balance')}
                  onValueChange={(next) => {
                    setForm((prev) => ({ ...prev, currentBalance: next }));
                    clearInvalid('balance');
                  }}
                />
              </div>
            ) : null}

            {needsQuoteQuantity
              ? (() => {
                  const quoteKind: 'fx' | 'gold' = isFx ? 'fx' : 'gold';
                  const ratePerUnit = getReferenceRateForUnit(quoteKind, form.unitLabel);
                  return (
                    <div className="rounded-xl border border-border bg-muted/20 p-3">
                      <MarketQuoteValuationFields
                        assetKind={quoteKind}
                        unitLabel={form.unitLabel}
                        ratePerUnit={ratePerUnit}
                        rateUpdatedAt={DEFAULT_QUOTE_RATE_UPDATED_AT}
                        inputId="asset-form-quantity"
                        quantityText={form.quantityText}
                        invalid={invalidFields.has('quantity')}
                        onQuantityTextChange={(next) => {
                          setForm((prev) => ({ ...prev, quantityText: next }));
                          clearInvalid('quantity');
                        }}
                      />
                    </div>
                  );
                })()
              : null}

            {/* 4행: 용도 · 메모 */}
            <div className="flex flex-col gap-1.5">
              <label htmlFor="asset-form-memo" className="text-xs font-semibold text-foreground">
                용도 · 메모 (선택)
              </label>
              <Input
                id="asset-form-memo"
                maxLength={60}
                placeholder={getMemoPlaceholder(form.group)}
                value={form.memo}
                onChange={(event) => setForm((prev) => ({ ...prev, memo: event.target.value }))}
              />
            </div>

            {/* 5행: 소유자 (ASSET-01 명세: 입력 항목 맨 아래 배치) */}
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold text-foreground">소유자</span>
              <Select value={form.owner} disabled={isEdit} onValueChange={(nextOwner) => setForm((prev) => ({ ...prev, owner: nextOwner }))}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {owners.map((memberName) => (
                    <SelectItem key={memberName} value={memberName}>
                      {memberName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {isEdit ? <p className="text-[11px] text-muted-foreground">등록된 자산의 소유자는 바꿀 수 없어요.</p> : null}
            </div>

            {isKrwCashOrAccount ? (
              <Checkbox label="생활비로 사용" checked={form.includeInLivingBudget} onCheckedChange={(checked) => setForm((prev) => ({ ...prev, includeInLivingBudget: checked === true }))} />
            ) : null}
          </ResponsiveOverlayBody>

          <ResponsiveOverlayFooter sheetClassName="flex-wrap gap-2">
            {isEdit ? (
              isInactive && onDelete ? (
                <Button type="button" variant="ghost" className="mr-auto text-destructive hover:bg-destructive-tint hover:text-destructive" onClick={onDelete}>
                  삭제
                </Button>
              ) : !isInactive && onToggleStatus ? (
                <Button type="button" variant="ghost" className="mr-auto text-destructive hover:bg-destructive-tint hover:text-destructive" onClick={onToggleStatus}>
                  사용 중지
                </Button>
              ) : null
            ) : null}
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              취소
            </Button>
            <Button type="submit" variant="primary">
              저장
            </Button>
          </ResponsiveOverlayFooter>
        </form>
      </ResponsiveOverlayContent>
    </ResponsiveOverlay>
  );
};
