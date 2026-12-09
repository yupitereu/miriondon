'use client';

import {
  ResponsiveOverlay,
  ResponsiveOverlayBody,
  ResponsiveOverlayContent,
  ResponsiveOverlayDescription,
  ResponsiveOverlayFooter,
  ResponsiveOverlayHeader,
  ResponsiveOverlayTitle,
  dialog,
  toast
} from '@repo/ui-composition';
import { Button, Input, NumberInput } from '@repo/ui-core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { useId, useState, type SubmitEvent } from 'react';

import { ASSET_GROUPS, ASSET_SUBTYPES } from './AssetCardSettings';
import { AssetDetailsFields } from './AssetDetailsFields';

import { fetchLedgerPlan, ledgerPlanQueryKey } from '@/features/ledger-plan';
import { apiClient } from '@/shared/api';
import type { LedgerSettingsResponseDto, MarketPriceDto } from '@/shared/types';
import { AiChatEntryBanner, type AiChatEntrySource, SettingsSelectField } from '@/shared/ui';

const currencyNames: ReadonlyArray<readonly [string, string]> = [
  ['KRW', '대한민국 원'],
  ['JPY', '일본 엔'],
  ['VND', '베트남 동'],
  ['USD', '미국 달러'],
  ['THB', '태국 바트'],
  ['PHP', '필리핀 페소'],
  ['TWD', '대만 달러'],
  ['CNY', '중국 위안'],
  ['HKD', '홍콩 달러'],
  ['SGD', '싱가포르 달러'],
  ['MYR', '말레이시아 링깃'],
  ['IDR', '인도네시아 루피아'],
  ['EUR', '유로'],
  ['GBP', '영국 파운드'],
  ['AUD', '호주 달러'],
  ['CAD', '캐나다 달러'],
  ['CHF', '스위스 프랑']
];
const currencies = currencyNames.map(([code, name]) => ({ value: code, label: `${code} (${name})` }));
const goldUnits = [
  { value: '돈', label: '돈 (3.75g)' },
  { value: 'g', label: 'g (그램)' }
];
const fieldClass = 'flex flex-col gap-1.5';
const labelClass = 'text-xs font-semibold text-foreground';

