'use client';

import { CARD_INSTALLMENT_RULE_OPTIONS } from '@repo/domain';
import {
  ResponsiveOverlay,
  ResponsiveOverlayBody,
  ResponsiveOverlayContent,
  ResponsiveOverlayDescription,
  ResponsiveOverlayFooter,
  ResponsiveOverlayHeader,
  ResponsiveOverlayTitle,
  toast
} from '@repo/ui-composition';
import { Button, Input, NoticeBox, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, cn } from '@repo/ui-core';
import { FileText, Search, Sparkles, Trash2, Upload } from 'lucide-react';
import { useRef, useState } from 'react';

import { CardPerformanceRulesEditor, normalizePerformanceRules, validatePerformanceRules, type DraftPerformanceRule } from '@/previews/settings/CardPerformanceRulesEditor';
import { PaymentAccountLabel } from '@/previews/settings/PaymentAccountLabel';
import { TransferAccountLabel } from '@/previews/settings/TransferAccountLabel';
import { CARD_CATALOG_PRODUCTS, type CardProductTemplate, type CardRuleInstallment, type LedgerAssetRecord, type LedgerCardRecord } from '@/previews/settings/settings-model';
import { showValidationAlert } from '@/shared/design-validation';

const ISSUER_OPTIONS = ['KB국민카드', '신한카드', '삼성카드', '현대카드', '롯데카드', '하나카드', '우리카드', 'NH농협카드', 'BC바로카드', '기타'] as const;
const MAX_UPLOAD_FILES = 5;
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const ALLOWED_UPLOAD_TYPES = new Set(['application/pdf', 'image/png', 'image/jpeg', 'image/webp']);
const EMPTY_DRAFT_RULES: DraftPerformanceRule[] = [{ id: 'rule-0', period: '실적 조건 없음', anchorMonth: null, tiers: [] }];

