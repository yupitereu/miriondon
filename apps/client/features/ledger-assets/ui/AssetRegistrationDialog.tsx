'use client';

import { metalForSubtype, metalValue, supportsAssetPrincipal, CURRENCY_NAMES, CURRENCY_OPTIONS, METAL_UNIT_OPTIONS } from '@repo/domain';
import {
  ResponsiveOverlay,
  ResponsiveOverlayBody,
  ResponsiveOverlayContent,
  ResponsiveOverlayFooter,
  ResponsiveOverlayHeader,
  ResponsiveOverlayTitle,
  dialog,
  toast
} from '@repo/ui-composition';
import { Button, Checkbox, Input, NumberInput } from '@repo/ui-core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { useId, useState, type SubmitEvent } from 'react';

import { ASSET_GROUPS, ASSET_SUBTYPES } from './AssetCardSettings';
import { AssetDetailsFields } from './AssetDetailsFields';

import { assetStatesQueryKey, assetsOverviewQueryKey } from '@/entities/asset';
import { hasLedgerSettingsMultipleParticipants, useLedgerMemberProfiles } from '@/entities/ledger';
import { apiClient } from '@/shared/api';
import { showValidationAlert } from '@/shared/lib';
import type { AiActionReviewDto, LedgerSettingsResponseDto, MarketPriceDto } from '@/shared/types';
import { AiChatEntryBanner, type AiChatEntrySource, SettingsSelectField, useUnsavedChanges } from '@/shared/ui';
const fieldClass = 'flex flex-col gap-1.5';
const labelClass = 'text-xs font-semibold text-foreground';

const formatQuotePrice = (raw: string) => {
  const match = /^(\d+)(?:\.(\d+))?$/.exec(raw.trim());
  if (!match) return raw;
  const intFormatted = BigInt(match[1]!).toLocaleString('ko-KR');
  const fraction = match[2]?.replace(/0+$/, '');
  return fraction ? `${intFormatted}.${fraction}` : intFormatted;
};

