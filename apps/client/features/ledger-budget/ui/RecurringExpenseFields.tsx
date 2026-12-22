'use client';

import { CARD_DISCOUNT_PERFORMANCE_RULES, CARD_DISCOUNT_PERFORMANCE_RULE_OPTIONS, type CardDiscountPerformanceRule } from '@repo/domain';
import { PeriodPicker } from '@repo/ui-composition';
import { Card, Checkbox, Input, NumberInput, Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue, cn } from '@repo/ui-core';
import { Plus, X } from 'lucide-react';
import type { Dispatch, SetStateAction } from 'react';

import { getCategoryChipToneClass, getCategoryColorValue } from '../model/category-budget';
import type { ExpenseMethodKind, resolveExpenseTaxMeta } from '../model/expense-tax';
import { DAY_OF_MONTH_OPTIONS, type RecurringRuleFormState } from '../model/recurring-rule';

import { ExpenseTaxSection } from './ExpenseTaxSection';

import { CategoryIcon, FundingAccountSelect, MemberSelect, type CategoryIconKey, type MemberTaxProfile } from '@/entities/ledger';
import type { LedgerSettingsResponseDto } from '@/shared/types';

type OwnerOption = { id: string };
type CategoryOption = LedgerSettingsResponseDto['categories'][number];
type AssetOption = LedgerSettingsResponseDto['assets'][number];
type CardOption = LedgerSettingsResponseDto['cards'][number];