export const SettingsCardRegistrationOverlay = ({
  open,
  onOpenChange,
  owners,
  assets,
  onComplete
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  owners: readonly string[];
  assets: readonly LedgerAssetRecord[];
  onComplete: (card: LedgerCardRecord) => void;
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState<0 | 1>(0);
  const [query, setQuery] = useState('');
  const [manual, setManual] = useState(false);
  const [manualStage, setManualStage] = useState<'files' | 'review'>('files');
  const [files, setFiles] = useState<File[]>([]);
  const [sourceText, setSourceText] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [draftName, setDraftName] = useState('');
  const [draftIssuer, setDraftIssuer] = useState('');
  const [draftCustomIssuer, setDraftCustomIssuer] = useState('');
  const [draftKind, setDraftKind] = useState<'' | 'credit' | 'debit'>('');
  const [draftInstallmentRule, setDraftInstallmentRule] = useState<CardRuleInstallment>('승인월 전액 반영');
  const [draftRules, setDraftRules] = useState<DraftPerformanceRule[]>(EMPTY_DRAFT_RULES);
  const [draftIssuedAt, setDraftIssuedAt] = useState('');
  const [draftExclusionText, setDraftExclusionText] = useState('');
  const [draftBenefitText, setDraftBenefitText] = useState('');
  const [searchDone, setSearchDone] = useState(false);
  const [products, setProducts] = useState<CardProductTemplate[]>([]);
  const [aiRetried, setAiRetried] = useState(false);
  const [searchedQuery, setSearchedQuery] = useState('');
  const [aiSearchedQueries, setAiSearchedQueries] = useState<Set<string>>(() => new Set());

  const [product, setProduct] = useState<CardProductTemplate | null>(null);
  const [label, setLabel] = useState('');
  const [last4, setLast4] = useState('');
  const [owner, setOwner] = useState(owners[0] ?? '영수');
  const [paymentAccountId, setPaymentAccountId] = useState('');
  const [transferSourceAccountId, setTransferSourceAccountId] = useState('');
  const [dueDay, setDueDay] = useState('14');
  const [invalidFields, setInvalidFields] = useState<Set<string>>(() => new Set());

  const resetAll = () => {
    setStep(0);
    setQuery('');
    setManual(false);
    setManualStage('files');
    setFiles([]);
    setSourceText('');
    setIsDragging(false);
    setDraftName('');
    setDraftIssuer('');
    setDraftCustomIssuer('');
    setDraftKind('');
    setDraftInstallmentRule('승인월 전액 반영');
    setDraftRules(EMPTY_DRAFT_RULES);
    setDraftIssuedAt('');
    setDraftExclusionText('');
    setDraftBenefitText('');
    setSearchDone(false);
    setSearchedQuery('');
    setProducts([]);
    setAiRetried(false);
    setProduct(null);
    setLabel('');
    setLast4('');
    setOwner(owners[0] ?? '영수');
    setPaymentAccountId('');
    setTransferSourceAccountId('');
    setDueDay('14');
    setInvalidFields(new Set());
  };

  const clearInvalid = (fieldKey: string) => {
    setInvalidFields((prev) => {
      if (!prev.has(fieldKey)) return prev;
      const next = new Set(prev);
      next.delete(fieldKey);
      return next;
    });
  };

  const activeLiquidAccounts = assets.filter((item) => !item.deletedAt && !item.inactive && item.group === 'cash-liquid' && item.typeLabel !== '현금');
  const ownerAccounts = activeLiquidAccounts.filter((item) => item.owner === owner);
  const selectableAccounts = ownerAccounts.length > 0 ? ownerAccounts : activeLiquidAccounts;

  const normalizedQuery = query.trim().toLowerCase().replace(/\s+/g, '');
  const institutionNames = ['KB국민카드', '신한카드', '삼성카드', '현대카드', '롯데카드', '하나카드', '우리카드', 'NH농협카드', 'BC카드', '미래에셋증권', '삼성증권', '예시증권'];
  const isInstitutionOnly = [
    ...institutionNames,
    ...CARD_CATALOG_PRODUCTS.flatMap((item) => [item.issuer, ...(item.partner && /(?:카드|증권|은행|캐피탈|저축은행|생명|화재|보험)$/.test(item.partner.trim()) ? [item.partner] : [])])
  ].some((name) => {
    const normalized = name.toLowerCase().replace(/\s+/g, '');
    return normalizedQuery === normalized || (normalized.length > 2 && normalizedQuery === normalized.replace(/(카드|증권|은행)$/, ''));
  });
  const catalogMatches = CARD_CATALOG_PRODUCTS.filter((item) =>
    `${item.name} ${item.issuer} ${item.partner ?? ''} ${item.kind === 'credit' ? '신용' : '체크'}`.toLowerCase().replace(/\s+/g, '').includes(normalizedQuery)
  );

  const handleSelectProduct = (selected: CardProductTemplate) => {
    const defaultOwner = owners[0] ?? '영수';
    const candidateAccounts = activeLiquidAccounts.filter((item) => item.owner === defaultOwner);
    const defaultPool = candidateAccounts.length > 0 ? candidateAccounts : activeLiquidAccounts;
    const defaultPaymentAcc = defaultPool[0]?.id ?? '';

    setOwner(defaultOwner);
    setProduct(selected);
    setLabel(selected.name);
    setPaymentAccountId(defaultPaymentAcc);
    setTransferSourceAccountId(defaultPaymentAcc);
    setInvalidFields(new Set());
    setStep(1);
  };

  const handleOwnerChange = (nextOwner: string) => {
    const candidateAccounts = activeLiquidAccounts.filter((item) => item.owner === nextOwner);
    const pool = candidateAccounts.length > 0 ? candidateAccounts : activeLiquidAccounts;
    const nextPaymentAcc = pool.some((item) => item.id === paymentAccountId) ? paymentAccountId : (pool[0]?.id ?? '');
    const nextTransferAcc = pool.some((item) => item.id === transferSourceAccountId) ? transferSourceAccountId : nextPaymentAcc;
    setOwner(nextOwner);
    setPaymentAccountId(nextPaymentAcc);
    setTransferSourceAccountId(nextTransferAcc);
  };

  const buildAiCandidates = (keyword: string): CardProductTemplate[] => [
    {
      id: `ai-credit-${keyword}`,
      name: `${keyword} (신용)`,
      issuer: '신한카드',
      kind: 'credit',
      edition: '',
      source: 'ai-pending',
      verifiedAt: '2026.11.24',
      installmentRule: '확인 필요',
      exclusionText: '아파트 관리비, 국세 · 지방세 · 4대보험',
      performanceRules: [{ period: '전월 1일~말일', tiers: [{ threshold: 300000, benefit: '', limit: 0, limitUnit: '원' }] }]
    },
    {
      id: `ai-debit-${keyword}`,
      name: `${keyword} (체크)`,
      issuer: '신한카드',
      kind: 'debit',
      edition: '',
      source: 'ai-pending',
      verifiedAt: '2026.11.24',
      exclusionText: '아파트 관리비, 국세 · 지방세 · 4대보험',
      performanceRules: [{ period: '전월 1일~말일', tiers: [{ threshold: 300000, benefit: '', limit: 0, limitUnit: '원' }] }]
    }
  ];

  const handleSearchCatalog = () => {
    const term = query.trim();
    if (term.length < 2) {
      setInvalidFields(new Set(['query']));
      void showValidationAlert(['두 글자 이상 입력해 주세요.'], '검색할 수 없어요');
      return;
    }
    if (searchDone && searchedQuery.toLowerCase() === term.toLowerCase() && aiSearchedQueries.has(term.toLowerCase())) {
      toast({ title: '같은 검색어로는 더 이상 검색할 수 없어요' });
      return;
    }
    setProducts(catalogMatches);
    setSearchedQuery(term);
    setSearchDone(true);
    setAiRetried(false);
  };

  const handleRetryAi = () => {
    const term = searchedQuery || query.trim();
    const normalizedTerm = term.toLowerCase();
    if (aiRetried || aiSearchedQueries.has(normalizedTerm)) {
      toast({ title: '같은 검색어로는 더 이상 AI 탐색을 할 수 없어요' });
      return;
    }
    if (isInstitutionOnly) {
      setInvalidFields(new Set(['query']));
      void showValidationAlert(['카드사·증권사·은행 이름만으로는 AI 탐색을 할 수 없어요. 카드 상품명을 함께 입력해 주세요.'], '상품명을 함께 입력해 주세요');
      return;
    }
    const existingIds = new Set(products.map((item) => item.id));
    const candidates = buildAiCandidates(term).filter((item) => !existingIds.has(item.id));
    if (candidates.length > 0) {
      setProducts((prev) => [...candidates, ...prev]);
    } else {
      toast({ title: '추가로 찾은 카드 상품이 없어요' });
    }
    setAiRetried(true);
    setAiSearchedQueries((prev) => {
      const next = new Set(prev);
      next.add(normalizedTerm);
      return next;
    });
  };

  const handleAddFiles = (picked: File[]) => {
    if (!picked.length) return;
    const errors: string[] = [];
    const valid: File[] = [];
    for (const file of picked) {
      if (!ALLOWED_UPLOAD_TYPES.has(file.type)) {
        errors.push(`${file.name}: PDF, PNG, JPG, WEBP 파일만 첨부할 수 있어요.`);
        continue;
      }
      if (file.size > MAX_UPLOAD_BYTES) {
        errors.push(`${file.name}: 파일당 10MB 이하만 첨부할 수 있어요.`);
        continue;
      }
      valid.push(file);
    }
    if (files.length + valid.length > MAX_UPLOAD_FILES) {
      errors.push(`최대 ${MAX_UPLOAD_FILES}개까지 첨부할 수 있어요.`);
    }
    if (errors.length > 0) void showValidationAlert(errors);
    if (valid.length > 0) {
      setFiles((previous) => [...previous, ...valid].slice(0, MAX_UPLOAD_FILES));
    }
  };

  const handleAnalyzeSource = () => {
    if (!files.length && !sourceText.trim()) {
      void showValidationAlert(['분석할 상품설명서 파일이나 카드 설명 문구를 입력해 주세요.']);
      return;
    }
    setInvalidFields(new Set());
    setDraftName(query.trim() && !isInstitutionOnly ? query.trim() : '예시 카드');
    setDraftIssuer('신한카드');
    setDraftCustomIssuer('');
    setDraftKind('credit');
    setDraftInstallmentRule('승인월 전액 반영');
    setDraftRules([{ id: 'rule-0', period: '전월 1일~말일', anchorMonth: null, tiers: [{ id: 'tier-0', threshold: 300000, benefit: '온라인 쇼핑 5% 할인', limit: 10000, limitUnit: '원' }] }]);
    setDraftIssuedAt('');
    setDraftExclusionText('국세, 지방세, 아파트관리비, 무이자할부');
    setDraftBenefitText('[온라인 쇼핑]\n- 전월 실적 30만원 이상 시 5% 할인');
    setManualStage('review');
  };

  const handleConfirmManualDraft = () => {
    const errors: string[] = [];
    const nextInvalid = new Set<string>();
    const resolvedIssuer = draftIssuer === '기타' ? draftCustomIssuer.trim() : draftIssuer.trim();

    if (!draftName.trim()) {
      nextInvalid.add('draftName');
      errors.push('카드 상품명을 입력해 주세요.');
    }
    if (!draftIssuer) {
      nextInvalid.add('draftIssuer');
      errors.push('카드사를 선택해 주세요.');
    } else if (draftIssuer === '기타' && !draftCustomIssuer.trim()) {
      nextInvalid.add('draftCustomIssuer');
      errors.push('카드사 이름을 입력해 주세요.');
    }
    if (!draftKind) {
      nextInvalid.add('draftKind');
      errors.push('카드 종류를 선택해 주세요.');
    }
    const ruleValidation = validatePerformanceRules(draftRules, draftIssuedAt);
    if (ruleValidation.errors.length > 0) {
      errors.push(...ruleValidation.errors);
      for (const field of ruleValidation.invalidFields) nextInvalid.add(field);
    }
    if (errors.length > 0) {
      setInvalidFields(nextInvalid);
      void showValidationAlert(errors);
      return;
    }

    handleSelectProduct({
      id: `manual-${Date.now()}`,
      name: draftName.trim(),
      issuer: resolvedIssuer,
      kind: draftKind as 'credit' | 'debit',
      edition: '',
      source: 'ai-pending',
      verifiedAt: '',
      installmentRule: draftKind === 'credit' ? draftInstallmentRule : undefined,
      exclusionText: draftExclusionText.trim() || '확인 필요',
      performanceRules: normalizePerformanceRules(draftRules),
      benefitGuide: draftBenefitText.trim() ? [{ title: '혜택 안내', description: draftBenefitText.trim() }] : []
    });
  };

  const handleSubmitCard = () => {
    if (!product) return;
    const errors: string[] = [];
    const nextInvalid = new Set<string>();
    const trimmedLabel = label.trim();
    const trimmedLast4 = last4.trim();

    if (!trimmedLabel) {
      nextInvalid.add('label');
      errors.push('카드 표시명을 입력해 주세요.');
    }
    if (!/^[0-9]{4}$/.test(trimmedLast4)) {
      nextInvalid.add('last4');
      errors.push('카드번호 마지막 4자리를 숫자 4자리로 입력해 주세요.');
    }
    if (!paymentAccountId) {
      nextInvalid.add('paymentAccountId');
      errors.push(product.kind === 'credit' ? '카드대금 결제 계좌를 선택해 주세요.' : '일반 결제 출금 계좌를 선택해 주세요.');
    }
    if (product.kind === 'credit') {
      if (!transferSourceAccountId) {
        nextInvalid.add('transferSourceAccountId');
        errors.push('송금 계좌를 선택해 주세요.');
      }
      if (!dueDay) {
        nextInvalid.add('dueDay');
        errors.push('신용카드 결제일을 선택해 주세요.');
      }
    }
    if (errors.length > 0) {
      setInvalidFields(nextInvalid);
      void showValidationAlert(errors);
      return;
    }

    const normalizedRules = product.performanceRules.map((rule, index) => ({
      ...rule,
      id: `rule-${index}`,
      tiers: rule.tiers.map((tier, tierIndex) => ({ ...tier, id: `tier-${index}-${tierIndex}` }))
    }));

    const newCard: LedgerCardRecord = {
      id: `card-${Date.now()}`,
      productId: product.id,
      productName: product.name,
      issuer: product.issuer,
      kind: product.kind,
      edition: product.edition,
      label: trimmedLabel,
      last4: trimmedLast4,
      owner,
      paymentAccountId,
      transferSourceAccountId: product.kind === 'credit' ? transferSourceAccountId : paymentAccountId,
      dueDay: product.kind === 'credit' ? dueDay : '',
      officialUrl: product.officialUrl,
      benefitGuide: product.benefitGuide,
      inactive: false,
      conditionSource: product.source,
      verifiedAt: product.verifiedAt ? product.verifiedAt.slice(5) : '',
      installmentRule: product.kind === 'credit' ? product.installmentRule : undefined,
      exclusionText: product.exclusionText,
      performanceRules: normalizedRules
    };

    onComplete(newCard);
    resetAll();
    onOpenChange(false);
  };

  const stepLabels = manual ? ['1. 자료 입력', '2. 초안 확인', '3. 내 카드 설정'] : ['1. 카드 선택', '2. 내 카드 설정'];
  const activeStep = manual ? (step === 1 ? 2 : manualStage === 'review' ? 1 : 0) : step;

  return (
    <ResponsiveOverlay
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) resetAll();
        onOpenChange(nextOpen);
      }}
    >
      <ResponsiveOverlayContent size="lg" preventOutsideDismiss>
        <ResponsiveOverlayHeader className="pr-0">
          <ResponsiveOverlayTitle className="pr-7">카드 등록</ResponsiveOverlayTitle>
          <ResponsiveOverlayDescription className="pr-7">
            {step === 1
              ? '카드 표시명과 결제 정보를 입력해 주세요.'
              : manual
                ? manualStage === 'files'
                  ? '상품설명서를 첨부하거나 카드 설명 문구를 입력해 주세요.'
                  : 'AI가 정제한 카드 정보를 확인하고 수정해 주세요.'
                : '카드 상품명이나 카드사·증권사 이름으로 찾아요.'}
          </ResponsiveOverlayDescription>
          <ol aria-label="카드 등록 단계" className={cn('mt-2 grid gap-1.5', manual ? 'grid-cols-3' : 'grid-cols-2')}>
            {stepLabels.map((stepLabel, index) => {
              const active = activeStep === index;
              const completed = activeStep > index;
              return (
                <li
                  key={stepLabel}
                  aria-current={active ? 'step' : undefined}
                  className={cn(
                    'rounded-lg border px-2 py-1.5 text-center text-[11px] font-semibold tabular-nums sm:text-xs',
                    active ? 'border-primary bg-primary-tint text-primary' : completed ? 'border-positive/40 bg-positive-tint/60 text-positive' : 'border-border bg-muted/40 text-muted-foreground'
                  )}
                >
                  {stepLabel}
                </li>
              );
            })}
          </ol>
        </ResponsiveOverlayHeader>

        <ResponsiveOverlayBody sheetClassName="gap-4" dialogClassName="gap-4">
          {step === 0 && !manual ? (
            <>
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3">
                <div className="flex min-w-0 flex-col gap-1.5">
                  <label htmlFor="reg-card-query" className="text-xs font-semibold text-foreground">
                    카드 검색
                  </label>
                  <Input
                    id="reg-card-query"
                    placeholder="상품명, 카드사 또는 증권사 이름"
                    value={query}
                    invalid={invalidFields.has('query')}
                    onChange={(event) => {
                      setQuery(event.target.value);
                      setSearchDone(false);
                      setProducts([]);
                      setAiRetried(false);
                      clearInvalid('query');
                    }}
                    onKeyDown={(event) => {
                      if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
                      if (searchDone && !aiRetried && !isInstitutionOnly && query.trim() === searchedQuery && !aiSearchedQueries.has(searchedQuery.toLowerCase())) {
                        handleRetryAi();
                      } else {
                        handleSearchCatalog();
                      }
                    }}
                  />
                </div>
                {searchDone && !aiRetried && !isInstitutionOnly && query.trim() === searchedQuery && !aiSearchedQueries.has(searchedQuery.toLowerCase()) ? (
                  <Button type="button" variant="primary" size="lg" className="justify-self-start" onClick={handleRetryAi}>
                    <Sparkles className="size-4" /> AI로 더 찾기
                  </Button>
                ) : (
                  <Button type="button" variant="primary" size="lg" className="justify-self-start" onClick={handleSearchCatalog}>
                    <Search className="size-4" /> 검색
                  </Button>
                )}
              </div>

              {searchDone ? (
                <div className="flex flex-col gap-2">
                  {products.length > 0 ? (
                    <div className="divide-y divide-border overflow-hidden rounded-lg border border-border">
                      {products.map((item) => (
                        <div key={item.id} className="flex items-center justify-between gap-3 px-3 py-2.5">
                          <div className="min-w-0 flex-1">
                            <strong className="block text-sm text-foreground">{item.name}</strong>
                            <p className="mt-0.5 text-xs text-muted-foreground">
                              {item.issuer}
                              {item.partner ? ` · ${item.partner} 제휴` : ''} · {item.kind === 'credit' ? '신용카드' : '체크카드'}
                              {item.edition ? ` · ${item.edition}` : ''}
                            </p>
                          </div>
                          <Button type="button" size="sm" variant="outline" className="shrink-0" onClick={() => handleSelectProduct(item)}>
                            선택
                          </Button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="rounded-lg border border-dashed border-border-strong px-3 py-4 text-center text-xs text-muted-foreground">
                      {isInstitutionOnly
                        ? '검색 결과가 없어요. 카드사·증권사 이름만으로는 AI 탐색을 할 수 없으니 카드 상품명을 함께 입력해 주세요.'
                        : !aiRetried && !aiSearchedQueries.has(searchedQuery.toLowerCase())
                          ? '검색 결과가 없어요. "AI로 더 찾기"나 "직접 등록"을 이용해 보세요.'
                          : '검색 결과가 없어요. "직접 등록"을 이용해 보세요.'}
                    </p>
                  )}
                </div>
              ) : null}
            </>
          ) : null}

          {step === 0 && manual && manualStage === 'files' ? (
            <div className="flex flex-col gap-3">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="card-documents" className="text-xs font-semibold text-foreground">
                  상품설명서 · 안내 이미지
                </label>
                <input
                  ref={fileInputRef}
                  id="card-documents"
                  type="file"
                  accept="application/pdf,image/png,image/jpeg,image/webp"
                  multiple
                  className="sr-only"
                  onChange={(event) => {
                    handleAddFiles(Array.from(event.target.files ?? []));
                    event.target.value = '';
                  }}
                />
                <button
                  type="button"
                  disabled={files.length >= MAX_UPLOAD_FILES}
                  onClick={() => fileInputRef.current?.click()}
                  onDragOver={(event) => {
                    event.preventDefault();
                    if (files.length < MAX_UPLOAD_FILES) setIsDragging(true);
                  }}
                  onDragLeave={(event) => {
                    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setIsDragging(false);
                  }}
                  onDrop={(event) => {
                    event.preventDefault();
                    setIsDragging(false);
                    if (files.length >= MAX_UPLOAD_FILES) return;
                    handleAddFiles(Array.from(event.dataTransfer.files ?? []));
                  }}
                  className={cn(
                    'flex min-h-24 w-full cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed px-4 py-4 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50',
                    isDragging ? 'border-primary bg-primary-tint/50 text-primary' : 'border-border-strong bg-muted/20 text-foreground hover:bg-muted/35'
                  )}
                >
                  <Upload aria-hidden="true" className="size-5 text-muted-foreground" />
                  <span className="text-sm font-semibold">
                    {files.length >= MAX_UPLOAD_FILES ? `최대 ${MAX_UPLOAD_FILES}개까지 첨부할 수 있어요` : isDragging ? '여기에 파일을 놓아 첨부하세요' : '파일을 끌어다 놓거나 눌러서 선택'}
                  </span>
                  <span className="text-xs text-muted-foreground">PDF · PNG · JPG · WEBP (최대 {MAX_UPLOAD_FILES}개, 파일당 10MB 이하)</span>
                </button>
                <p className="text-xs text-muted-foreground">첨부한 자료나 아래 입력 문구를 바탕으로 AI가 혜택·실적·제외 조건을 정제해요. 자료 분석은 크레딧을 사용하지 않아요.</p>
              </div>

              {files.length > 0 ? (
                <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border">
                  {files.map((file, index) => (
                    <li key={`${file.name}-${file.lastModified}-${index}`} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                      <span className="flex min-w-0 items-center gap-2">
                        <FileText aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                        <span className="truncate">{file.name}</span>
                      </span>
                      <Button
                        type="button"
                        size="icon-xs"
                        variant="ghost"
                        aria-label={`${file.name} 삭제`}
                        className="shrink-0 text-muted-foreground hover:text-destructive"
                        onClick={() => setFiles((previous) => previous.filter((_, itemIndex) => itemIndex !== index))}
                      >
                        <Trash2 aria-hidden="true" className="size-3.5" />
                      </Button>
                    </li>
                  ))}
                </ul>
              ) : null}

              <div className="flex flex-col gap-1.5">
                <label htmlFor="card-source-text" className="text-xs font-semibold text-foreground">
                  카드 설명 문구 (파일이 없을 때 붙여넣기)
                </label>
                <textarea
                  id="card-source-text"
                  rows={5}
                  value={sourceText}
                  onChange={(event) => setSourceText(event.target.value)}
                  placeholder="카드사 안내 페이지의 혜택, 전월 실적, 제외 조건 문구를 그대로 붙여넣어 주세요."
                  className="w-full resize-y rounded-md border border-border-strong bg-card px-3 py-2 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                />
              </div>
            </div>
          ) : null}

          {step === 0 && manual && manualStage === 'review' ? (
            <div className="flex flex-col gap-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5 sm:col-span-2">
                  <label htmlFor="manual-card-name" className="text-xs font-semibold text-foreground">
                    카드 상품명
                  </label>
                  <Input
                    id="manual-card-name"
                    value={draftName}
                    invalid={invalidFields.has('draftName')}
                    placeholder="예: 신한카드 Mr.Life"
                    onChange={(event) => {
                      setDraftName(event.target.value);
                      clearInvalid('draftName');
                    }}
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <span className="text-xs font-semibold text-foreground">카드사</span>
                  <Select
                    value={draftIssuer}
                    onValueChange={(value) => {
                      setDraftIssuer(value);
                      clearInvalid('draftIssuer');
                    }}
                  >
                    <SelectTrigger aria-label="카드사" invalid={invalidFields.has('draftIssuer')}>
                      <SelectValue placeholder="카드사 선택" />
                    </SelectTrigger>
                    <SelectContent>
                      {ISSUER_OPTIONS.map((issuerName) => (
                        <SelectItem key={issuerName} value={issuerName}>
                          {issuerName}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="flex flex-col gap-1.5">
                  <span className="text-xs font-semibold text-foreground">카드 종류</span>
                  <Select
                    value={draftKind}
                    onValueChange={(value) => {
                      setDraftKind(value === 'debit' ? 'debit' : 'credit');
                      if (value === 'debit') setDraftInstallmentRule('승인월 전액 반영');
                      clearInvalid('draftKind');
                    }}
                  >
                    <SelectTrigger aria-label="카드 종류" invalid={invalidFields.has('draftKind')}>
                      <SelectValue placeholder="카드 종류 선택" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="credit">신용카드</SelectItem>
                      <SelectItem value="debit">체크카드</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {draftKind === 'credit' ? (
                  <div className="flex flex-col gap-1.5 sm:col-span-2">
                    <label htmlFor="manual-card-installment-rule" className="text-xs font-semibold text-foreground">
                      할부 이용 실적 인정 방식
                    </label>
                    <Select value={draftInstallmentRule} onValueChange={(value) => setDraftInstallmentRule(value as CardRuleInstallment)}>
                      <SelectTrigger id="manual-card-installment-rule">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {CARD_INSTALLMENT_RULE_OPTIONS.map((option) => (
                          <SelectItem key={option.value} value={option.value}>
                            {option.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <p className="text-[11px] text-muted-foreground">기본값은 승인월 전액 반영이에요.</p>
                  </div>
                ) : null}

                {draftIssuer === '기타' ? (
                  <div className="flex flex-col gap-1.5 sm:col-span-2">
                    <label htmlFor="manual-card-custom-issuer" className="text-xs font-semibold text-foreground">
                      카드사 직접 입력
                    </label>
                    <Input
                      id="manual-card-custom-issuer"
                      value={draftCustomIssuer}
                      invalid={invalidFields.has('draftCustomIssuer')}
                      placeholder="예: 카카오뱅크, 토스뱅크"
                      onChange={(event) => {
                        setDraftCustomIssuer(event.target.value);
                        clearInvalid('draftCustomIssuer');
                      }}
                    />
                  </div>
                ) : null}

                <div className="sm:col-span-2">
                  <CardPerformanceRulesEditor
                    rules={draftRules}
                    onChange={setDraftRules}
                    issuedAt={draftIssuedAt}
                    onIssuedAtChange={setDraftIssuedAt}
                    invalidFields={invalidFields}
                    onClearInvalid={clearInvalid}
                  />
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="manual-card-exclusion" className="text-xs font-semibold text-foreground">
                  실적 제외 조건 (선택)
                </label>
                <textarea
                  id="manual-card-exclusion"
                  rows={3}
                  value={draftExclusionText}
                  onChange={(event) => setDraftExclusionText(event.target.value)}
                  placeholder="예: 국세, 지방세, 아파트관리비, 무이자할부"
                  className="w-full resize-y rounded-md border border-border-strong bg-card px-3 py-2 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="manual-card-benefit" className="text-xs font-semibold text-foreground">
                  혜택 안내 (선택)
                </label>
                <textarea
                  id="manual-card-benefit"
                  rows={5}
                  value={draftBenefitText}
                  onChange={(event) => setDraftBenefitText(event.target.value)}
                  placeholder="예: [편의점] 5% 할인 · 월 최대 5천 원 · 전월 실적 조건 없음"
                  className="w-full resize-y rounded-md border border-border-strong bg-card px-3 py-2 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                />
              </div>
            </div>
          ) : null}

          {step === 1 && product ? (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5 sm:col-span-2">
                  <label htmlFor="reg-card-label" className="text-xs font-semibold text-foreground">
                    카드 표시명
                  </label>
                  <Input
                    id="reg-card-label"
                    value={label}
                    invalid={invalidFields.has('label')}
                    onChange={(event) => {
                      setLabel(event.target.value);
                      clearInvalid('label');
                    }}
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label htmlFor="reg-card-last4" className="text-xs font-semibold text-foreground">
                    카드번호 마지막 4자리
                  </label>
                  <Input
                    id="reg-card-last4"
                    inputMode="numeric"
                    maxLength={4}
                    placeholder="예: 0012"
                    className="tabular-nums"
                    value={last4}
                    invalid={invalidFields.has('last4')}
                    onChange={(event) => {
                      setLast4(event.target.value.replace(/\D/g, '').slice(0, 4));
                      clearInvalid('last4');
                    }}
                  />
                </div>

                {owners.length > 1 ? (
                  <div className="flex flex-col gap-1.5">
                    <span className="text-xs font-semibold text-foreground">카드 소유자</span>
                    <Select value={owner} onValueChange={handleOwnerChange}>
                      <SelectTrigger aria-label="카드 소유자">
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
                  </div>
                ) : null}

                {product.kind === 'credit' ? (
                  <div className="flex flex-col gap-1.5">
                    <span className="text-xs font-semibold text-foreground">결제일</span>
                    <Select
                      value={dueDay}
                      onValueChange={(next) => {
                        setDueDay(next);
                        clearInvalid('dueDay');
                      }}
                    >
                      <SelectTrigger invalid={invalidFields.has('dueDay')}>
                        <SelectValue placeholder="결제일 선택" />
                      </SelectTrigger>
                      <SelectContent>
                        {Array.from({ length: 31 }, (_, index) => {
                          const value = String(index + 1);
                          return (
                            <SelectItem key={value} value={value}>
                              {index + 1 === 31 ? '매월 말일 (31일)' : `매월 ${value}일`}
                            </SelectItem>
                          );
                        })}
                      </SelectContent>
                    </Select>
                  </div>
                ) : null}

                {product.kind === 'credit' ? (
                  <div className="flex flex-col gap-1.5">
                    <TransferAccountLabel />
                    <Select
                      value={transferSourceAccountId}
                      onValueChange={(next) => {
                        setTransferSourceAccountId(next);
                        clearInvalid('transferSourceAccountId');
                      }}
                    >
                      <SelectTrigger invalid={invalidFields.has('transferSourceAccountId')}>
                        <SelectValue placeholder="계좌 선택" />
                      </SelectTrigger>
                      <SelectContent>
                        {selectableAccounts.map((acc) => (
                          <SelectItem key={acc.id} value={acc.id}>
                            {acc.name} ({acc.typeLabel})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                ) : null}

                <div className="flex flex-col gap-1.5">
                  {product.kind === 'credit' ? <PaymentAccountLabel /> : <span className="text-xs font-semibold text-foreground">일반 결제 출금 계좌</span>}
                  <Select
                    value={paymentAccountId}
                    onValueChange={(next) => {
                      setPaymentAccountId(next);
                      clearInvalid('paymentAccountId');
                    }}
                  >
                    <SelectTrigger invalid={invalidFields.has('paymentAccountId')}>
                      <SelectValue placeholder="계좌 선택" />
                    </SelectTrigger>
                    <SelectContent>
                      {selectableAccounts.map((acc) => (
                        <SelectItem key={acc.id} value={acc.id}>
                          {acc.name} ({acc.typeLabel})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <NoticeBox variant="info">
                {product.kind === 'credit'
                  ? '결제 계좌와 송금 계좌가 같으면 납부 대기, 다르면 납부 준비 필요 상태로 자동 제안해요. 전체 카드번호·유효기간·CVC는 입력받지 않아요.'
                  : '체크카드 일반 결제는 연결 계좌에서 바로 출금되며 별도 준비 대상에 잡히지 않아요. 전체 카드번호·유효기간·CVC는 입력받지 않아요.'}
              </NoticeBox>
            </>
          ) : null}
        </ResponsiveOverlayBody>

        <ResponsiveOverlayFooter sheetClassName="flex-wrap gap-2">
          {step === 0 ? (
            manual ? (
              <>
                <Button type="button" variant="outline" onClick={() => (manualStage === 'review' ? setManualStage('files') : setManual(false))}>
                  이전
                </Button>
                {manualStage === 'files' ? (
                  <Button type="button" variant="primary" disabled={!files.length && !sourceText.trim()} onClick={handleAnalyzeSource}>
                    분석
                  </Button>
                ) : (
                  <Button type="button" variant="primary" onClick={handleConfirmManualDraft}>
                    확인
                  </Button>
                )}
              </>
            ) : (
              <>
                <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                  취소
                </Button>
                {searchDone ? (
                  <Button type="button" variant="soft" onClick={() => setManual(true)}>
                    <FileText className="size-4" /> 직접 등록
                  </Button>
                ) : null}
              </>
            )
          ) : (
            <>
              <Button type="button" variant="outline" onClick={() => setStep(0)}>
                이전
              </Button>
              <Button type="button" variant="primary" onClick={handleSubmitCard}>
                등록
              </Button>
            </>
          )}
        </ResponsiveOverlayFooter>
      </ResponsiveOverlayContent>
    </ResponsiveOverlay>
  );
};
