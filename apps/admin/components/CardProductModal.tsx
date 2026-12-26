'use client';

import { toast } from '@repo/ui-composition';
import {
  Badge,
  Button,
  Combobox,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FormField,
  Input,
  NoticeBox,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@repo/ui-core';
import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';

import type { AdminCardPerformanceRule, AdminCardProduct, CardProductUpsertInput } from '../lib/card-types';
import type { AdminEnv } from '../lib/db';

const ISSUER_OPTIONS = [
  '삼성카드',
  '신한카드',
  '현대카드',
  'KB국민카드',
  '롯데카드',
  '우리카드',
  '하나카드',
  'BC카드',
  'NH농협카드',
  '카카오뱅크',
  '토스뱅크',
  '케이뱅크',
  'IBK기업은행',
  'SC제일은행',
  '신협',
  '새마을금고',
  '우체국'
] as const;

type EditableTier = {
  key: string;
  threshold: string;
  benefitText: string;
};

type EditableRule = {
  key: string;
  name: string;
  periodType: AdminCardPerformanceRule['periodType'];
  periodUnit: AdminCardPerformanceRule['periodUnit'];
  periodLength: number;
  anchorType: AdminCardPerformanceRule['anchorType'];
  anchorMonth: number | null;
  periodOffset: number;
  aggregationType: AdminCardPerformanceRule['aggregationType'];
  tiers: EditableTier[];
};

type CardProductModalProps = {
  open: boolean;
  env: AdminEnv;
  card: AdminCardProduct | null;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
};

const createKey = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

const toEditableRules = (card: AdminCardProduct | null): EditableRule[] => {
  if (!card) return [];
  return card.rules.map((rule) => ({
    key: rule.id ?? createKey(),
    name: rule.name,
    periodType: rule.periodType,
    periodUnit: rule.periodUnit,
    periodLength: rule.periodLength,
    anchorType: rule.anchorType,
    anchorMonth: rule.anchorMonth,
    periodOffset: rule.periodOffset,
    aggregationType: rule.aggregationType,
    tiers: rule.tiers.map((tier) => ({
      key: tier.id ?? createKey(),
      threshold: tier.threshold == null ? '' : String(tier.threshold),
      benefitText: tier.benefitText
    }))
  }));
};

const createPresetRule = (preset: 'prev_month' | 'current_month' | 'prev_quarter' | 'year'): EditableRule => {
  if (preset === 'current_month') {
    return {
      key: createKey(),
      name: '당월 실적',
      periodType: 'fixed',
      periodUnit: 'month',
      periodLength: 1,
      anchorType: 'calendar_month',
      anchorMonth: null,
      periodOffset: 0,
      aggregationType: 'sum',
      tiers: [{ key: createKey(), threshold: '300000', benefitText: '' }]
    };
  }
  if (preset === 'prev_quarter') {
    return {
      key: createKey(),
      name: '직전 분기 실적',
      periodType: 'fixed',
      periodUnit: 'quarter',
      periodLength: 1,
      anchorType: 'calendar_quarter',
      anchorMonth: null,
      periodOffset: -1,
      aggregationType: 'sum',
      tiers: [{ key: createKey(), threshold: '900000', benefitText: '' }]
    };
  }
  if (preset === 'year') {
    return {
      key: createKey(),
      name: '연회비 결제월 기준 연간 실적',
      periodType: 'fixed',
      periodUnit: 'year',
      periodLength: 1,
      anchorType: 'annual_fee_month',
      anchorMonth: null,
      periodOffset: -2,
      aggregationType: 'sum',
      tiers: [{ key: createKey(), threshold: '', benefitText: '' }]
    };
  }
  return {
    key: createKey(),
    name: '전월 실적',
    periodType: 'fixed',
    periodUnit: 'month',
    periodLength: 1,
    anchorType: 'calendar_month',
    anchorMonth: null,
    periodOffset: -1,
    aggregationType: 'sum',
    tiers: [{ key: createKey(), threshold: '300000', benefitText: '' }]
  };
};

const formatRuleMeta = (rule: EditableRule): string => {
  if (rule.periodUnit === 'quarter') {
    return rule.periodOffset === 0 ? '당분기 합산' : '직전 분기 합산';
  }
  if (rule.periodUnit === 'year') {
    if (rule.anchorType === 'annual_fee_month') return '연회비 결제월 기준 연간 실적 합산 (전전월 기준)';
    return rule.periodOffset === 0 ? '당해 연도 합산' : '전년도 합산';
  }
  if (rule.periodUnit === 'month') {
    const base = rule.periodOffset === 0 ? '당월' : rule.periodOffset === -1 ? '전월' : `${Math.abs(rule.periodOffset)}개월 전`;
    const length = rule.periodLength > 1 ? ` (${rule.periodLength}개월 ${rule.aggregationType === 'average' ? '평균' : '합산'})` : '';
    return `${base}${length}`;
  }
  return '실적 조건 없음';
};

export const CardProductModal = ({ open, env, card, onOpenChange, onSaved }: CardProductModalProps) => {
  const isEdit = card !== null;

  const [issuer, setIssuer] = useState(card?.issuer ?? '');
  const [productName, setProductName] = useState(card?.productName ?? '');
  const [cardType, setCardType] = useState<'credit' | 'debit'>(card?.cardType ?? 'credit');
  const [partner, setPartner] = useState(card?.partner ?? '');
  const [edition, setEdition] = useState(card?.edition ?? '');
  const [reviewStatus, setReviewStatus] = useState<'pending' | 'approved' | 'rejected'>(card?.reviewStatus === 'pending' || card?.reviewStatus === 'rejected' ? card.reviewStatus : 'approved');
  const [installmentRule, setInstallmentRule] = useState<'first_month_total' | 'monthly_payment'>(card?.installmentRule ?? 'first_month_total');
  const [effectiveOn, setEffectiveOn] = useState(card?.effectiveOn ?? '');
  const [sourceUrl, setSourceUrl] = useState(card?.sourceUrl ?? '');
  const [performanceDescription, setPerformanceDescription] = useState(card?.performanceDescription ?? '');
  const [exclusionText, setExclusionText] = useState(card?.exclusionText ?? '');
  const [benefitDescription, setBenefitDescription] = useState(card?.benefitDescription ?? '');
  const [rules, setRules] = useState<EditableRule[]>(() => toEditableRules(card));
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleAddRule = (preset: 'prev_month' | 'current_month' | 'prev_quarter' | 'year') => {
    setRules((prev) => [...prev, createPresetRule(preset)]);
  };

  const handleRemoveRule = (ruleKey: string) => {
    setRules((prev) => prev.filter((rule) => rule.key !== ruleKey));
  };

  const handleUpdateRule = (ruleKey: string, patch: Partial<EditableRule>) => {
    setRules((prev) => prev.map((rule) => (rule.key === ruleKey ? { ...rule, ...patch } : rule)));
  };

  const handleAddTier = (ruleKey: string) => {
    setRules((prev) =>
      prev.map((rule) =>
        rule.key === ruleKey
          ? {
              ...rule,
              tiers: [...rule.tiers, { key: createKey(), threshold: '', benefitText: '' }]
            }
          : rule
      )
    );
  };

  const handleRemoveTier = (ruleKey: string, tierKey: string) => {
    setRules((prev) =>
      prev.map((rule) =>
        rule.key === ruleKey
          ? {
              ...rule,
              tiers: rule.tiers.filter((tier) => tier.key !== tierKey)
            }
          : rule
      )
    );
  };

  const handleUpdateTier = (ruleKey: string, tierKey: string, patch: Partial<EditableTier>) => {
    setRules((prev) =>
      prev.map((rule) =>
        rule.key === ruleKey
          ? {
              ...rule,
              tiers: rule.tiers.map((tier) => (tier.key === tierKey ? { ...tier, ...patch } : tier))
            }
          : rule
      )
    );
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);

    const trimmedIssuer = issuer.trim();
    const trimmedProductName = productName.trim();
    if (!trimmedIssuer || !trimmedProductName) {
      setErrorMessage('카드사와 상품명은 필수입니다.');
      return;
    }

    const trimmedEffectiveOn = effectiveOn.trim();
    if (trimmedEffectiveOn && !/^\d{4}-\d{2}-\d{2}$/.test(trimmedEffectiveOn)) {
      setErrorMessage('시행일은 YYYY-MM-DD 형식으로 입력해 주세요.');
      return;
    }

    const parsedRules: CardProductUpsertInput['rules'] = [];
    for (const rule of rules) {
      const ruleName = rule.name.trim();
      if (!ruleName) {
        setErrorMessage('실적 규칙 이름을 입력해 주세요.');
        return;
      }
      const parsedTiers: CardProductUpsertInput['rules'][number]['tiers'] = [];
      for (const tier of rule.tiers) {
        const rawThreshold = tier.threshold.replace(/,/g, '').trim();
        let threshold: number | null = null;
        if (rawThreshold !== '') {
          const parsed = Number(rawThreshold);
          if (!Number.isInteger(parsed) || parsed < 0) {
            setErrorMessage('구간 기준 금액은 0 이상의 정수로 입력해 주세요.');
            return;
          }
          threshold = parsed;
        }
        parsedTiers.push({
          threshold,
          benefitText: tier.benefitText.trim()
        });
      }
      parsedRules.push({
        name: ruleName,
        periodType: rule.periodType,
        periodUnit: rule.periodUnit,
        periodLength: rule.periodLength,
        anchorType: rule.anchorType,
        anchorMonth: rule.anchorMonth,
        periodOffset: rule.periodOffset,
        aggregationType: rule.aggregationType,
        tiers: parsedTiers
      });
    }

    const payload: CardProductUpsertInput = {
      issuer: trimmedIssuer,
      productName: trimmedProductName,
      partner: partner.trim() || null,
      edition: edition.trim() || null,
      cardType,
      installmentRule,
      reviewStatus,
      sourceUrl: sourceUrl.trim(),
      effectiveOn: trimmedEffectiveOn || null,
      exclusionText: exclusionText.trim() || null,
      performanceDescription: performanceDescription.trim() || null,
      benefitDescription: benefitDescription.trim() || null,
      rules: parsedRules
    };

    setSubmitting(true);
    try {
      const url = isEdit ? `/api/cards/${card.id}?env=${env}` : `/api/cards?env=${env}`;
      const response = await fetch(url, {
        method: isEdit ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = (await response.json()) as { message?: string; error?: string };
      if (!response.ok) {
        setErrorMessage(data.message ?? data.error ?? '저장에 실패했습니다.');
        return;
      }
      toast({ title: isEdit ? `[${env.toUpperCase()}] 카드 상품을 수정했어요.` : `[${env.toUpperCase()}] 카드 상품을 등록했어요.` });
      onSaved();
      onOpenChange(false);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : '요청 중 오류가 발생했습니다.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl">
        <form onSubmit={handleSubmit} className="flex max-h-[88dvh] flex-col">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <span>{isEdit ? '카드 상품 수정' : '카드 상품 등록'}</span>
              <Badge variant={env === 'prd' ? 'destructive' : env === 'dev' ? 'warning' : 'wine'}>{env.toUpperCase()}</Badge>
            </DialogTitle>
            <DialogDescription>{isEdit ? `${card.issuer} · ${card.productName} 정보를 수정합니다.` : `선택된 환경(${env.toUpperCase()})에 공용 카드 상품을 등록합니다.`}</DialogDescription>
          </DialogHeader>

          <DialogBody className="space-y-5 overflow-y-auto py-4">
            {env === 'prd' ? <NoticeBox variant="error">운영(PRD) DB에 직접 쓰기 작업을 수행합니다. 가능하면 LOC에서 수정 후 동기화하는 것을 권장합니다.</NoticeBox> : null}

            {errorMessage ? <NoticeBox variant="error">{errorMessage}</NoticeBox> : null}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <FormField label="카드사 *">{(id) => <Combobox id={id} options={ISSUER_OPTIONS} value={issuer} onChange={setIssuer} placeholder="예: 삼성카드" maxLength={60} />}</FormField>

              <FormField label="상품명 *">
                {(id) => <Input id={id} value={productName} onChange={(e) => setProductName(e.target.value)} placeholder="예: 삼성 iD SIMPLE 카드" maxLength={120} />}
              </FormField>

              <FormField label="카드 종류">
                {(id) => (
                  <Select value={cardType} onValueChange={(value) => setCardType(value as 'credit' | 'debit')}>
                    <SelectTrigger id={id}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="credit">신용카드 (credit)</SelectItem>
                      <SelectItem value="debit">체크카드 (debit)</SelectItem>
                    </SelectContent>
                  </Select>
                )}
              </FormField>

              <FormField label="검수 상태">
                {(id) => (
                  <Select value={reviewStatus} onValueChange={(value) => setReviewStatus(value as 'pending' | 'approved' | 'rejected')}>
                    <SelectTrigger id={id}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="approved">승인됨 (approved)</SelectItem>
                      <SelectItem value="pending">검수 대기 (pending)</SelectItem>
                      <SelectItem value="rejected">반려됨 (rejected)</SelectItem>
                    </SelectContent>
                  </Select>
                )}
              </FormField>

              <FormField label="제휴사 (선택)">{(id) => <Input id={id} value={partner} onChange={(e) => setPartner(e.target.value)} placeholder="예: 네이버, 쿠팡" maxLength={80} />}</FormField>

              <FormField label="에디션 (선택)">{(id) => <Input id={id} value={edition} onChange={(e) => setEdition(e.target.value)} placeholder="예: Edition2, V2" maxLength={80} />}</FormField>

              <FormField label="할부 실적 반영 기준">
                {(id) => (
                  <Select value={installmentRule} onValueChange={(value) => setInstallmentRule(value as 'first_month_total' | 'monthly_payment')}>
                    <SelectTrigger id={id}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="first_month_total">첫 달 전체 금액 (first_month_total)</SelectItem>
                      <SelectItem value="monthly_payment">월별 청구 금액 (monthly_payment)</SelectItem>
                    </SelectContent>
                  </Select>
                )}
              </FormField>

              <FormField label="시행일 (선택)">{(id) => <Input id={id} value={effectiveOn} onChange={(e) => setEffectiveOn(e.target.value)} placeholder="YYYY-MM-DD" maxLength={10} />}</FormField>
            </div>

            <FormField label="공식 안내 URL">{(id) => <Input id={id} value={sourceUrl} onChange={(e) => setSourceUrl(e.target.value)} placeholder="https://..." maxLength={1000} />}</FormField>

            <div className="space-y-3 rounded-lg border border-border bg-muted/20 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-foreground">실적 규칙 및 구간 ({rules.length}개)</h3>
                  <p className="text-xs text-muted-foreground">
                    전월/당월/분기 실적 조건이 없는 무실적 카드는 규칙을 비워두면 됩니다. 연회비 결제월 기준을 선택하면 결제월의 두 달 전부터 12개월간 같은 소유자의 동일 카드사 이용액을 합산합니다.
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Button type="button" size="sm" variant="outline" onClick={() => handleAddRule('prev_month')}>
                    <Plus className="size-3.5" />
                    전월 실적
                  </Button>
                  <Button type="button" size="sm" variant="outline" onClick={() => handleAddRule('current_month')}>
                    <Plus className="size-3.5" />
                    당월 실적
                  </Button>
                  <Button type="button" size="sm" variant="outline" onClick={() => handleAddRule('prev_quarter')}>
                    <Plus className="size-3.5" />
                    분기 실적
                  </Button>
                  <Button type="button" size="sm" variant="outline" onClick={() => handleAddRule('year')}>
                    <Plus className="size-3.5" />
                    연간 실적
                  </Button>
                </div>
              </div>

              {rules.length === 0 ? (
                <div className="rounded-md border border-dashed border-border bg-card px-3 py-4 text-center text-xs text-muted-foreground">
                  등록된 실적 규칙이 없습니다 (실적 조건 없음으로 처리됨).
                </div>
              ) : (
                <div className="space-y-3">
                  {rules.map((rule, ruleIndex) => (
                    <div key={rule.key} className="space-y-3 rounded-md border border-border bg-card p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex min-w-0 flex-1 items-center gap-2">
                          <Badge variant="count">#{ruleIndex + 1}</Badge>
                          <Input value={rule.name} onChange={(e) => handleUpdateRule(rule.key, { name: e.target.value })} placeholder="규칙명 (예: 전월 실적)" className="h-8 max-w-[220px] text-xs" />
                          <Badge variant="neutral">{formatRuleMeta(rule)}</Badge>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <Select
                            value={rule.anchorType === 'annual_fee_month' ? 'year:-2:annual_fee_month' : `${rule.periodUnit}:${rule.periodOffset}`}
                            onValueChange={(value) => {
                              if (value === 'month:-1') {
                                handleUpdateRule(rule.key, {
                                  periodType: 'fixed',
                                  periodUnit: 'month',
                                  periodLength: 1,
                                  anchorType: 'calendar_month',
                                  periodOffset: -1,
                                  aggregationType: 'sum'
                                });
                              } else if (value === 'month:0') {
                                handleUpdateRule(rule.key, {
                                  periodType: 'fixed',
                                  periodUnit: 'month',
                                  periodLength: 1,
                                  anchorType: 'calendar_month',
                                  periodOffset: 0,
                                  aggregationType: 'sum'
                                });
                              } else if (value === 'quarter:-1') {
                                handleUpdateRule(rule.key, {
                                  periodType: 'fixed',
                                  periodUnit: 'quarter',
                                  periodLength: 1,
                                  anchorType: 'calendar_quarter',
                                  periodOffset: -1,
                                  aggregationType: 'sum'
                                });
                              } else if (value === 'quarter:0') {
                                handleUpdateRule(rule.key, {
                                  periodType: 'fixed',
                                  periodUnit: 'quarter',
                                  periodLength: 1,
                                  anchorType: 'calendar_quarter',
                                  periodOffset: 0,
                                  aggregationType: 'sum'
                                });
                              } else if (value === 'year:-1') {
                                handleUpdateRule(rule.key, {
                                  periodType: 'fixed',
                                  periodUnit: 'year',
                                  periodLength: 1,
                                  anchorType: 'calendar_year',
                                  periodOffset: -1,
                                  aggregationType: 'sum'
                                });
                              } else if (value === 'year:-2:annual_fee_month') {
                                handleUpdateRule(rule.key, {
                                  periodType: 'fixed',
                                  periodUnit: 'year',
                                  periodLength: 1,
                                  anchorType: 'annual_fee_month',
                                  periodOffset: -2,
                                  aggregationType: 'sum'
                                });
                              } else if (value === 'year:0') {
                                handleUpdateRule(rule.key, {
                                  periodType: 'fixed',
                                  periodUnit: 'year',
                                  periodLength: 1,
                                  anchorType: 'calendar_year',
                                  periodOffset: 0,
                                  aggregationType: 'sum'
                                });
                              }
                            }}
                          >
                            <SelectTrigger className="h-8 w-[125px] text-xs">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="month:-1">전월 (월간)</SelectItem>
                              <SelectItem value="month:0">당월 (월간)</SelectItem>
                              <SelectItem value="quarter:-1">직전 분기</SelectItem>
                              <SelectItem value="quarter:0">당분기</SelectItem>
                              <SelectItem value="year:-2:annual_fee_month">연회비 결제월 기준 연간 실적</SelectItem>
                              <SelectItem value="year:0">당해 연도</SelectItem>
                              <SelectItem value="year:-1">전년도</SelectItem>
                            </SelectContent>
                          </Select>
                          <Button type="button" size="icon-xs" variant="ghost" onClick={() => handleRemoveRule(rule.key)} aria-label="규칙 삭제">
                            <Trash2 className="size-3.5 text-destructive" />
                          </Button>
                        </div>
                      </div>

                      <div className="space-y-2.5">
                        {rule.tiers.map((tier, tierIndex) => {
                          const numericThreshold = tier.threshold ? Number(tier.threshold) : null;
                          const manwonPreview =
                            numericThreshold !== null && Number.isFinite(numericThreshold) && numericThreshold >= 10000 ? `${(numericThreshold / 10000).toLocaleString('ko-KR')}만원` : null;

                          return (
                            <div key={tier.key} className="space-y-2 rounded-md border border-border/80 bg-muted/20 p-2.5">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2">
                                  <Badge variant="count">{tierIndex + 1}구간</Badge>
                                  <Input
                                    value={tier.threshold}
                                    onChange={(e) => handleUpdateTier(rule.key, tier.key, { threshold: e.target.value.replace(/[^0-9]/g, '') })}
                                    placeholder="기준 금액(원) 예: 300000"
                                    className="h-8 w-44 text-xs tabular-nums"
                                    inputMode="numeric"
                                  />
                                  {manwonPreview ? <span className="text-xs font-medium text-muted-foreground tabular-nums">{manwonPreview} 이상</span> : null}
                                </div>
                                <Button type="button" size="icon-xs" variant="ghost" onClick={() => handleRemoveTier(rule.key, tier.key)} aria-label="구간 삭제">
                                  <Trash2 className="size-3.5 text-muted-foreground hover:text-destructive" />
                                </Button>
                              </div>
                              <textarea
                                rows={3}
                                value={tier.benefitText}
                                onChange={(e) => handleUpdateTier(rule.key, tier.key, { benefitText: e.target.value })}
                                placeholder="구간별 혜택 내용을 입력하세요 (예: 월 통합 할인 한도 1만원, 커피 10%·대중교통 10% 할인)"
                                className="w-full resize-y rounded-md border border-border-strong bg-card px-2.5 py-2 text-xs leading-relaxed text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
                              />
                            </div>
                          );
                        })}
                        <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => handleAddTier(rule.key)}>
                          <Plus className="size-3.5" />
                          구간 추가
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4">
              <FormField label="실적 조건 설명">
                {(id) => (
                  <textarea
                    id={id}
                    rows={2}
                    value={performanceDescription}
                    onChange={(e) => setPerformanceDescription(e.target.value)}
                    placeholder="예: 전월 1일~말일 국내외 일시불·할부 이용금액 30만원 이상"
                    className="w-full rounded-md border border-border-strong bg-card px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
                  />
                )}
              </FormField>

              <FormField label="실적 제외 항목">
                {(id) => (
                  <textarea
                    id={id}
                    rows={2}
                    value={exclusionText}
                    onChange={(e) => setExclusionText(e.target.value)}
                    placeholder="예: 국세·지방세, 아파트관리비, 상품권, 선불카드 충전"
                    className="w-full rounded-md border border-border-strong bg-card px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
                  />
                )}
              </FormField>

              <FormField label="주요 혜택 설명">
                {(id) => (
                  <textarea
                    id={id}
                    rows={3}
                    value={benefitDescription}
                    onChange={(e) => setBenefitDescription(e.target.value)}
                    placeholder="예: 국내외 가맹점 0.7% 할인 (전월 실적·한도 없음)"
                    className="w-full rounded-md border border-border-strong bg-card px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
                  />
                )}
              </FormField>
            </div>
          </DialogBody>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={submitting}>
              취소
            </Button>
            <Button type="submit" variant={env === 'prd' ? 'destructive' : 'primary'} disabled={submitting}>
              {submitting ? '저장 중...' : isEdit ? '수정 저장' : '카드 등록'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
