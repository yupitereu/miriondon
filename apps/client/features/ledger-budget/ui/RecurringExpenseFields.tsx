'use client';

import { CARD_DISCOUNT_PERFORMANCE_RULES, CARD_DISCOUNT_PERFORMANCE_RULE_OPTIONS, type CardDiscountPerformanceRule } from '@repo/domain';
import { Button, Checkbox, Input, NumberInput, Popover, PopoverContent, PopoverTrigger, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, cn } from '@repo/ui-core';
import { CircleHelp, Plus, X } from 'lucide-react';
import type { Dispatch, SetStateAction } from 'react';

import { getCategoryColorValue } from '../model/category-budget';
import type { ExpenseMethodKind, resolveExpenseTaxMeta } from '../model/expense-tax';
import { DAY_OF_MONTH_OPTIONS, HOLIDAY_ADJUSTMENT_OPTIONS, type HolidayAdjustment, type RecurringRuleFormState } from '../model/recurring-rule';

import { CategoryIconChip } from './CategoryIconChip';
import { ExpenseTaxSection } from './ExpenseTaxSection';

import { FundingAccountSelect, MemberSelect, PaymentMethodSelect, type MemberTaxProfile, type PaymentMethodSelectOption } from '@/entities/ledger';
import { formatWon } from '@/shared/lib';
import type { LedgerSettingsResponseDto } from '@/shared/types';

type OwnerOption = { id: string };
type CategoryOption = LedgerSettingsResponseDto['categories'][number];
type AssetOption = LedgerSettingsResponseDto['assets'][number];
type CardOption = LedgerSettingsResponseDto['cards'][number];

