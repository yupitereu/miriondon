'use client';

import { CARD_NO_PERFORMANCE_PERIOD, CARD_RULE_PERIODS, getCardTypeLabel } from '@repo/domain';
import type { CardPlateColor, CardPlateOrientation } from '@repo/domain';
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
import { Button, Input, cn } from '@repo/ui-core';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { ArrowLeft, FileText, Loader2, Search, Sparkles } from 'lucide-react';
import { useState } from 'react';

import { type CardDetailsFormValue, type ManualDraftState } from '../model/types';

import { CardDetailsFields } from './CardDetailsFields';
import { validateDraftPerformanceRules } from './CardPerformanceRulesEditor';
import { CardPlateStylePicker } from './CardPlateStylePicker';
import { INITIAL_MANUAL_DRAFT, ManualCardRegistrationStep, applyAnalysisToDraft } from './ManualCardRegistrationStep';
import { getCardPaymentDayOptions, getDefaultCardPaymentDay } from './cardPaymentDayOptions';

import { useLedgerMemberProfiles } from '@/entities/ledger';
import { apiClient } from '@/shared/api';
import { MAX_UPLOAD_TOTAL_BYTES, showValidationAlert } from '@/shared/lib';
import type { CardProductDto, CardProductsDto, LedgerSettingsResponseDto, ManualCardAnalysisDto } from '@/shared/types';
import { useUnsavedChanges } from '@/shared/ui';

const readAiSearchedQueries = (storageKey: string): Set<string> => {
  try {
    const raw = window.sessionStorage.getItem(storageKey);
    if (!raw) return new Set();
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.filter((item): item is string => typeof item === 'string')) : new Set();
  } catch {
    return new Set();
  }
};

const writeAiSearchedQueries = (storageKey: string, queries: Set<string>) => {
  try {
    window.sessionStorage.setItem(storageKey, JSON.stringify(Array.from(queries)));
  } catch {
    // sessionStorage 사용 불가 환경에서는 메모리 상태만 유지
  }
};

