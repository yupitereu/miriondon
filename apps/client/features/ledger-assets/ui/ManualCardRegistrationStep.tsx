'use client';

import { CARD_INSTALLMENT_RULE_OPTIONS, CARD_INSTALLMENT_RULES, CARD_NO_PERFORMANCE_PERIOD, CARD_TYPE_OPTIONS, type CardInstallmentRule } from '@repo/domain';
import { Button, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, cn } from '@repo/ui-core';
import { FileText, Loader2, Trash2, Upload } from 'lucide-react';
import { useRef, type Dispatch, type SetStateAction } from 'react';

import { CARD_RULE_PERIOD_OPTIONS, type CardRulePeriod, type DraftPerformanceRule, type ManualDraftState } from '../model/types';

import { CardPerformanceRulesEditor } from './CardPerformanceRulesEditor';

import { InstitutionLogo } from '@/entities/ledger';
import { MAX_UPLOAD_TOTAL_BYTES, optimizeUploadImage, showValidationAlert } from '@/shared/lib';
import type { ManualCardAnalysisDto } from '@/shared/types';

export const ISSUER_OPTIONS = ['KB국민카드', '신한카드', '삼성카드', '현대카드', '롯데카드', '하나카드', '우리카드', 'NH농협카드', 'BC바로카드', '기타'] as const;
export const MAX_UPLOAD_FILES = 5;
const ALLOWED_UPLOAD_TYPES = new Set(['application/pdf', 'image/png', 'image/jpeg', 'image/webp']);

export const INITIAL_MANUAL_DRAFT: ManualDraftState = {
  stage: 'files',
  files: [],
  sourceText: '',
  isDragging: false,
  name: '',
  issuer: '',
  customIssuer: '',
  cardType: '',
  installmentRule: CARD_INSTALLMENT_RULES.FIRST_MONTH_TOTAL,
  rules: [{ id: 'rule-0', period: CARD_NO_PERFORMANCE_PERIOD, anchorMonth: null, tiers: [] }],
  exclusionText: '',
  benefitDescription: ''
};

export const applyAnalysisToDraft = (analysis: ManualCardAnalysisDto): Partial<ManualDraftState> => {
  const matchedIssuer = ISSUER_OPTIONS.find((option) => option !== '기타' && option === analysis.issuer);
  const rules: DraftPerformanceRule[] = analysis.performanceRules.length
    ? analysis.performanceRules.map((rule, ruleIdx) => ({
        id: `rule-${ruleIdx}`,
        period: CARD_RULE_PERIOD_OPTIONS.includes(rule.period as CardRulePeriod) ? (rule.period as CardRulePeriod) : CARD_NO_PERFORMANCE_PERIOD,
        anchorMonth: rule.anchorMonth,
        tiers: rule.tiers.map((tier, tierIdx) => ({ id: `tier-${ruleIdx}-${tierIdx}`, threshold: tier.threshold, benefit: tier.benefit }))
      }))
    : [{ id: 'rule-0', period: CARD_NO_PERFORMANCE_PERIOD, anchorMonth: null, tiers: [] }];

  return {
    stage: 'review',
    name: analysis.name,
    issuer: matchedIssuer ?? (analysis.issuer ? '기타' : ''),
    customIssuer: matchedIssuer ? '' : (analysis.issuer ?? ''),
    cardType: analysis.cardType,
    installmentRule: analysis.installmentRule,
    rules,
    exclusionText: analysis.exclusionText ?? '',
    benefitDescription: analysis.benefitDescription ?? ''
  };
};