/** 고정 지출 추가/수정 모달의 기본 정보·결제 수단·할인/포인트·세무 입력 섹션. */
export const RecurringExpenseFields = ({
  ledgerId,
  form,
  setForm,
  owners,
  ownerNameMap,
  activeCategories,
  activeCards,
  activeBankAccounts,
  activeCashAssets,
  allCards,
  allAssets,
  isCardPayment,
  hasCardPerformanceCondition,
  discountVisible,
  pointsVisible,
  onExpandDiscount,
  onCollapseDiscount,
  onExpandPoints,
  onCollapsePoints,
  taxEnabled,
  expenseOwnerTaxProfile,
  expenseMethodKind,
  expenseTaxMeta,
  invalid,
  clearInvalid
}: {
  ledgerId: string;
  form: RecurringRuleFormState;
  setForm: Dispatch<SetStateAction<RecurringRuleFormState>>;
  owners: OwnerOption[];
  ownerNameMap: Map<string, string>;
  activeCategories: CategoryOption[];
  activeCards: CardOption[];
  activeBankAccounts: AssetOption[];
  activeCashAssets: AssetOption[];
  allCards: CardOption[];
  allAssets: AssetOption[];
  isCardPayment: boolean;
  hasCardPerformanceCondition: boolean;
  discountVisible: boolean;
  pointsVisible: boolean;
  onExpandDiscount: () => void;
  onCollapseDiscount: () => void;
  onExpandPoints: () => void;
  onCollapsePoints: () => void;
  taxEnabled: boolean;
  expenseOwnerTaxProfile: MemberTaxProfile | undefined;
  expenseMethodKind: ExpenseMethodKind;
  expenseTaxMeta: ReturnType<typeof resolveExpenseTaxMeta>;
  invalid: string[];
  clearInvalid: (field: string) => void;
}) => (
  <>
    <section className="flex min-w-0 flex-col gap-3">
      <h3 className="text-sm font-bold text-foreground">지출 정보</h3>
      <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-1.5 min-[360px]:col-span-2">
          <label htmlFor="recurring-payer" className="text-xs font-semibold text-foreground">
            사용처
          </label>
          <Input
            id="recurring-payer"
            maxLength={50}
            value={form.payer}
            placeholder="예: KT, 관리사무소"
            invalid={invalid.includes('payer')}
            onChange={(event) => {
              setForm((prev) => ({ ...prev, payer: event.target.value }));
              clearInvalid('payer');
            }}
          />
        </div>

        <div className="flex min-w-0 flex-col gap-1.5 min-[360px]:col-span-2">
          <label htmlFor="recurring-title" className="text-xs font-semibold text-foreground">
            상세내역 <span className="text-[11px] font-normal text-muted-foreground">(선택)</span>
          </label>
          <Input
            id="recurring-title"
            maxLength={80}
            value={form.title}
            placeholder="예: 월세 · 관리비, 통신비"
            onChange={(event) => {
              setForm((prev) => ({ ...prev, title: event.target.value }));
            }}
          />
        </div>

        <div className="flex min-w-0 flex-col gap-1.5">
          <label htmlFor="recurring-day" className="text-xs font-semibold text-foreground">
            매월 예정일
          </label>
          <Select
            value={form.day !== null ? String(form.day) : ''}
            onValueChange={(value) => {
              setForm((prev) => ({ ...prev, day: Number(value) }));
              clearInvalid('day');
            }}
          >
            <SelectTrigger id="recurring-day" invalid={invalid.includes('day')} className="w-full min-w-0">
              <SelectValue placeholder="예정일 선택" />
            </SelectTrigger>
            <SelectContent>
              {DAY_OF_MONTH_OPTIONS.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex min-w-0 flex-col gap-1.5">
          <label htmlFor="recurring-holiday-adjustment" className="text-xs font-semibold text-foreground">
            주말·공휴일 조정
          </label>
          <Select value={form.holidayAdjustment} onValueChange={(value) => setForm((prev) => ({ ...prev, holidayAdjustment: value as HolidayAdjustment }))}>
            <SelectTrigger id="recurring-holiday-adjustment" className="w-full min-w-0">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {HOLIDAY_ADJUSTMENT_OPTIONS.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {owners.length > 1 ? (
          <div className="flex min-w-0 flex-col gap-1.5 min-[360px]:col-span-2">
            <label className="text-xs font-semibold text-foreground">실사용자</label>
            <MemberSelect ledgerId={ledgerId} label="실사용자" value={form.ownerMemberId} options={owners} onChange={(value) => setForm((prev) => ({ ...prev, ownerMemberId: value }))} />
          </div>
        ) : null}
      </div>
    </section>

    <section className="flex flex-col gap-3 border-t border-border pt-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-foreground">결제 정보</h3>
        {!discountVisible || !pointsVisible ? (
          <div className="flex shrink-0 items-center gap-1">
            {!discountVisible ? (
              <button
                type="button"
                onClick={onExpandDiscount}
                className="inline-flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-semibold text-primary transition-colors hover:bg-primary-tint"
              >
                <Plus aria-hidden="true" className="size-3" />
                <span>할인</span>
              </button>
            ) : null}
            {!pointsVisible ? (
              <button
                type="button"
                onClick={onExpandPoints}
                className="inline-flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-semibold text-primary transition-colors hover:bg-primary-tint"
              >
                <Plus aria-hidden="true" className="size-3" />
                <span>적립</span>
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
      <div className="flex flex-col gap-2.5">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="recurring-payment-method" className="text-xs font-semibold text-foreground">
            결제 수단
          </label>
          <PaymentMethodSelect
            id="recurring-payment-method"
            ledgerId={ledgerId}
            value={form.paymentMethod}
            invalid={invalid.includes('paymentMethod')}
            includeNoneOption
            memberNamesById={ownerNameMap}
            preferredOwnerMemberId={form.ownerMemberId}
            options={[
              ...activeCards.map((card): PaymentMethodSelectOption => ({
                value: `card:${card.id}`,
                label: `${card.name}${card.lastFour ? `(${card.lastFour})` : ''}`,
                ownerMemberId: card.ownerMemberId,
                kind: 'card',
                issuer: card.issuer,
                plateColor: card.plateColor,
                plateOrientation: card.plateOrientation
              })),
              ...activeBankAccounts.map((asset): PaymentMethodSelectOption => ({
                value: `asset:${asset.id}`,
                label: asset.name,
                ownerMemberId: asset.ownerMemberId,
                kind: 'account',
                assetKind: asset.kind
              })),
              ...activeCashAssets.map((asset): PaymentMethodSelectOption => ({
                value: `asset:${asset.id}`,
                label: asset.name,
                ownerMemberId: asset.ownerMemberId,
                kind: 'cash',
                assetKind: asset.kind
              }))
            ]}
            onValueChange={(value) => {
              // 결제 수단을 바꾸면 카드·계좌 소유자를 실사용자로 기본 동기화하고, 카드는 실적 반영 기본값을 켠다.
              const nextOwnerId = value.startsWith('card:')
                ? allCards.find((card) => card.id === value.slice('card:'.length))?.ownerMemberId
                : value.startsWith('asset:')
                  ? allAssets.find((asset) => asset.id === value.slice('asset:'.length))?.ownerMemberId
                  : undefined;
              setForm((prev) => ({
                ...prev,
                paymentMethod: value,
                fundingAssetId: null,
                ownerMemberId: nextOwnerId ?? prev.ownerMemberId,
                performanceIncluded: value.startsWith('card:'),
                discountPerformanceRule: null,
                expenseDetails: value.startsWith('card:') && prev.expenseDetails?.cashReceiptType ? { ...prev.expenseDetails, cashReceiptType: undefined } : prev.expenseDetails
              }));
              clearInvalid('paymentMethod');
              clearInvalid('discountPerformanceRule');
            }}
          />
        </div>

        {isCardPayment && hasCardPerformanceCondition
          ? (() => {
              const selectedCardExclusionText = allCards.find((card) => card.id === form.paymentMethod.slice('card:'.length))?.exclusionText?.trim();
              return (
                <div className="flex min-w-0 items-center gap-1">
                  <Checkbox
                    wrapperClassName="min-h-8"
                    label={<span className="text-xs font-semibold text-foreground">카드 이용 실적에 반영</span>}
                    checked={form.performanceIncluded}
                    onCheckedChange={(checked) => {
                      const nextIncluded = checked === true;
                      setForm((prev) => ({
                        ...prev,
                        performanceIncluded: nextIncluded,
                        discountPerformanceRule: nextIncluded && prev.discountPerformanceRule !== CARD_DISCOUNT_PERFORMANCE_RULES.EXCLUDED ? prev.discountPerformanceRule : null
                      }));
                      if (!nextIncluded) clearInvalid('discountPerformanceRule');
                    }}
                  />
                  <Popover>
                    <PopoverTrigger asChild>
                      <button
                        type="button"
                        aria-label="카드 실적 제외 조건 안내"
                        className="inline-flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                      >
                        <CircleHelp aria-hidden="true" className="size-3.5" />
                      </button>
                    </PopoverTrigger>
                    <PopoverContent align="start" className="z-[60] w-72 max-w-[calc(100vw-2rem)] p-3 text-xs">
                      <p className="mb-1.5 font-bold text-foreground">카드 실적 제외 조건</p>
                      {selectedCardExclusionText ? (
                        <p className="whitespace-pre-wrap text-[11px] leading-relaxed text-muted-foreground">{selectedCardExclusionText}</p>
                      ) : (
                        <p className="text-[11px] leading-relaxed text-muted-foreground">등록된 제외 조건 정보가 없어요. 카드사 안내를 확인해 주세요.</p>
                      )}
                    </PopoverContent>
                  </Popover>
                </div>
              );
            })()
          : null}

        {expenseMethodKind === 'account' ? (
          <FundingAccountSelect
            ledgerId={ledgerId}
            memberNamesById={ownerNameMap}
            preferredOwnerMemberId={form.ownerMemberId}
            recurring
            accounts={activeBankAccounts}
            paymentAssetId={form.paymentMethod.slice('asset:'.length)}
            fundingAssetId={form.fundingAssetId}
            onChange={(fundingAssetId) => setForm((prev) => ({ ...prev, fundingAssetId }))}
          />
        ) : null}
        <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-1.5">
            <label className="flex min-h-5 items-center text-xs font-semibold text-foreground">분류</label>
            <Select
              value={form.categoryId}
              onValueChange={(value) => {
                setForm((prev) => ({ ...prev, categoryId: value }));
                clearInvalid('categoryId');
              }}
            >
              <SelectTrigger invalid={invalid.includes('categoryId')} className="w-full min-w-0">
                <SelectValue placeholder="분류 선택" />
              </SelectTrigger>
              <SelectContent>
                {activeCategories.map((category) => (
                  <SelectItem key={category.id} value={category.id}>
                    <span className="inline-flex items-center gap-1.5">
                      <CategoryIconChip name={category.name} iconKey={category.iconKey} color={getCategoryColorValue(category.color)} />
                      <span>{category.name}</span>
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex min-w-0 flex-col gap-1.5">
            <label htmlFor="recurring-amount" className="flex min-h-5 items-center text-xs font-semibold text-foreground">
              {discountVisible ? '결제 금액 (할인 전)' : '결제 금액'}
            </label>
            <NumberInput
              id="recurring-amount"
              value={form.amount}
              placeholder="금액 입력 (선택)"
              suffix="원"
              allowNegative={false}
              invalid={invalid.includes('amount')}
              onValueChange={(value) => {
                setForm((prev) => ({ ...prev, amount: value }));
                clearInvalid('amount');
              }}
            />
          </div>
        </div>

        {discountVisible || pointsVisible ? (
          <div className="flex flex-col gap-3 rounded-lg bg-muted/50 p-3">
            {discountVisible ? (
              <div className="flex min-w-0 flex-col gap-1.5">
                <div className="flex min-h-5 items-center gap-1">
                  <label htmlFor="recurring-discount" className="text-xs font-semibold text-foreground whitespace-nowrap">
                    할인 금액
                  </label>
                  <Popover>
                    <PopoverTrigger asChild>
                      <button
                        type="button"
                        aria-label="할인 금액 안내"
                        className="inline-flex size-5 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                      >
                        <CircleHelp aria-hidden="true" className="size-3.5" />
                      </button>
                    </PopoverTrigger>
                    <PopoverContent align="start" className="z-[60] w-80 max-w-[calc(100vw-2rem)] space-y-2 p-3 text-xs leading-relaxed text-muted-foreground break-keep">
                      <p className="font-bold text-foreground">할인 금액은 어떻게 입력하나요?</p>
                      <p>카드 승인 후 청구할인이나 포인트 사용으로 줄어든 금액을 원 단위로 입력해 주세요.</p>
                    </PopoverContent>
                  </Popover>
                </div>
                <div className={cn('grid min-w-0 items-center gap-3', isCardPayment && hasCardPerformanceCondition && form.performanceIncluded ? 'grid-cols-2' : 'grid-cols-[minmax(0,1fr)_auto]')}>
                  <NumberInput
                    id="recurring-discount"
                    value={form.discountAmount}
                    placeholder="0"
                    suffix="원"
                    allowNegative={false}
                    invalid={invalid.includes('discountAmount')}
                    onValueChange={(value) => {
                      setForm((prev) => ({
                        ...prev,
                        discountAmount: value,
                        discountPerformanceRule: (value ?? 0) > 0 ? prev.discountPerformanceRule : null
                      }));
                      clearInvalid('discountAmount');
                      if ((value ?? 0) <= 0) clearInvalid('discountPerformanceRule');
                    }}
                  />
                  <div className="flex min-w-0 items-center gap-1.5">
                    {isCardPayment && hasCardPerformanceCondition && form.performanceIncluded ? (
                      <Select
                        value={form.discountPerformanceRule === CARD_DISCOUNT_PERFORMANCE_RULES.EXCLUDED ? '' : (form.discountPerformanceRule ?? '')}
                        onValueChange={(value) => {
                          setForm((prev) => ({ ...prev, discountPerformanceRule: value as CardDiscountPerformanceRule }));
                          clearInvalid('discountPerformanceRule');
                        }}
                      >
                        <SelectTrigger id="recurring-discount-performance-rule" aria-label="할인 거래 실적 반영 기준" invalid={invalid.includes('discountPerformanceRule')}>
                          <SelectValue placeholder="실적 반영 기준" />
                        </SelectTrigger>
                        <SelectContent>
                          {CARD_DISCOUNT_PERFORMANCE_RULE_OPTIONS.filter((option) => option.value !== CARD_DISCOUNT_PERFORMANCE_RULES.EXCLUDED).map((option) => (
                            <SelectItem key={option.value} value={option.value}>
                              {option.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    ) : null}
                    <Button type="button" size="icon-xxs" variant="ghost" aria-label="할인 닫기" onClick={onCollapseDiscount} className="shrink-0 text-muted-foreground hover:text-destructive">
                      <X aria-hidden="true" className="size-3" />
                    </Button>
                  </div>
                </div>
              </div>
            ) : null}

            {pointsVisible ? (
              <div className="flex min-w-0 flex-col gap-1.5">
                <label htmlFor="recurring-points" className="text-xs font-semibold text-foreground">
                  포인트 적립
                </label>
                <div className="flex min-w-0 items-center gap-1.5">
                  <div className="min-w-0 flex-1">
                    <NumberInput
                      id="recurring-points"
                      value={form.cardPoints}
                      placeholder="0"
                      suffix="P"
                      allowNegative={false}
                      invalid={invalid.includes('cardPoints')}
                      onValueChange={(value) => {
                        setForm((prev) => ({ ...prev, cardPoints: value }));
                        clearInvalid('cardPoints');
                      }}
                    />
                  </div>
                  <Button type="button" size="icon-xxs" variant="ghost" aria-label="포인트 적립 닫기" onClick={onCollapsePoints} className="shrink-0 text-muted-foreground hover:text-destructive">
                    <X aria-hidden="true" className="size-3" />
                  </Button>
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        {discountVisible && (form.discountAmount ?? 0) > 0 && form.amount !== null && form.amount > 0 ? (
          <div className="flex items-center justify-between rounded-lg border border-expense/20 bg-expense-tint px-3.5 py-2.5">
            <span className="text-xs font-semibold text-foreground">실결제 금액</span>
            <span className="text-base font-extrabold text-expense tabular-nums">{formatWon(Math.max(0, form.amount - (form.discountAmount ?? 0)))}</span>
          </div>
        ) : null}
      </div>
    </section>

    <ExpenseTaxSection
      taxEnabled={taxEnabled}
      ownerTaxProfile={expenseOwnerTaxProfile}
      methodKind={expenseMethodKind}
      taxInfo={form.expenseDetails}
      businessIdInvalid={expenseTaxMeta.businessIdInvalid && invalid.includes('expenseBusinessId')}
      inputVatInvalid={expenseTaxMeta.inputVatInvalid && invalid.includes('expenseInputVat')}
      onTaxInfoChange={(next) => {
        setForm((prev) => ({ ...prev, expenseDetails: next }));
        clearInvalid('expenseBusinessId');
        clearInvalid('expenseInputVat');
      }}
    />
  </>
);