/** 고정 지출 추가/수정 모달의 기본 정보·결제 수단·할인/포인트·세무 입력 섹션. */
export const RecurringExpenseFields = ({
  ledgerId,
  form,
  createdMonthKeys,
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
  createdMonthKeys: readonly string[];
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
    <Card radius="xl" padding="none" className="min-w-0 gap-3 p-3.5 md:p-4">
      <h3 className="text-sm font-bold text-foreground">지출 정보</h3>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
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

        <div className="flex flex-col gap-1.5">
          <label htmlFor="recurring-title" className="text-xs font-semibold text-foreground">
            상세내역 <span className="font-normal text-muted-foreground">(선택)</span>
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

        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-semibold text-foreground">분류</label>
          <Select
            value={form.categoryId}
            onValueChange={(value) => {
              setForm((prev) => ({ ...prev, categoryId: value }));
              clearInvalid('categoryId');
            }}
          >
            <SelectTrigger invalid={invalid.includes('categoryId')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">선택 안 함</SelectItem>
              {activeCategories.map((category) => (
                <SelectItem key={category.id} value={category.id}>
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      aria-hidden="true"
                      className={cn('inline-flex size-6 shrink-0 items-center justify-center rounded-md', getCategoryChipToneClass(getCategoryColorValue(category.color)))}
                      style={{ backgroundColor: getCategoryColorValue(category.color) }}
                    >
                      <CategoryIcon iconKey={category.iconKey as CategoryIconKey} name={category.name} size="xs" />
                    </span>
                    <span>{category.name}</span>
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-semibold text-foreground">실사용자</label>
          <MemberSelect ledgerId={ledgerId} label="실사용자" value={form.ownerMemberId} options={owners} onChange={(value) => setForm((prev) => ({ ...prev, ownerMemberId: value }))} />
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-semibold text-foreground">적용 시작월</label>
          <PeriodPicker
            mode="month"
            variant="outlined"
            size="default"
            value={form.startMonth}
            getCellStatus={({ year, month }) => (month && createdMonthKeys.includes(`${year}-${String(month).padStart(2, '0')}`) ? undefined : { disabled: true })}
            disabled={createdMonthKeys.length === 0}
            onChange={(value) => setForm((prev) => ({ ...prev, startMonth: value }))}
            aria-label="적용 시작월 선택"
            className="px-2"
          />
        </div>

        <div className="flex flex-col gap-1.5">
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
            <SelectTrigger id="recurring-day" invalid={invalid.includes('day')} className="w-full">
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
      </div>
    </Card>

    <section className="flex flex-col gap-3 rounded-xl border border-border bg-card p-3.5 md:p-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-foreground">결제 정보</h3>
      </div>
      <div className="flex flex-col gap-2.5">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="recurring-payment-method" className="text-xs font-semibold text-foreground">
            결제 수단
          </label>
          <Select
            value={form.paymentMethod}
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
          >
            <SelectTrigger id="recurring-payment-method" invalid={invalid.includes('paymentMethod')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">선택 안 함</SelectItem>
              {activeCards.length > 0 ? (
                <SelectGroup>
                  <SelectLabel>카드</SelectLabel>
                  {activeCards.map((card) => {
                    const ownerName = ownerNameMap.get(card.ownerMemberId);
                    return (
                      <SelectItem key={card.id} value={`card:${card.id}`}>
                        {card.name} · {card.lastFour}
                        {ownerName ? ` (${ownerName})` : ''}
                      </SelectItem>
                    );
                  })}
                </SelectGroup>
              ) : null}
              {activeBankAccounts.length > 0 ? (
                <SelectGroup>
                  <SelectLabel>계좌 이체</SelectLabel>
                  {activeBankAccounts.map((asset) => {
                    const ownerName = ownerNameMap.get(asset.ownerMemberId);
                    return (
                      <SelectItem key={asset.id} value={`asset:${asset.id}`}>
                        {asset.name}
                        {ownerName ? ` (${ownerName})` : ''}
                      </SelectItem>
                    );
                  })}
                </SelectGroup>
              ) : null}
              {activeCashAssets.length > 0 ? (
                <SelectGroup>
                  <SelectLabel>현금</SelectLabel>
                  {activeCashAssets.map((asset) => (
                    <SelectItem key={asset.id} value={`asset:${asset.id}`}>
                      {asset.name}
                    </SelectItem>
                  ))}
                </SelectGroup>
              ) : null}
            </SelectContent>
          </Select>
        </div>

        {expenseMethodKind === 'account' ? (
          <FundingAccountSelect
            recurring
            accounts={activeBankAccounts}
            paymentAssetId={form.paymentMethod.slice('asset:'.length)}
            fundingAssetId={form.fundingAssetId}
            onChange={(fundingAssetId) => setForm((prev) => ({ ...prev, fundingAssetId }))}
          />
        ) : null}
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="recurring-amount" className="text-xs font-semibold text-foreground">
              {discountVisible ? '결제 금액 (할인 전)' : '결제 금액'}
            </label>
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
                    <span>포인트</span>
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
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

        {discountVisible || pointsVisible ? (
          <div className={cn('grid items-end gap-2 md:gap-3', discountVisible && pointsVisible ? 'grid-cols-2' : 'grid-cols-1')}>
            {discountVisible ? (
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="recurring-discount" className="text-xs font-semibold text-foreground">
                    할인 금액
                  </label>
                  <button
                    type="button"
                    onClick={onCollapseDiscount}
                    className="inline-flex cursor-pointer items-center gap-0.5 rounded-md px-1 py-0.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                  >
                    <X aria-hidden="true" className="size-3" />
                    <span>닫기</span>
                  </button>
                </div>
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
              </div>
            ) : null}

            {pointsVisible ? (
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="recurring-points" className="text-xs font-semibold text-foreground">
                    포인트 적립
                  </label>
                  <button
                    type="button"
                    onClick={onCollapsePoints}
                    className="inline-flex cursor-pointer items-center gap-0.5 rounded-md px-1 py-0.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                  >
                    <X aria-hidden="true" className="size-3" />
                    <span>닫기</span>
                  </button>
                </div>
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
            ) : null}
          </div>
        ) : null}

        {isCardPayment ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <Checkbox
              wrapperClassName="min-h-8"
              label="카드 이용 실적에 반영"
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
            {hasCardPerformanceCondition && form.performanceIncluded && (form.discountAmount ?? 0) > 0 ? (
              <div className="w-[170px] max-w-full">
                <label htmlFor="recurring-discount-performance-rule" className="sr-only">
                  할인 거래 실적 반영 기준
                </label>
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
              </div>
            ) : null}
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