export const ManualCardRegistrationStep = ({
  draft,
  setDraft,
  busy,
  invalidFields,
  onClearInvalid
}: {
  draft: ManualDraftState;
  setDraft: Dispatch<SetStateAction<ManualDraftState>>;
  busy: boolean;
  invalidFields: ReadonlySet<string>;
  onClearInvalid: (key: string) => void;
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleAddFiles = async (picked: File[]) => {
    if (!picked.length) return;
    const errors: string[] = [];
    const valid: File[] = [];
    let runningBytes = draft.files.reduce((sum, file) => sum + file.size, 0);
    for (const rawFile of picked) {
      if (!ALLOWED_UPLOAD_TYPES.has(rawFile.type)) {
        errors.push(`${rawFile.name}: PDF, PNG, JPG, WEBP 파일만 첨부할 수 있어요.`);
        continue;
      }
      const file = await optimizeUploadImage(rawFile);
      if (runningBytes + file.size > MAX_UPLOAD_TOTAL_BYTES) {
        errors.push(`${file.name}: 첨부 파일은 합산 4MB 이하만 첨부할 수 있어요.`);
        continue;
      }
      runningBytes += file.size;
      valid.push(file);
    }
    if (draft.files.length + valid.length > MAX_UPLOAD_FILES) {
      errors.push(`최대 ${MAX_UPLOAD_FILES}개까지 첨부할 수 있어요.`);
    }
    if (errors.length > 0) void showValidationAlert(errors, '첨부 파일을 확인해 주세요');
    if (valid.length > 0) {
      setDraft((prev) => ({ ...prev, files: [...prev.files, ...valid].slice(0, MAX_UPLOAD_FILES) }));
    }
  };

  if (draft.stage === 'files') {
    return (
      <div className="flex flex-col gap-3">
        {busy ? (
          <div role="status" className="flex items-start gap-2.5 rounded-lg border border-border bg-muted/30 px-3.5 py-3 text-sm">
            <Loader2 aria-hidden="true" className="mt-0.5 size-4 shrink-0 animate-spin text-primary" />
            <div className="min-w-0">
              <p className="font-medium text-foreground">첨부 자료와 문구를 AI로 분석하고 있어요.</p>
              <p className="mt-0.5 text-xs text-muted-foreground">카드 상품명, 실적 기준, 제외 조건을 정리하는 중이라 최대 30초 정도 걸릴 수 있어요.</p>
            </div>
          </div>
        ) : null}
        <div className="flex flex-col gap-1.5">
          <label htmlFor="manual-card-documents" className="text-xs font-semibold text-foreground">
            상품설명서 · 안내 이미지
          </label>
          <input
            ref={fileInputRef}
            id="manual-card-documents"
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
            disabled={busy || draft.files.length >= MAX_UPLOAD_FILES}
            onClick={() => fileInputRef.current?.click()}
            onDragOver={(event) => {
              event.preventDefault();
              if (!busy && draft.files.length < MAX_UPLOAD_FILES) setDraft((prev) => ({ ...prev, isDragging: true }));
            }}
            onDragLeave={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDraft((prev) => ({ ...prev, isDragging: false }));
            }}
            onDrop={(event) => {
              event.preventDefault();
              setDraft((prev) => ({ ...prev, isDragging: false }));
              if (busy || draft.files.length >= MAX_UPLOAD_FILES) return;
              handleAddFiles(Array.from(event.dataTransfer.files ?? []));
            }}
            className={cn(
              'flex min-h-24 w-full cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed px-4 py-4 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50',
              draft.isDragging ? 'border-primary bg-primary-tint/50 text-primary' : 'border-border-strong bg-muted/20 text-foreground hover:bg-muted/35'
            )}
          >
            <Upload aria-hidden="true" className="size-5 text-muted-foreground" />
            <span className="text-sm font-semibold">
              {draft.files.length >= MAX_UPLOAD_FILES ? `최대 ${MAX_UPLOAD_FILES}개까지 첨부할 수 있어요` : draft.isDragging ? '여기에 파일을 놓아 첨부하세요' : '파일을 끌어다 놓거나 눌러서 선택'}
            </span>
            <span className="text-xs text-muted-foreground">PDF · PNG · JPG · WEBP (최대 {MAX_UPLOAD_FILES}개, 합산 4MB 이하)</span>
          </button>
          <p className="text-xs text-muted-foreground">첨부한 자료나 아래 입력 문구를 바탕으로 AI가 혜택·실적·제외 조건을 정제해요. 자료 분석은 크레딧을 사용하지 않아요.</p>
        </div>

        {draft.files.length > 0 ? (
          <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border">
            {draft.files.map((file, index) => (
              <li key={`${file.name}-${file.lastModified}-${index}`} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                <span className="flex min-w-0 items-center gap-2">
                  <FileText aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                  <span className="truncate">{file.name}</span>
                </span>
                <Button
                  type="button"
                  size="icon-xs"
                  variant="ghost"
                  disabled={busy}
                  aria-label={`${file.name} 삭제`}
                  className="shrink-0 text-muted-foreground hover:text-destructive"
                  onClick={() => setDraft((prev) => ({ ...prev, files: prev.files.filter((_, itemIndex) => itemIndex !== index) }))}
                >
                  <Trash2 aria-hidden="true" className="size-3.5" />
                </Button>
              </li>
            ))}
          </ul>
        ) : null}

        <div className="flex flex-col gap-1.5">
          <label htmlFor="manual-card-source-text" className="text-xs font-semibold text-foreground">
            카드 설명 문구 (파일이 없을 때 붙여넣기)
          </label>
          <textarea
            id="manual-card-source-text"
            rows={5}
            disabled={busy}
            value={draft.sourceText}
            onChange={(event) => setDraft((prev) => ({ ...prev, sourceText: event.target.value }))}
            placeholder="카드사 안내 페이지의 혜택, 전월 실적, 제외 조건 문구를 그대로 붙여넣어 주세요."
            className="w-full resize-y rounded-md border border-border-strong bg-card px-3 py-2 text-base md:text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:opacity-50"
          />
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5 sm:col-span-2">
          <label htmlFor="manual-card-name" className="text-xs font-semibold text-foreground">
            카드 상품명
          </label>
          <Input
            id="manual-card-name"
            maxLength={50}
            value={draft.name}
            invalid={invalidFields.has('draftName')}
            placeholder="예: 신한카드 Mr.Life"
            onChange={(event) => {
              setDraft((prev) => ({ ...prev, name: event.target.value }));
              onClearInvalid('draftName');
            }}
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-semibold text-foreground">카드사</span>
          <Select
            value={draft.issuer}
            onValueChange={(value) => {
              setDraft((prev) => ({ ...prev, issuer: value }));
              onClearInvalid('draftIssuer');
            }}
          >
            <SelectTrigger aria-label="카드사" invalid={invalidFields.has('draftIssuer')}>
              <SelectValue placeholder="카드사 선택" />
            </SelectTrigger>
            <SelectContent>
              {ISSUER_OPTIONS.map((issuerName) => (
                <SelectItem key={issuerName} value={issuerName}>
                  <span className="inline-flex items-center gap-2">
                    <InstitutionLogo name={issuerName === '기타' ? null : issuerName} size="xs" showFallback={false} />
                    <span>{issuerName}</span>
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-semibold text-foreground">카드 종류</span>
          <Select
            value={draft.cardType}
            onValueChange={(value) => {
              setDraft((prev) => ({ ...prev, cardType: value === 'debit' ? 'debit' : 'credit', installmentRule: value === 'debit' ? CARD_INSTALLMENT_RULES.FIRST_MONTH_TOTAL : prev.installmentRule }));
              onClearInvalid('draftKind');
            }}
          >
            <SelectTrigger aria-label="카드 종류" invalid={invalidFields.has('draftKind')}>
              <SelectValue placeholder="카드 종류 선택" />
            </SelectTrigger>
            <SelectContent>
              {CARD_TYPE_OPTIONS.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {draft.issuer === '기타' ? (
          <div className="flex flex-col gap-1.5 sm:col-span-2">
            <label htmlFor="manual-card-custom-issuer" className="text-xs font-semibold text-foreground">
              카드사 직접 입력
            </label>
            <Input
              id="manual-card-custom-issuer"
              maxLength={30}
              value={draft.customIssuer}
              invalid={invalidFields.has('draftCustomIssuer')}
              placeholder="예: 카카오뱅크, 토스뱅크"
              onChange={(event) => {
                setDraft((prev) => ({ ...prev, customIssuer: event.target.value }));
                onClearInvalid('draftCustomIssuer');
              }}
            />
          </div>
        ) : null}

        {draft.cardType === 'credit' ? (
          <div className="flex flex-col gap-1.5 sm:col-span-2">
            <label htmlFor="manual-card-installment-rule" className="text-xs font-semibold text-foreground">
              할부 이용 실적 인정 방식
            </label>
            <Select value={draft.installmentRule} onValueChange={(value) => setDraft((prev) => ({ ...prev, installmentRule: value as CardInstallmentRule }))}>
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

        <div className="sm:col-span-2">
          <CardPerformanceRulesEditor rules={draft.rules} onChange={(rules) => setDraft((prev) => ({ ...prev, rules }))} invalidFields={invalidFields} onClearInvalid={onClearInvalid} />
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="manual-card-exclusion" className="text-xs font-semibold text-foreground">
          실적 제외 조건 <span className="text-[11px] font-normal text-muted-foreground">(선택)</span>
        </label>
        <textarea
          id="manual-card-exclusion"
          rows={3}
          value={draft.exclusionText}
          onChange={(event) => setDraft((prev) => ({ ...prev, exclusionText: event.target.value }))}
          placeholder="예: 국세, 지방세, 아파트관리비, 무이자할부"
          className="w-full resize-y rounded-md border border-border-strong bg-card px-3 py-2 text-base md:text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="manual-card-benefit" className="text-xs font-semibold text-foreground">
          혜택 안내 <span className="text-[11px] font-normal text-muted-foreground">(선택)</span>
        </label>
        <textarea
          id="manual-card-benefit"
          rows={5}
          value={draft.benefitDescription}
          onChange={(event) => setDraft((prev) => ({ ...prev, benefitDescription: event.target.value }))}
          placeholder="예: [편의점] 5% 할인 · 월 최대 5천 원 · 전월 실적 조건 없음"
          className="w-full resize-y rounded-md border border-border-strong bg-card px-3 py-2 text-base md:text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
        />
      </div>
    </div>
  );
};