export const AssetRegistrationDialog = ({
  settings,
  onClose,
  onOpenAssistant: openAssistant
}: {
  settings: LedgerSettingsResponseDto;
  onClose: () => void;
  onOpenAssistant?: ((source?: AiChatEntrySource) => void) | null;
}) => {
  const balanceId = useId();
  const quantityId = useId();
  const { id: ledgerId, memberId, role } = settings.ledger;
  const [form, setForm] = useState({ kind: 'cash_account', subtype: 'bank_account', ownerMemberId: memberId, name: '', balance: 0 as number | null, institution: '', memo: '', unit: 'KRW' });
  const [quantity, setQuantity] = useState('0');
  const [invalid, setInvalid] = useState<string[]>([]);
  const queryClient = useQueryClient();
  const plan = useQuery({ queryKey: ledgerPlanQueryKey(ledgerId), queryFn: () => fetchLedgerPlan(ledgerId) });
  const hasCredits = (plan.data?.credits.totalAvailable ?? 0) > 0;
  const ownerOptions = [...settings.members, ...settings.outsiders].filter((owner) => role !== 'member' || owner.id === memberId).map(({ id, name }) => ({ value: id, label: name }));
  const isCash = form.subtype === 'cash';
  const isDebt = form.kind === 'liability';
  const needsCounterparty = isDebt || form.kind === 'receivable_deposit';
  const isForeignCash = form.subtype === 'foreign_cash';
  const isForeignAccount = form.subtype === 'foreign_currency_account';
  const isGold = form.subtype === 'gold_account' || form.subtype === 'physical_gold';
  const needsQuote = isGold || isForeignAccount || isForeignCash;
  const supportsQuantity = isForeignCash || isGold;
  const rate = useQuery({
    queryKey: isGold ? ['asset-gold-price', ledgerId] : ['asset-exchange-rate', ledgerId, form.unit],
    enabled: supportsQuantity,
    queryFn: async () => (await apiClient.get<MarketPriceDto>(`/ledgers/${ledgerId}/assets/${isGold ? 'gold-price' : `exchange-rates/${form.unit}`}`, { errorNotice: 'handled' })).data
  });
  const hasUnits = isForeignAccount || isForeignCash || isGold;
  const showInstitution = !needsCounterparty && !isCash && !isForeignCash && !['physical_gold', 'real_estate'].includes(form.subtype);
  const balanceLabel = isDebt ? '초기 남은 원금' : form.kind === 'cash_account' || form.subtype === 'bank_account' ? '초기 잔액' : '초기 평가액';
  const nameLabel = isDebt ? '부채명' : '자산명';
  const namePlaceholder = isDebt
    ? '예: 전세자금 대출, 학자금 대출'
    : needsCounterparty
      ? '예: 신혼집 전세 보증금'
      : form.kind === 'savings_investment'
        ? '예: S&P500 ETF, 우리 자유적금'
        : isCash
          ? '예: 지갑 현금'
          : '예: 우리 생활비 통장';
  const memoPlaceholder = isDebt ? '예: 매월 1일 이자 출금, 만기 2028.05' : needsCounterparty ? '예: 만기 2027.10, 전세대출 연계' : '예: 카드 대금 결제용, 급여 입금, 비상금 통장';
  const amountValid = /^\d{1,15}(?:\.\d{1,6})?$/.test(quantity);
  let valuation: string | null = null;
  if (supportsQuantity && amountValid && rate.data && /^\d+(?:\.\d+)?$/.test(rate.data.price)) {
    const [integer, fraction = ''] = quantity.split('.');
    const [priceInteger, priceFraction = ''] = rate.data.price.split('.');
    const numerator = BigInt(integer + fraction) * BigInt(priceInteger + priceFraction) * (isGold && form.unit === '돈' ? 375n : 1n);
    const divisor = 10n ** BigInt(fraction.length + priceFraction.length) * (isGold && form.unit === '돈' ? 100n : rate.data.baseUnit.endsWith('(100)') ? 100n : 1n);
    valuation = ((numerator + divisor / 2n) / divisor).toLocaleString('ko-KR');
  }
  const quantityCurrency = currencyNames.find(([code]) => code === form.unit)?.[1];

  const save = useMutation({
    mutationFn: () =>
      apiClient.post(`/ledgers/${ledgerId}/assets`, {
        kind: form.kind,
        subtype: form.subtype,
        ownerMemberId: form.ownerMemberId,
        name: form.name.trim(),
        balance: String(form.balance ?? 0),
        institution: showInstitution || needsCounterparty ? form.institution.trim() : '',
        memo: form.memo.trim(),
        currency: isGold ? 'KRW' : form.unit,
        ...(supportsQuantity ? { quantity } : {}),
        ...(isGold ? { quantityUnit: form.unit } : {})
      }),
    onSuccess: async () => {
      onClose();
      await queryClient.invalidateQueries({ queryKey: ['ledger-settings', ledgerId] });
      toast({ title: isDebt ? '부채를 등록했어요' : '자산을 등록했어요' });
    },
    onError: (error: unknown) => {
      if (axios.isAxiosError(error) && error.response?.status === 401) return;
      void dialog.alert({ title: '저장하지 못했어요', description: '입력 내용을 확인한 뒤 다시 시도해 주세요.' });
    }
  });

  const change = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => {
    setForm((previous) => ({ ...previous, [key]: value }));
    setInvalid((previous) => previous.filter((field) => field !== key));
  };
  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if ((needsQuote && !supportsQuantity) || save.isPending) return;
    const messages: string[] = [];
    const fields: string[] = [];
    if (!ownerOptions.some((owner) => owner.value === form.ownerMemberId)) {
      fields.push('ownerMemberId');
      messages.push('소유자를 선택해 주세요.');
    }
    if (!form.name.trim()) {
      fields.push('name');
      messages.push(`${nameLabel}을 입력해 주세요.`);
    }
    if (form.balance !== null && (!Number.isSafeInteger(form.balance) || form.balance < 0 || form.balance > 999_999_999_999_999)) {
      fields.push('balance');
      messages.push(`${balanceLabel}을 0 이상의 정수로 입력해 주세요.`);
    }
    if (supportsQuantity && !amountValid) {
      fields.push('quantity');
      messages.push('보유량을 0 이상의 숫자로 입력해 주세요. 소수점은 6자리까지 입력할 수 있어요.');
    }
    setInvalid(fields);
    if (messages.length) {
      void dialog.alert({ title: '입력 내용을 확인해 주세요', description: messages.join('\n') });
      return;
    }
    save.mutate();
  };
  const isAssetDirty = () =>
    Boolean(
      form.name ||
        form.memo ||
        form.institution ||
        form.balance !== 0 ||
        quantity !== '0' ||
        form.subtype !== 'bank_account' ||
        form.kind !== 'cash_account' ||
        form.ownerMemberId !== memberId ||
        form.unit !== 'KRW'
    );

  return (
    <ResponsiveOverlay
      open
      onOpenChange={(open) => {
        if (!open && !save.isPending) onClose();
      }}
    >
      <ResponsiveOverlayContent>
        <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden">
          <ResponsiveOverlayHeader>
            <ResponsiveOverlayTitle>자산 등록</ResponsiveOverlayTitle>
            <ResponsiveOverlayDescription>새 자산·계좌·부채를 등록해요.</ResponsiveOverlayDescription>
          </ResponsiveOverlayHeader>
          <ResponsiveOverlayBody sheetClassName="gap-3.5" dialogClassName="gap-3.5 max-h-[min(36rem,calc(100dvh-10rem))]">
            {openAssistant ? (
              <AiChatEntryBanner
                source="asset"
                prompt="잔액 캡처·글로 여러 자산을 빠르게 등록할까요?"
                hasCredits={hasCredits}
                isDirty={isAssetDirty}
                onBeforeNavigate={onClose}
                onOpenAssistant={openAssistant}
              />
            ) : null}
            <AssetDetailsFields
              value={form}
              kindOptions={ASSET_GROUPS}
              subtypeOptions={ASSET_SUBTYPES[form.kind] ?? []}
              ownerOptions={ownerOptions}
              ownerInvalid={invalid.includes('ownerMemberId')}
              nameInvalid={invalid.includes('name')}
              namePlaceholder={namePlaceholder}
              institutionPlaceholder={isDebt ? '예: 국민은행, 홍길동' : needsCounterparty ? '예: 홍길동, 집주인' : '예: 우리은행'}
              memoPlaceholder={memoPlaceholder}
              nameInlineSlot={
                hasUnits ? (
                  <SettingsSelectField label={isGold ? '단위' : '통화'} value={form.unit} options={isGold ? goldUnits : currencies.slice(1)} onChange={(unit) => change('unit', unit)} />
                ) : undefined
              }
              valuationSlot={
                needsQuote ? (
                  <div className="space-y-3 rounded-xl border border-border bg-muted/20 p-3">
                    <div className={fieldClass}>
                      <label htmlFor={quantityId} className={labelClass}>
                        보유량 ({isGold ? form.unit : `${form.unit} · ${quantityCurrency}`})
                      </label>
                      <Input
                        id={quantityId}
                        inputMode="decimal"
                        suffix={form.unit}
                        value={supportsQuantity ? quantity : ''}
                        disabled={!supportsQuantity}
                        invalid={invalid.includes('quantity')}
                        placeholder="예: 1200"
                        onChange={(event) => {
                          setQuantity(event.target.value);
                          setInvalid((previous) => previous.filter((field) => field !== 'quantity'));
                        }}
                      />
                    </div>
                    <div className="space-y-1 rounded-xl border border-border bg-muted/40 p-3 text-xs tabular-nums">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-muted-foreground">원화 환산 평가액</span>
                        <strong className="text-sm font-extrabold text-primary">{valuation !== null ? `${valuation}원` : '—'}</strong>
                      </div>
                      {supportsQuantity ? (
                        rate.isPending ? (
                          <p className="text-[11px] text-muted-foreground">참고 {isGold ? '금 시세를' : '환율을'} 불러오는 중이에요.</p>
                        ) : rate.data ? (
                          <p className="text-[11px] text-muted-foreground">
                            {rate.data.provider} · {rate.data.priceType} · {rate.data.baseUnit} = {rate.data.price}원 · {new Date(rate.data.quotedAt).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })}{' '}
                            기준
                          </p>
                        ) : (
                          <p className="text-[11px] text-muted-foreground">
                            참고 {isGold ? '금 시세를' : '환율을'} 불러오지 못했어요. 보유량은 저장할 수 있어요.{' '}
                            <button type="button" className="cursor-pointer underline" onClick={() => void rate.refetch()}>
                              다시 조회
                            </button>
                          </p>
                        )
                      ) : (
                        <p className="text-[11px] text-muted-foreground">참고 환율과 보유량 저장을 연결한 뒤 등록할 수 있어요.</p>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className={fieldClass}>
                    <label htmlFor={balanceId} className={labelClass}>
                      {balanceLabel}
                    </label>
                    <NumberInput id={balanceId} suffix="원" value={form.balance} invalid={invalid.includes('balance')} onValueChange={(next) => change('balance', next)} />
                  </div>
                )
              }
              onChangeKind={(kind) => setForm((previous) => ({ ...previous, kind, subtype: ASSET_SUBTYPES[kind]?.[0]?.value ?? '', institution: '', unit: 'KRW' }))}
              onChangeSubtype={(subtype) =>
                setForm((previous) => ({
                  ...previous,
                  subtype,
                  unit: ['foreign_currency_account', 'foreign_cash'].includes(subtype) ? 'USD' : ['gold_account', 'physical_gold'].includes(subtype) ? '돈' : 'KRW'
                }))
              }
              onChangeOwner={(owner) => change('ownerMemberId', owner)}
              onChangeName={(name) => change('name', name)}
              onChangeInstitution={(institution) => change('institution', institution)}
              onChangeMemo={(memo) => change('memo', memo)}
            />
          </ResponsiveOverlayBody>
          <ResponsiveOverlayFooter sheetClassName="flex-wrap gap-2">
            <Button type="button" variant="outline" disabled={save.isPending} onClick={onClose}>
              취소
            </Button>
            <Button type="submit" variant="primary" disabled={(needsQuote && !supportsQuantity) || save.isPending}>
              {save.isPending ? '저장 중…' : '저장'}
            </Button>
          </ResponsiveOverlayFooter>
        </form>
      </ResponsiveOverlayContent>
    </ResponsiveOverlay>
  );
};