export const AssetRegistrationDialog = ({
  initialAsset,
  settings,
  onClose,
  onOpenAssistant: openAssistant
}: {
  initialAsset?: Pick<AiActionReviewDto, 'value' | 'assetDraft' | 'unit'>;
  settings: LedgerSettingsResponseDto;
  onClose: () => void;
  onOpenAssistant?: ((source?: AiChatEntrySource) => void) | null;
}) => {
  const balanceId = useId();
  const quantityId = useId();
  const { id: ledgerId, memberId, role } = settings.ledger;
  const memberProfiles = useLedgerMemberProfiles(ledgerId);
  const profileById = new Map(memberProfiles.data?.profiles.map((profile) => [profile.id, profile]) ?? []);
  // 검토를 거친 신규 자산만 초기화에 사용한다. 이후 사용자 수정과 수동 등록에는 다시 덮어쓰지 않는다.
  const draft = initialAsset?.assetDraft;
  const [form, setForm] = useState({
    kind: (draft?.kind ?? 'cash_account') as string,
    subtype: (draft?.subtype ?? 'bank_account') as string,
    ownerMemberId: memberId,
    name: initialAsset?.value ?? '',
    balance: Number(draft?.balance ?? 0) as number | null,
    principal: null as number | null,
    institution: draft?.institution ?? '',
    memo: draft?.memo ?? '',
    isPrivate: false,
    unit: draft?.quantity != null ? (initialAsset?.unit ?? 'KRW') : 'KRW'
  });
  const principalId = useId();
  const [quantity, setQuantity] = useState(draft?.quantity ?? '0');
  const [invalid, setInvalid] = useState<string[]>([]);
  const queryClient = useQueryClient();
  const ownerOptions = [...settings.members, ...settings.outsiders]
    .filter((owner) => role !== 'member' || owner.id === memberId)
    .map((owner) => {
      const profile = profileById.get(owner.id);
      return { value: owner.id, label: profile?.name ?? '구성원', avatarColor: profile?.avatarColor ?? undefined, avatarSrc: profile?.avatarSrc ?? null };
    });
  const isCash = form.subtype === 'cash';
  const isDebt = form.kind === 'liability';
  const needsCounterparty = isDebt || form.kind === 'receivable_deposit';
  const isForeignCash = form.subtype === 'foreign_cash';
  const isForeignAccount = form.subtype === 'foreign_currency_account';
  const metal = metalForSubtype(form.subtype);
  const isMetal = metal !== null;
  const needsQuote = isMetal || isForeignAccount || isForeignCash;
  const supportsQuantity = isForeignCash || isForeignAccount || isMetal;
  const supportsPrincipal = supportsAssetPrincipal(form.kind, form.subtype);
  const rate = useQuery({
    queryKey: isMetal ? ['asset-metal-price', ledgerId, metal] : ['asset-exchange-rate', ledgerId, form.unit],
    enabled: supportsQuantity,
    queryFn: async () => (await apiClient.get<MarketPriceDto>(`/ledgers/${ledgerId}/assets/${isMetal ? metal + '-price' : `exchange-rates/${form.unit}`}`, { errorNotice: 'handled' })).data
  });
  const hasUnits = isForeignAccount || isForeignCash || isMetal;
  const showInstitution = !needsCounterparty && !isCash && !isForeignCash && !['physical_gold', 'physical_silver', 'real_estate', 'luxury_goods', 'vehicle', 'collectible', 'membership', 'gift_card', 'other_asset'].includes(form.subtype);
  const balanceLabel = isDebt
    ? '초기 남은 원금'
    : form.kind === 'cash_account' || form.subtype === 'bank_account' || isCash
      ? '초기 잔액'
      : form.subtype === 'insurance'
        ? '초기 해약환급금(평가액)'
        : '초기 평가액';
  const nameLabel = isDebt ? '부채명' : '자산명';
  const namePlaceholder = isDebt
    ? '예: 전세자금 대출, 학자금 대출'
    : needsCounterparty
      ? '예: 신혼집 전세 보증금'
      : form.subtype === 'insurance'
        ? '예: 종신보험, 저축성 보험'
        : isCash
        ? '예: 지갑 현금'
        : form.kind === 'savings_deposit'
          ? '예: 우리 자유적금, 주택청약'
          : form.kind === 'investment'
            ? '예: S&P500 ETF, 퇴직연금 IRP'
            : form.kind === 'real_estate'
              ? '예: 반포자이 101동'
              : form.kind === 'other_asset'
                ? '예: 롤렉스 서브마리너, 그랜저'
                : '예: 우리 생활비 통장';
  const memoPlaceholder = isDebt ? '예: 매월 1일 이자 출금, 만기 2028.05' : needsCounterparty ? '예: 만기 2027.10, 전세대출 연계' : '예: 카드 대금 결제용, 급여 입금, 비상금 통장';
  const amountValid = /^\d{1,15}(?:\.\d{1,6})?$/.test(quantity);
  let valuation: string | null = null;
  if (supportsQuantity && amountValid && rate.data && /^\d+(?:\.\d+)?$/.test(rate.data.price)) {
    if (isMetal) valuation = metalValue(rate.data.price, form.unit, quantity).toLocaleString('ko-KR');
    else {
      const [integer, fraction = ''] = quantity.split('.');
      const [priceInteger, priceFraction = ''] = rate.data.price.split('.');
      const numerator = BigInt(integer + fraction) * BigInt(priceInteger + priceFraction);
      const divisor = 10n ** BigInt(fraction.length + priceFraction.length) * (rate.data.baseUnit.endsWith('(100)') ? 100n : 1n);
      valuation = ((numerator + divisor / 2n) / divisor).toLocaleString('ko-KR');
    }
  }
  const quantityCurrency = CURRENCY_NAMES[form.unit];

  const save = useMutation({
    mutationFn: () =>
      apiClient.post(`/ledgers/${ledgerId}/assets`, {
        kind: form.kind,
        subtype: form.subtype,
        ownerMemberId: form.ownerMemberId,
        name: form.name.trim(),
        balance: String(form.balance ?? 0),
        ...(supportsPrincipal && form.principal !== null ? { principal: String(form.principal) } : {}),
        institution: showInstitution || needsCounterparty ? form.institution.trim() : '',
        memo: form.memo.trim(),
        isPrivate: form.ownerMemberId === memberId ? form.isPrivate : false,
        currency: isMetal ? 'KRW' : form.unit,
        ...(supportsQuantity ? { quantity } : {}),
        ...(isMetal ? { quantityUnit: form.unit } : {})
      }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['ledger-settings', ledgerId] }),
        queryClient.invalidateQueries({ queryKey: assetStatesQueryKey(ledgerId) }),
        queryClient.invalidateQueries({ queryKey: assetsOverviewQueryKey(ledgerId) }),
        queryClient.invalidateQueries({ queryKey: ['ledgers', ledgerId] })
      ]);
      onClose();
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
    if (supportsPrincipal && form.principal !== null && (!Number.isSafeInteger(form.principal) || form.principal < 0 || form.principal > 999_999_999_999_999)) {
      fields.push('principal');
      messages.push('투자 원금을 0 이상의 정수로 입력해 주세요.');
    }
    setInvalid(fields);
    if (messages.length) {
      void showValidationAlert(messages);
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
      form.principal !== null ||
      quantity !== '0' ||
      form.subtype !== 'bank_account' ||
      form.kind !== 'cash_account' ||
      form.ownerMemberId !== memberId ||
      form.isPrivate ||
      form.unit !== 'KRW'
    );
  useUnsavedChanges(isAssetDirty());

  return (
    <ResponsiveOverlay
      open
      onOpenChange={(open) => {
        if (!open && !save.isPending) onClose();
      }}
    >
      <ResponsiveOverlayContent size="lg" preventOutsideDismiss aria-describedby={undefined}>
        <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden">
          <ResponsiveOverlayHeader>
            <ResponsiveOverlayTitle>자산 등록</ResponsiveOverlayTitle>
          </ResponsiveOverlayHeader>
          <ResponsiveOverlayBody sheetClassName="gap-3.5" dialogClassName="gap-3.5 max-h-[min(36rem,calc(100dvh-10rem))]">
            {openAssistant ? (
              <AiChatEntryBanner source="asset" prompt="은행 앱 계좌 목록 캡처나 채팅 한 줄로 입력해요" isDirty={isAssetDirty} onBeforeNavigate={onClose} onOpenAssistant={openAssistant} />
            ) : null}
            <AssetDetailsFields
              ledgerId={settings.ledger.id}
              value={form}
              kindOptions={ASSET_GROUPS}
              subtypeOptions={ASSET_SUBTYPES[form.kind] ?? []}
              ownerOptions={ownerOptions}
              ownerInvalid={invalid.includes('ownerMemberId')}
              nameInvalid={invalid.includes('name')}
              namePlaceholder={namePlaceholder}
              institutionPlaceholder={isDebt ? '예: 국민은행, 홍길동' : needsCounterparty ? '예: 홍길동, 집주인' : form.subtype === 'insurance' ? '예: 삼성생명, 현대해상' : '예: 우리은행'}
              memoPlaceholder={memoPlaceholder}
              nameInlineSlot={
                hasUnits ? (
                  <SettingsSelectField
                    label={isMetal ? '단위' : '통화'}
                    value={form.unit}
                    options={isMetal ? METAL_UNIT_OPTIONS : CURRENCY_OPTIONS.slice(1)}
                    onChange={(unit) => change('unit', unit)}
                  />
                ) : undefined
              }
              valuationSlot={
                <div className="flex flex-col gap-3">
                  {needsQuote ? (
                    <div className="space-y-3 rounded-xl border border-border bg-muted/20 p-3">
                      <div className={fieldClass}>
                        <label htmlFor={quantityId} className={labelClass}>
                          보유량 ({isMetal ? form.unit : `${form.unit} · ${quantityCurrency}`})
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
                            <p className="text-[11px] text-muted-foreground">참고 {metal === 'silver' ? '은 시세를' : isMetal ? '금 시세를' : '환율을'} 불러오는 중이에요.</p>
                          ) : rate.data ? (
                            <p className="text-[11px] text-muted-foreground">
                              {rate.data.provider} · {rate.data.priceType} · {rate.data.baseUnit} = {formatQuotePrice(rate.data.price)}원 ·{' '}
                              {new Date(rate.data.quotedAt).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })} 기준
                            </p>
                          ) : (
                            <p className="text-[11px] text-muted-foreground">
                              참고 {metal === 'silver' ? '은 시세를' : isMetal ? '금 시세를' : '환율을'} 불러오지 못했어요. 보유량은 저장할 수 있어요.{' '}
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
                  )}
                  {supportsPrincipal ? (
                    <div className={fieldClass}>
                      <label htmlFor={principalId} className={labelClass}>
                        투자 원금 <span className="text-[11px] font-normal text-muted-foreground">(선택)</span>
                      </label>
                      <NumberInput
                        id={principalId}
                        suffix="원"
                        placeholder="비워두면 미입력"
                        value={form.principal}
                        invalid={invalid.includes('principal')}
                        onValueChange={(next) => change('principal', next)}
                      />
                    </div>
                  ) : null}
                </div>
              }
              onChangeKind={(kind) =>
                setForm((previous) => {
                  const nextSubtype = ASSET_SUBTYPES[kind]?.[0]?.value ?? '';
                  return {
                    ...previous,
                    kind,
                    subtype: nextSubtype,
                    principal: supportsAssetPrincipal(kind, nextSubtype) ? previous.principal : null,
                    institution: '',
                    unit: 'KRW'
                  };
                })
              }
              onChangeSubtype={(subtype) =>
                setForm((previous) => ({
                  ...previous,
                  subtype,
                  principal: supportsAssetPrincipal(previous.kind, subtype) ? previous.principal : null,
                  unit: ['foreign_currency_account', 'foreign_cash'].includes(subtype) ? 'USD' : metalForSubtype(subtype) ? (metal ? previous.unit : 'g') : 'KRW'
                }))
              }
              onChangeOwner={(owner) => change('ownerMemberId', owner)}
              onChangeName={(name) => change('name', name)}
              onChangeInstitution={(institution) => change('institution', institution)}
              onChangeMemo={(memo) => change('memo', memo)}
            />
            {hasLedgerSettingsMultipleParticipants(settings) && form.ownerMemberId === memberId ? (
              <div className="rounded-xl border border-border bg-muted/25 px-3 py-2.5">
                <Checkbox
                  label="비공개 자산"
                  description="나만 자산 관리·현황에서 볼 수 있고 기본 자산 합계·거래·결산·AI에서 제외돼요."
                  checked={form.isPrivate}
                  disabled={save.isPending}
                  onCheckedChange={(checked) => change('isPrivate', checked === true)}
                />
              </div>
            ) : null}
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