export const CardRegistrationDialog = ({ initialQuery, settings, onClose }: { initialQuery?: string; settings: LedgerSettingsResponseDto; onClose: () => void }) => {
  const { id: ledgerId, memberId, role } = settings.ledger;
  const memberProfiles = useLedgerMemberProfiles(ledgerId);
  const profileById = new Map(memberProfiles.data?.profiles.map((profile) => [profile.id, profile]) ?? []);
  const aiSearchStorageKey = `card-ai-searched:${ledgerId}`;
  const queryClient = useQueryClient();
  const ownerOptions = [...settings.members, ...settings.outsiders]
    .filter((owner) => role !== 'member' || owner.id === memberId)
    .map((owner) => {
      const profile = profileById.get(owner.id);
      return { value: owner.id, label: profile?.name ?? '구성원', avatarColor: profile?.avatarColor ?? undefined, avatarSrc: profile?.avatarSrc ?? null };
    });
  const [requestId, setRequestId] = useState<string | null>(null);
  const [query, setQuery] = useState(initialQuery ?? '');
  const [searchedQuery, setSearchedQuery] = useState('');
  const [searchLogId, setSearchLogId] = useState<string | undefined>();
  const [products, setProducts] = useState<CardProductDto[] | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [dbLoadedCount, setDbLoadedCount] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [institutionOnly, setInstitutionOnly] = useState(false);
  const [searching, setSearching] = useState(false);
  const [discovering, setDiscovering] = useState(false);
  const [aiRetried, setAiRetried] = useState(false);
  const [aiSearchedQueries, setAiSearchedQueries] = useState<Set<string>>(() => readAiSearchedQueries(aiSearchStorageKey));
  const [manual, setManual] = useState(false);
  const [manualBusy, setManualBusy] = useState(false);
  const [manualDraft, setManualDraft] = useState<ManualDraftState>(INITIAL_MANUAL_DRAFT);
  const [manualInvalid, setManualInvalid] = useState<Set<string>>(() => new Set());
  const [selected, setSelected] = useState<CardProductDto | null>(null);
  const initialOwnerMemberId = ownerOptions.some((owner) => owner.value === memberId) ? memberId : (ownerOptions[0]?.value ?? '');
  const [ownerMemberId, setOwnerMemberId] = useState(initialOwnerMemberId);
  const [name, setName] = useState('');
  const [lastFour, setLastFour] = useState('');
  const [paymentAssetId, setPaymentAssetId] = useState('');
  const [fundingAssetId, setFundingAssetId] = useState('');
  const [paymentDay, setPaymentDay] = useState('');
  const [annualFeeMonth, setAnnualFeeMonth] = useState('');
  const [plateColor, setPlateColor] = useState<CardPlateColor | null>(null);
  const [plateOrientation, setPlateOrientation] = useState<CardPlateOrientation>('vertical');
  const [plateLabel, setPlateLabel] = useState('');
  const [invalid, setInvalid] = useState<string[]>([]);
  useUnsavedChanges(Boolean(selected || manual || name.trim() || lastFour || paymentAssetId || fundingAssetId || paymentDay || ownerMemberId !== initialOwnerMemberId));
  const accounts = settings.assets.filter((asset) => !asset.inactive && asset.subtype === 'bank_account');
  const busy = searching || discovering || manualBusy;
  const errorMessage = (reason: unknown) => (axios.isAxiosError(reason) && typeof reason.response?.data?.message === 'string' ? reason.response.data.message : '잠시 후 다시 시도해 주세요.');
  const save = useMutation({
    mutationFn: async () => {
      if (!selected) throw new Error('카드 상품을 선택해 주세요.');
      const id = requestId ?? crypto.randomUUID();
      setRequestId(id);
      return apiClient.post(`/ledgers/${ledgerId}/cards`, {
        productId: selected.id,
        ownerMemberId,
        name: name.trim(),
        lastFour,
        paymentAssetId,
        fundingAssetId: selected.cardType === 'debit' ? paymentAssetId : fundingAssetId,
        paymentDay: selected.cardType === 'debit' ? null : Number(paymentDay),
        ...(selected.requiresAnnualFeeMonth ? { annualFeeMonth: annualFeeMonth ? Number(annualFeeMonth) : null } : {}),
        plateColor,
        plateOrientation,
        plateLabel: plateLabel.trim() || null,
        requestId: id
      });
    },
    onSuccess: async () => {
      onClose();
      await Promise.all([queryClient.invalidateQueries({ queryKey: ['ledger-settings', ledgerId] }), queryClient.invalidateQueries({ queryKey: ['ledgers', ledgerId] })]);
      toast({ title: '카드를 등록했어요' });
    },
    onError: (reason: unknown) => {
      if (axios.isAxiosError(reason) && reason.response?.status === 401) return;
      void dialog.alert({ title: '카드를 등록하지 못했어요', description: errorMessage(reason) });
    }
  });

  const discover = async (term: string, logId?: string, showEmptyToast = false) => {
    const normalizedTerm = term.trim().toLowerCase();
    if (showEmptyToast && aiSearchedQueries.has(normalizedTerm)) {
      toast({ title: '같은 검색어로는 더 이상 AI 탐색을 할 수 없어요' });
      return;
    }
    setDiscovering(true);
    try {
      const response = await apiClient.post<CardProductsDto>(`/ledgers/${ledgerId}/card-products/discover`, { query: term, ...(logId ? { searchLogId: logId } : {}) }, { errorNotice: 'handled' });
      const added = response.data.products.filter((item) => !products?.some((current) => current.id === item.id));
      setProducts((previous) => {
        const existing = previous ?? [];
        const next = response.data.products.filter((item) => !existing.some((current) => current.id === item.id));
        return [...next, ...existing];
      });
      if (showEmptyToast) {
        setAiRetried(true);
        setAiSearchedQueries((previous) => {
          const next = new Set(previous);
          next.add(normalizedTerm);
          writeAiSearchedQueries(aiSearchStorageKey, next);
          return next;
        });
      }
      if (showEmptyToast && added.length === 0) {
        toast({ title: '추가로 찾은 카드 상품이 없어요' });
      }
    } catch (reason) {
      if (!(axios.isAxiosError(reason) && reason.response?.status === 401)) {
        toast.destructive({ title: '카드 상품을 찾지 못했어요', description: errorMessage(reason) });
      }
    } finally {
      setDiscovering(false);
    }
  };
  const search = async () => {
    const term = query.trim();
    if (term.length < 2) {
      void dialog.alert({ title: '검색어를 확인해 주세요', description: '두 글자 이상 입력해 주세요.' });
      return;
    }
    if (products !== null && searchedQuery.toLowerCase() === term.toLowerCase() && aiSearchedQueries.has(term.toLowerCase())) {
      toast({ title: '같은 검색어로는 더 이상 검색할 수 없어요' });
      return;
    }
    setSearching(true);
    setProducts(null);
    setHasMore(false);
    setDbLoadedCount(0);
    setAiRetried(false);
    setSearchedQuery(term);
    try {
      const response = await apiClient.get<CardProductsDto>(`/ledgers/${ledgerId}/card-products`, { params: { query: term, offset: 0 }, errorNotice: 'handled' });
      setProducts(response.data.products);
      setHasMore(Boolean(response.data.hasMore));
      setDbLoadedCount(response.data.products.length);
      setInstitutionOnly(response.data.institutionOnly);
      setSearchLogId(response.data.searchLogId);
    } catch (reason) {
      if (!(axios.isAxiosError(reason) && reason.response?.status === 401)) {
        toast.destructive({ title: '카드를 검색하지 못했어요', description: errorMessage(reason) });
      }
    } finally {
      setSearching(false);
    }
  };
  const loadMore = async () => {
    if (!searchedQuery || loadingMore || !hasMore) return;
    setLoadingMore(true);
    try {
      const response = await apiClient.get<CardProductsDto>(`/ledgers/${ledgerId}/card-products`, { params: { query: searchedQuery, offset: dbLoadedCount }, errorNotice: 'handled' });
      setProducts((previous) => {
        const existing = previous ?? [];
        const appended = response.data.products.filter((item) => !existing.some((current) => current.id === item.id));
        return [...existing, ...appended];
      });
      setHasMore(Boolean(response.data.hasMore));
      setDbLoadedCount((previous) => previous + response.data.products.length);
    } catch (reason) {
      if (!(axios.isAxiosError(reason) && reason.response?.status === 401)) {
        toast.destructive({ title: '카드를 더 불러오지 못했어요', description: errorMessage(reason) });
      }
    } finally {
      setLoadingMore(false);
    }
  };
  const analyzeManual = async () => {
    if (!manualDraft.files.length && !manualDraft.sourceText.trim()) {
      void dialog.alert({ title: '자료를 입력해 주세요', description: '상품설명서 파일이나 카드 설명 문구를 입력해 주세요.' });
      return;
    }
    setManualBusy(true);
    try {
      const totalBytes = manualDraft.files.reduce((sum, file) => sum + file.size, 0);
      if (totalBytes > MAX_UPLOAD_TOTAL_BYTES) {
        void dialog.alert({ title: '첨부 용량을 초과했어요', description: '첨부 파일은 합산 4MB 이하만 분석할 수 있어요.' });
        return;
      }
      const formData = new FormData();
      if (query.trim()) formData.append('query', query.trim());
      if (manualDraft.sourceText.trim()) formData.append('sourceText', manualDraft.sourceText.trim());
      for (const file of manualDraft.files) formData.append('files', file);
      const response = await apiClient.post<ManualCardAnalysisDto>(`/ledgers/${ledgerId}/card-products/analyze-manual`, formData, { errorNotice: 'handled' });
      setManualDraft((prev) => ({ ...prev, ...applyAnalysisToDraft(response.data) }));
      setManualInvalid(new Set());
    } catch (reason) {
      if (!(axios.isAxiosError(reason) && reason.response?.status === 401)) {
        toast.destructive({ title: '카드 자료를 분석하지 못했어요', description: errorMessage(reason) });
      }
    } finally {
      setManualBusy(false);
    }
  };
  const confirmManual = async () => {
    const errors: string[] = [];
    const nextInvalid = new Set<string>();
    const resolvedIssuer = manualDraft.issuer === '기타' ? manualDraft.customIssuer.trim() : manualDraft.issuer.trim();
    if (!manualDraft.name.trim()) {
      nextInvalid.add('draftName');
      errors.push('카드 상품명을 입력해 주세요.');
    }
    if (!manualDraft.issuer) {
      nextInvalid.add('draftIssuer');
      errors.push('카드사를 선택해 주세요.');
    } else if (manualDraft.issuer === '기타' && !manualDraft.customIssuer.trim()) {
      nextInvalid.add('draftCustomIssuer');
      errors.push('카드사 이름을 입력해 주세요.');
    }
    if (!manualDraft.cardType) {
      nextInvalid.add('draftKind');
      errors.push('카드 종류를 선택해 주세요.');
    }
    const ruleValidation = validateDraftPerformanceRules(manualDraft.rules);
    if (ruleValidation.errors.length > 0) {
      errors.push(...ruleValidation.errors);
      for (const field of ruleValidation.invalidFields) nextInvalid.add(field);
    }
    if (errors.length > 0) {
      setManualInvalid(nextInvalid);
      void showValidationAlert(errors, '카드 정보를 확인해 주세요');
      return;
    }
    setManualBusy(true);
    try {
      const response = await apiClient.post<CardProductDto>(
        `/ledgers/${ledgerId}/card-products/manual`,
        {
          name: manualDraft.name.trim(),
          issuer: resolvedIssuer,
          cardType: manualDraft.cardType as 'credit' | 'debit',
          installmentRule: manualDraft.installmentRule,
          performanceRules: manualDraft.rules.map((rule) => ({
            period: rule.period,
            anchorMonth: rule.period === CARD_RULE_PERIODS.ANCHOR_YEAR ? (rule.anchorMonth ?? 1) : null,
            tiers: rule.period === CARD_NO_PERFORMANCE_PERIOD ? [] : rule.tiers.map((tier) => ({ threshold: tier.threshold ?? 0, benefit: tier.benefit.trim() }))
          })),
          exclusionText: manualDraft.exclusionText.trim() || null,
          benefitDescription: manualDraft.benefitDescription.trim() || null
        },
        { errorNotice: 'handled' }
      );
      select(response.data);
    } catch (reason) {
      if (!(axios.isAxiosError(reason) && reason.response?.status === 401)) {
        toast.destructive({ title: '직접 등록 상품을 저장하지 못했어요', description: errorMessage(reason) });
      }
    } finally {
      setManualBusy(false);
    }
  };
  const select = (product: CardProductDto) => {
    setSelected(product);
    setName(product.name);
    setLastFour('');
    setPaymentAssetId('');
    setFundingAssetId('');
    setPaymentDay(product.cardType === 'credit' ? getDefaultCardPaymentDay(product.issuer, settings.cardDefaultPaymentDayByIssuer) : '');
    setAnnualFeeMonth('');
    setInvalid([]);
    setRequestId(null);
  };
  const submit = () => {
    if (!selected || save.isPending) return;
    const fields = [
      ...(!ownerOptions.some((owner) => owner.value === ownerMemberId) ? ['ownerMemberId'] : []),
      ...(!name.trim() ? ['name'] : []),
      ...(!/^(?:\d{4})?$/.test(lastFour) ? ['lastFour'] : []),
      ...(!paymentAssetId ? ['paymentAssetId'] : []),
      ...(selected.cardType === 'credit' && !fundingAssetId ? ['fundingAssetId'] : []),
      ...(selected.cardType === 'credit' && (!/^\d+$/.test(paymentDay) || Number(paymentDay) < 1 || Number(paymentDay) > 31) ? ['paymentDay'] : [])
    ];
    if (fields.length) {
      setInvalid(fields);
      const messages: Record<string, string> = {
        ownerMemberId: '구성원을 선택해 주세요.',
        name: '카드 표시명을 입력해 주세요.',
        lastFour: '카드 번호 마지막 4자리는 숫자 4자리로 입력하거나 비워 주세요.',
        paymentAssetId: '결제 계좌를 선택해 주세요.',
        fundingAssetId: '결제 대금 출금 계좌를 선택해 주세요.',
        paymentDay: '결제일을 확인해 주세요.'
      };
      void showValidationAlert(fields.map((field) => messages[field]).filter((message): message is string => Boolean(message)));
      return;
    }
    save.mutate();
  };
  const changeField = (field: keyof CardDetailsFormValue, nextValue: string) => {
    const setters: Record<keyof CardDetailsFormValue, (value: string) => void> = {
      name: setName,
      ownerMemberId: setOwnerMemberId,
      lastFour: setLastFour,
      paymentAssetId: setPaymentAssetId,
      fundingAssetId: setFundingAssetId,
      paymentDay: setPaymentDay,
      annualFeeMonth: setAnnualFeeMonth
    };
    setters[field](nextValue);
    setRequestId(null);
    setInvalid((previous) => previous.filter((item) => item !== field));
  };
  return (
    <ResponsiveOverlay
      open
      onOpenChange={(open) => {
        if (!open && !save.isPending && !busy) onClose();
      }}
    >
      <ResponsiveOverlayContent size="lg" preventOutsideDismiss>
        <ResponsiveOverlayHeader>
          <div className="flex items-center gap-1.5">
            {selected || manual ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label="이전"
                disabled={save.isPending || manualBusy}
                onClick={() => (selected ? setSelected(null) : manualDraft.stage === 'review' ? setManualDraft((prev) => ({ ...prev, stage: 'files' })) : setManual(false))}
                className="-ml-2 size-8 shrink-0 px-0 text-muted-foreground hover:text-foreground"
              >
                <ArrowLeft aria-hidden="true" className="size-4" />
              </Button>
            ) : null}
            <ResponsiveOverlayTitle>카드 등록</ResponsiveOverlayTitle>
          </div>
          <ResponsiveOverlayDescription>
            {selected
              ? '카드 표시명과 결제 정보를 입력해 주세요.'
              : manual
                ? manualDraft.stage === 'files'
                  ? '상품설명서를 첨부하거나 카드 설명 문구를 입력해 주세요.'
                  : 'AI가 정제한 카드 정보를 확인하고 수정해 주세요.'
                : '카드 상품명이나 카드사·증권사 이름으로 찾아요.'}
          </ResponsiveOverlayDescription>
          <ol aria-label="카드 등록 단계" className={cn('mt-2 grid gap-1.5', manual ? 'grid-cols-3' : 'grid-cols-2')}>
            {(manual ? ['1. 자료 입력', '2. 초안 확인', '3. 내 카드 설정'] : ['1. 카드 선택', '2. 내 카드 설정']).map((stepLabel, index) => {
              const activeStep = manual ? (selected ? 2 : manualDraft.stage === 'review' ? 1 : 0) : Number(Boolean(selected));
              return (
                <li
                  key={stepLabel}
                  aria-current={activeStep === index ? 'step' : undefined}
                  className={cn(
                    'rounded-lg border px-2 py-1.5 text-center text-[11px] font-semibold sm:text-xs',
                    activeStep === index
                      ? 'border-primary bg-primary-tint text-primary'
                      : activeStep > index
                        ? 'border-positive/40 bg-positive-tint/60 text-positive'
                        : 'border-border bg-muted/40 text-muted-foreground'
                  )}
                >
                  {stepLabel}
                </li>
              );
            })}
          </ol>
        </ResponsiveOverlayHeader>
        <ResponsiveOverlayBody sheetClassName="gap-4" dialogClassName="gap-4">
          {!selected && manual ? (
            <ManualCardRegistrationStep
              draft={manualDraft}
              setDraft={setManualDraft}
              busy={manualBusy}
              invalidFields={manualInvalid}
              onClearInvalid={(key) =>
                setManualInvalid((prev) => {
                  if (!prev.has(key)) return prev;
                  const next = new Set(prev);
                  next.delete(key);
                  return next;
                })
              }
            />
          ) : !selected ? (
            <>
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3">
                <div className="flex min-w-0 flex-col gap-1.5">
                  <label htmlFor="registration-query" className="text-xs font-semibold text-foreground">
                    카드 검색
                  </label>
                  <Input
                    id="registration-query"
                    placeholder="상품명, 카드사 또는 증권사 이름"
                    maxLength={80}
                    value={query}
                    disabled={busy}
                    onChange={(event) => {
                      setQuery(event.target.value);
                      setProducts(null);
                    }}
                    onKeyDown={(event) => {
                      if (event.key !== 'Enter' || event.nativeEvent.isComposing || busy) return;
                      if (products !== null && !aiRetried && !institutionOnly && query.trim() === searchedQuery && !aiSearchedQueries.has(searchedQuery.toLowerCase())) {
                        void discover(searchedQuery, searchLogId, true);
                      } else {
                        void search();
                      }
                    }}
                  />
                </div>
                {products !== null && !aiRetried && !institutionOnly && query.trim() === searchedQuery && !aiSearchedQueries.has(searchedQuery.toLowerCase()) ? (
                  <Button type="button" variant="primary" size="lg" className="justify-self-start" disabled={busy} onClick={() => void discover(searchedQuery, searchLogId, true)}>
                    <Sparkles className="size-4" /> AI로 더 찾기
                  </Button>
                ) : (
                  <Button type="button" variant="primary" size="lg" className="justify-self-start" disabled={busy} onClick={() => void search()}>
                    <Search className="size-4" /> 검색
                  </Button>
                )}
              </div>
              {busy ? (
                <div role="status" className="flex items-start gap-2.5 rounded-lg border border-border bg-muted/30 px-3.5 py-3 text-sm">
                  <Loader2 aria-hidden="true" className="mt-0.5 size-4 shrink-0 animate-spin text-primary" />
                  <div className="min-w-0">
                    <p className="font-medium text-foreground">{discovering ? 'AI가 상품 정보를 찾고 있어요.' : '등록된 카드 상품을 검색하고 있어요.'}</p>
                    {discovering ? <p className="mt-0.5 text-xs text-muted-foreground">카드사 페이지와 상품설명서를 확인하는 중이라 최대 1~2분 정도 걸릴 수 있어요.</p> : null}
                  </div>
                </div>
              ) : null}
              {!busy && products ? (
                <div className="flex flex-col gap-2">
                  {products.length ? (
                    <div className="divide-y divide-border overflow-hidden rounded-lg border border-border">
                      {products.map((product) => (
                        <div key={product.id} className="flex items-center justify-between gap-3 px-3 py-2.5">
                          <div className="min-w-0 flex-1">
                            <strong className="block text-sm text-foreground">{product.name}</strong>
                            <p className="mt-0.5 text-xs text-muted-foreground">
                              {product.issuer}
                              {product.partner ? ` · ${product.partner} 제휴` : ''} · {getCardTypeLabel(product.cardType)}
                              {product.edition ? ` · ${product.edition}` : ''}
                            </p>
                            {product.sourceUrl?.startsWith('https://') ? (
                              <a className="text-xs underline" href={product.sourceUrl} target="_blank" rel="noreferrer">
                                {product.sourceUrl.includes('web.archive.org/web/')
                                  ? `${
                                      product.sourceUrl
                                        .match(/\/web\/(\d{4})(\d{2})(\d{2})/)
                                        ?.slice(1)
                                        .join('-') ?? ''
                                    } 보존 자료 · 현재 조건 확인 필요`
                                  : product.sourceUrl.includes('card-gorilla.com/')
                                    ? '카드고릴라 안내'
                                    : '카드사 안내'}
                              </a>
                            ) : null}
                          </div>
                          <Button type="button" size="sm" variant="outline" className="shrink-0" onClick={() => select(product)}>
                            선택
                          </Button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="rounded-lg border border-dashed border-border-strong px-3 py-4 text-center text-xs text-muted-foreground">
                      {institutionOnly
                        ? '검색 결과가 없어요. 카드사·증권사 이름만으로는 AI 탐색을 할 수 없으니 카드 상품명을 함께 입력해 주세요.'
                        : !aiRetried && !aiSearchedQueries.has(searchedQuery.toLowerCase())
                          ? '검색 결과가 없어요. "AI로 더 찾기"나 "직접 등록"을 이용해 보세요.'
                          : '검색 결과가 없어요. "직접 등록"을 이용해 보세요.'}
                    </p>
                  )}
                  {hasMore ? (
                    <Button type="button" variant="outline" size="sm" className="w-full" disabled={loadingMore} onClick={() => void loadMore()}>
                      {loadingMore ? <Loader2 aria-hidden="true" className="size-4 animate-spin" /> : null}더 불러오기
                    </Button>
                  ) : null}
                </div>
              ) : null}
            </>
          ) : (
            <div className="flex flex-col gap-3">
              <CardDetailsFields
                ledgerId={ledgerId}
                value={{ name, ownerMemberId, lastFour, paymentAssetId, fundingAssetId, paymentDay, annualFeeMonth }}
                cardType={selected.cardType}
                ownerOptions={ownerOptions}
                ownerDisabled={role === 'member' || ownerOptions.length <= 1}
                accountOptions={accounts.map(({ id, name: accountName, ownerMemberId: accountOwnerId }) => ({ value: id, label: accountName, ownerMemberId: accountOwnerId }))}
                paymentDayOptions={getCardPaymentDayOptions(selected.issuer, settings.cardPaymentDaysByIssuer, settings.cardBillingPeriodsByIssuer)}
                showAnnualFeeMonth={selected.requiresAnnualFeeMonth}
                invalid={invalid}
                showSelectPlaceholders
                onChange={changeField}
              />
              <CardPlateStylePicker
                issuer={selected.issuer}
                last4={lastFour}
                cardType={selected.cardType === 'debit' ? 'debit' : 'credit'}
                color={plateColor}
                orientation={plateOrientation}
                label={plateLabel}
                onColorChange={setPlateColor}
                onOrientationChange={setPlateOrientation}
                onLabelChange={setPlateLabel}
              />
            </div>
          )}
        </ResponsiveOverlayBody>
        <ResponsiveOverlayFooter>
          {selected ? (
            <>
              <Button type="button" variant="outline" disabled={save.isPending} onClick={onClose}>
                취소
              </Button>
              <Button type="button" variant="primary" disabled={save.isPending} onClick={submit}>
                {save.isPending ? '등록 중…' : '등록'}
              </Button>
            </>
          ) : manual ? (
            <>
              <Button type="button" variant="outline" disabled={manualBusy} onClick={onClose}>
                취소
              </Button>
              {manualDraft.stage === 'files' ? (
                <Button type="button" variant="primary" disabled={manualBusy || (!manualDraft.files.length && !manualDraft.sourceText.trim())} onClick={() => void analyzeManual()}>
                  분석
                </Button>
              ) : (
                <Button type="button" variant="primary" disabled={manualBusy} onClick={() => void confirmManual()}>
                  확인
                </Button>
              )}
            </>
          ) : (
            <>
              <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
                취소
              </Button>
              {!busy && products ? (
                <Button
                  type="button"
                  variant="soft"
                  onClick={() => {
                    setManual(true);
                    setManualDraft(INITIAL_MANUAL_DRAFT);
                    setManualInvalid(new Set());
                  }}
                >
                  <FileText className="size-4" /> 직접 등록
                </Button>
              ) : null}
            </>
          )}
        </ResponsiveOverlayFooter>
      </ResponsiveOverlayContent>
    </ResponsiveOverlay>
  );
};
