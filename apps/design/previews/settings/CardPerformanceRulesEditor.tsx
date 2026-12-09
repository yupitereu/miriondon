'use client';

import { Button, Input, NumberInput, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@repo/ui-core';
import { Calendar, Plus, Trash2 } from 'lucide-react';

import { CARD_RULE_PERIOD_OPTIONS, formatPerformancePeriodLabel, getRollingAverageMonths, needsCardIssuedAt, type CardPerformanceRule, type CardRulePeriod } from '@/previews/settings/settings-model';
import { formatWon } from '@/shared/design-format';

export type DraftPerformanceTier = {
  id: string;
  threshold: number | null;
  benefit: string;
  limit: number | null;
  limitUnit?: '원' | '점';
};

export type DraftPerformanceRule = {
  id: string;
  period: CardRulePeriod;
  anchorMonth: number | null;
  tiers: DraftPerformanceTier[];
};

const ANCHOR_MONTH_OPTIONS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;

export const toDraftPerformanceRules = (rules: readonly CardPerformanceRule[]): DraftPerformanceRule[] =>
  rules.map((rule) => ({
    id: rule.id,
    period: rule.period,
    anchorMonth: rule.anchorMonth ?? null,
    tiers: rule.tiers.map((tier) => ({
      id: tier.id,
      threshold: tier.threshold,
      benefit: tier.benefit,
      limit: tier.limit,
      limitUnit: tier.limitUnit
    }))
  }));

export const normalizePerformanceRules = (rules: readonly DraftPerformanceRule[]): CardPerformanceRule[] =>
  rules.map((rule) => ({
    id: rule.id,
    period: rule.period,
    anchorMonth: rule.period === '기준월 기준 연간' ? (rule.anchorMonth ?? undefined) : undefined,
    tiers:
      rule.period === '실적 조건 없음'
        ? []
        : rule.tiers.map((tier) => ({
            id: tier.id,
            threshold: tier.threshold ?? 0,
            benefit: tier.benefit.trim(),
            limit: tier.limit ?? 0,
            limitUnit: tier.limitUnit
          }))
  }));

export const validatePerformanceRules = (rules: readonly DraftPerformanceRule[], issuedAt: string): { errors: string[]; invalidFields: Set<string> } => {
  const errors: string[] = [];
  const invalidFields = new Set<string>();
  const seenPeriods = new Set<CardRulePeriod>();
  let hasDuplicatePeriod = false;
  let hasAnchorMonthError = false;
  let hasTierError = false;

  for (const rule of rules) {
    if (seenPeriods.has(rule.period)) {
      invalidFields.add(`rule-period-${rule.id}`);
      hasDuplicatePeriod = true;
    } else {
      seenPeriods.add(rule.period);
    }
    if (rule.period === '기준월 기준 연간' && (!rule.anchorMonth || rule.anchorMonth < 1 || rule.anchorMonth > 12)) {
      invalidFields.add(`rule-anchor-${rule.id}`);
      hasAnchorMonthError = true;
    }
    if (rule.period !== '실적 조건 없음') {
      for (let index = 0; index < rule.tiers.length; index += 1) {
        const tier = rule.tiers[index];
        if (!tier) continue;
        if (tier.threshold == null || !Number.isSafeInteger(tier.threshold) || tier.threshold < 0) {
          invalidFields.add(`tier-${tier.id}`);
          hasTierError = true;
        }
        if (index > 0 && (tier.threshold ?? 0) <= (rule.tiers[index - 1]?.threshold ?? 0)) {
          invalidFields.add(`tier-${tier.id}`);
          hasTierError = true;
        }
      }
    }
  }

  if (hasDuplicatePeriod) errors.push('같은 실적 산정 기간은 중복해서 추가할 수 없어요.');
  if (hasAnchorMonthError) errors.push('기준월 기준 연간 실적의 기준월을 선택해 주세요.');
  if (hasTierError) errors.push('각 실적 단계의 기준 금액을 오름차순으로 입력해 주세요.');
  if (needsCardIssuedAt(rules) && !issuedAt.trim()) {
    invalidFields.add('issuedAt');
    errors.push('카드 발급일 기준 연간 실적을 사용하려면 카드 발급일을 입력해 주세요.');
  }

  return { errors, invalidFields };
};

type CardPerformanceRulesEditorProps = {
  rules: readonly DraftPerformanceRule[];
  onChange: (next: DraftPerformanceRule[]) => void;
  issuedAt: string;
  onIssuedAtChange: (next: string) => void;
  invalidFields: ReadonlySet<string>;
  onClearInvalid: (key: string) => void;
  defaultLimitUnit?: '원' | '점';
};

export const CardPerformanceRulesEditor = ({ rules, onChange, issuedAt, onIssuedAtChange, invalidFields, onClearInvalid, defaultLimitUnit = '원' }: CardPerformanceRulesEditorProps) => {
  const isMulti = rules.length > 1;
  const isNoConditionSingle = rules.length === 1 && rules[0]?.period === '실적 조건 없음';
  const showIssuedAt = needsCardIssuedAt(rules);
  const usedPeriods = new Set(rules.map((rule) => rule.period));
  const nextAvailablePeriod = CARD_RULE_PERIOD_OPTIONS.find((option) => option !== '실적 조건 없음' && !usedPeriods.has(option));

  const updateRule = (ruleId: string, updater: (rule: DraftPerformanceRule) => DraftPerformanceRule) => {
    onChange(rules.map((rule) => (rule.id === ruleId ? updater(rule) : rule)));
  };

  const handleAddRule = () => {
    if (!nextAvailablePeriod) return;
    const nextRule: DraftPerformanceRule = {
      id: `rule-${Date.now()}`,
      period: nextAvailablePeriod,
      anchorMonth: nextAvailablePeriod === '기준월 기준 연간' ? 1 : null,
      tiers: [{ id: `tier-${Date.now()}-0`, threshold: null, benefit: '', limit: null, limitUnit: defaultLimitUnit }]
    };
    onChange([...rules, nextRule]);
  };

  const handleRemoveRule = (ruleId: string) => {
    if (rules.length <= 1) return;
    onChange(rules.filter((rule) => rule.id !== ruleId));
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-foreground">실적 기준 · 단계</h3>
          <p className="text-xs text-muted-foreground break-keep">혜택별로 산정 기간이 다르면 실적 기준을 추가해 함께 관리해요.</p>
        </div>
        {!isNoConditionSingle && nextAvailablePeriod ? (
          <Button type="button" size="sm" variant="outline" onClick={handleAddRule}>
            <Plus className="size-3.5" /> 실적 기준 추가
          </Button>
        ) : null}
      </div>

      {rules.map((rule, ruleIndex) => {
        const rollingAvgMonths = getRollingAverageMonths(rule.period);
        const isNoCondition = rule.period === '실적 조건 없음';
        const selectablePeriods = CARD_RULE_PERIOD_OPTIONS.filter((option) => {
          if (isMulti && option === '실적 조건 없음') return false;
          return option === rule.period || !usedPeriods.has(option);
        });

        return (
          <div key={rule.id} className="flex flex-col gap-3 rounded-xl border border-border bg-muted/15 p-3.5">
            {isMulti ? (
              <div className="flex items-center justify-between gap-2 border-b border-border/70 pb-2">
                <span className="text-xs font-bold text-foreground">실적 기준 {ruleIndex + 1}</span>
                <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-destructive" onClick={() => handleRemoveRule(rule.id)}>
                  <Trash2 className="size-3.5" /> 기준 삭제
                </Button>
              </div>
            ) : null}

            <div className="grid grid-cols-1 gap-3">
              <div className="flex flex-col gap-1.5">
                <span className="text-xs font-semibold text-foreground">실적 산정 기간</span>
                <Select
                  value={rule.period}
                  onValueChange={(value) => {
                    const nextPeriod = value as CardRulePeriod;
                    updateRule(rule.id, (prev) => ({
                      ...prev,
                      period: nextPeriod,
                      anchorMonth: nextPeriod === '기준월 기준 연간' ? (prev.anchorMonth ?? 1) : null,
                      tiers:
                        nextPeriod === '실적 조건 없음'
                          ? []
                          : prev.tiers.length === 0
                            ? [{ id: `tier-${Date.now()}`, threshold: null, benefit: '', limit: null, limitUnit: defaultLimitUnit }]
                            : prev.tiers
                    }));
                    onClearInvalid(`rule-period-${rule.id}`);
                    onClearInvalid(`rule-anchor-${rule.id}`);
                  }}
                >
                  <SelectTrigger invalid={invalidFields.has(`rule-period-${rule.id}`)}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {selectablePeriods.map((option) => (
                      <SelectItem key={option} value={option}>
                        {formatPerformancePeriodLabel({ period: option })}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {rule.period === '기준월 기준 연간' ? (
              <div className="flex flex-col gap-1.5 rounded-lg border border-border bg-card p-3">
                <span className="text-xs font-semibold text-foreground">연간 기준월</span>
                <Select
                  value={rule.anchorMonth ? String(rule.anchorMonth) : ''}
                  onValueChange={(value) => {
                    updateRule(rule.id, (prev) => ({ ...prev, anchorMonth: Number(value) }));
                    onClearInvalid(`rule-anchor-${rule.id}`);
                  }}
                >
                  <SelectTrigger invalid={invalidFields.has(`rule-anchor-${rule.id}`)}>
                    <SelectValue placeholder="기준월 선택" />
                  </SelectTrigger>
                  <SelectContent>
                    {ANCHOR_MONTH_OPTIONS.map((month) => (
                      <SelectItem key={month} value={String(month)}>
                        매년 {month}월 기준 (12개월)
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-[11px] leading-relaxed text-muted-foreground break-keep">발급 확정월 또는 연회비 청구월을 선택해요.</p>
              </div>
            ) : null}

            {isNoCondition ? (
              <p className="rounded-lg bg-muted/40 px-3 py-2 text-xs text-muted-foreground break-keep">전월·연간 실적 조건 없이 혜택을 받는 카드예요.</p>
            ) : (
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-bold text-foreground">실적 단계</h4>
                    <p className="text-[11px] text-muted-foreground">낮은 금액부터 오름차순으로 입력해요.</p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      updateRule(rule.id, (prev) => ({
                        ...prev,
                        tiers: [...prev.tiers, { id: `tier-${Date.now()}-${prev.tiers.length}`, threshold: null, benefit: '', limit: null, limitUnit: defaultLimitUnit }]
                      }))
                    }
                  >
                    <Plus className="size-3.5" /> 단계 추가
                  </Button>
                </div>

                {rule.tiers.map((tier, tierIndex) => {
                  const equivalentSum = rollingAvgMonths && tier.threshold && tier.threshold > 0 ? tier.threshold * rollingAvgMonths : null;
                  return (
                    <div key={tier.id} className="flex flex-col gap-2 rounded-lg border border-border bg-card p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-foreground">{tierIndex + 1}단계</span>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="h-7 px-2 text-destructive"
                          onClick={() => updateRule(rule.id, (prev) => ({ ...prev, tiers: prev.tiers.filter((item) => item.id !== tier.id) }))}
                        >
                          <Trash2 className="size-3.5" /> 삭제
                        </Button>
                      </div>
                      <label className="flex flex-col gap-1 text-xs font-semibold text-foreground">
                        {rollingAvgMonths ? '월평균 기준 금액' : '실적 기준 금액'}
                        <NumberInput
                          size="md"
                          aria-label={`${tierIndex + 1}단계 실적 기준 금액`}
                          placeholder={rollingAvgMonths ? '월평균 기준 금액' : '실적 기준 금액'}
                          suffix="원"
                          value={tier.threshold}
                          invalid={invalidFields.has(`tier-${tier.id}`)}
                          onValueChange={(next) => {
                            updateRule(rule.id, (prev) => ({
                              ...prev,
                              tiers: prev.tiers.map((item) => (item.id === tier.id ? { ...item, threshold: next } : item))
                            }));
                            onClearInvalid(`tier-${tier.id}`);
                          }}
                        />
                        {equivalentSum ? (
                          <span className="text-[11px] font-normal text-muted-foreground tabular-nums">
                            {rollingAvgMonths}개월 합산 기준 {formatWon(equivalentSum)} 이상
                          </span>
                        ) : null}
                      </label>
                      <label className="flex flex-col gap-1 text-xs font-semibold text-foreground">
                        혜택 요약 (선택)
                        <textarea
                          rows={2}
                          maxLength={2000}
                          aria-label={`${tierIndex + 1}단계 혜택 요약`}
                          placeholder="예: 온라인 쇼핑 5% 할인 (월 1만원 한도)"
                          value={tier.benefit}
                          onChange={(event) => {
                            const nextBenefit = event.target.value;
                            updateRule(rule.id, (prev) => ({
                              ...prev,
                              tiers: prev.tiers.map((item) => (item.id === tier.id ? { ...item, benefit: nextBenefit } : item))
                            }));
                          }}
                          className="w-full resize-y rounded-md border border-border-strong bg-card px-3 py-2 text-sm font-normal focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                        />
                      </label>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}

      {showIssuedAt ? (
        <div className="flex flex-col gap-1.5 rounded-xl border border-primary/25 bg-primary-tint/35 p-3.5">
          <label className="flex items-center gap-1.5 text-xs font-bold text-foreground">
            <Calendar aria-hidden="true" className="size-3.5 text-primary" />
            카드 발급일
          </label>
          <Input
            type="date"
            value={issuedAt}
            invalid={invalidFields.has('issuedAt')}
            onChange={(event) => {
              onIssuedAtChange(event.target.value);
              onClearInvalid('issuedAt');
            }}
          />
          <p className="text-[11px] leading-relaxed text-muted-foreground break-keep">발급일 기준 연간 실적 기간을 계산하는 데 사용해요.</p>
        </div>
      ) : null}
    </div>
  );
};
