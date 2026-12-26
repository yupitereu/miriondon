'use client';

import { CARD_NO_PERFORMANCE_PERIOD, CARD_RULE_PERIODS } from '@repo/domain';
import { Button, NumberInput, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@repo/ui-core';
import { Plus, Trash2 } from 'lucide-react';

import { CARD_RULE_PERIOD_OPTIONS, type CardRulePeriod, type DraftPerformanceRule } from '../model/types';

import { formatWon } from '@/shared/lib';

const ANCHOR_MONTH_OPTIONS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;

const getRollingAverageMonths = (period: CardRulePeriod): number | null => (period === CARD_RULE_PERIODS.ROLLING_3M_AVG || period === CARD_RULE_PERIODS.PREV_3M_AVG ? 3 : null);

export const validateDraftPerformanceRules = (rules: readonly DraftPerformanceRule[]): { errors: string[]; invalidFields: Set<string> } => {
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
    if (rule.period === CARD_RULE_PERIODS.ANCHOR_YEAR && (!rule.anchorMonth || rule.anchorMonth < 1 || rule.anchorMonth > 12)) {
      invalidFields.add(`rule-anchor-${rule.id}`);
      hasAnchorMonthError = true;
    }
    if (rule.period !== CARD_NO_PERFORMANCE_PERIOD) {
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
  return { errors, invalidFields };
};

export const CardPerformanceRulesEditor = ({
  rules,
  onChange,
  invalidFields,
  onClearInvalid
}: {
  rules: readonly DraftPerformanceRule[];
  onChange: (next: DraftPerformanceRule[]) => void;
  invalidFields: ReadonlySet<string>;
  onClearInvalid: (key: string) => void;
}) => {
  const isMulti = rules.length > 1;
  const isNoConditionSingle = rules.length === 1 && rules[0]?.period === CARD_NO_PERFORMANCE_PERIOD;
  const usedPeriods = new Set(rules.map((rule) => rule.period));
  const nextAvailablePeriod = CARD_RULE_PERIOD_OPTIONS.find((option) => option !== CARD_NO_PERFORMANCE_PERIOD && !usedPeriods.has(option));

  const updateRule = (ruleId: string, updater: (rule: DraftPerformanceRule) => DraftPerformanceRule) => {
    onChange(rules.map((rule) => (rule.id === ruleId ? updater(rule) : rule)));
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-foreground">실적 기준 · 단계</h3>
          <p className="text-xs text-muted-foreground break-keep">혜택별로 산정 기간이 다르면 실적 기준을 추가해 함께 관리해요.</p>
        </div>
        {!isNoConditionSingle && nextAvailablePeriod ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() =>
              onChange([
                ...rules,
                {
                  id: `rule-${Date.now()}`,
                  period: nextAvailablePeriod,
                  anchorMonth: nextAvailablePeriod === CARD_RULE_PERIODS.ANCHOR_YEAR ? 1 : null,
                  tiers: [{ id: `tier-${Date.now()}-0`, threshold: null, benefit: '' }]
                }
              ])
            }
          >
            <Plus className="size-3.5" /> 실적 기준 추가
          </Button>
        ) : null}
      </div>

      {rules.map((rule, ruleIndex) => {
        const rollingAvgMonths = getRollingAverageMonths(rule.period);
        const isNoCondition = rule.period === CARD_NO_PERFORMANCE_PERIOD;
        const selectablePeriods = CARD_RULE_PERIOD_OPTIONS.filter((option) => {
          if (isMulti && option === CARD_NO_PERFORMANCE_PERIOD) return false;
          return option === rule.period || !usedPeriods.has(option);
        });

        return (
          <div key={rule.id} className="flex flex-col gap-3 rounded-xl border border-border bg-muted/20 p-3.5">
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-foreground">{isMulti ? `실적 기준 ${ruleIndex + 1}` : '실적 산정 기간'}</span>
                {isMulti ? (
                  <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-destructive" onClick={() => onChange(rules.filter((item) => item.id !== rule.id))}>
                    <Trash2 className="size-3.5" /> 기준 삭제
                  </Button>
                ) : null}
              </div>
              <Select
                value={rule.period}
                onValueChange={(nextPeriod) => {
                  const period = nextPeriod as CardRulePeriod;
                  updateRule(rule.id, (prev) => ({
                    ...prev,
                    period,
                    anchorMonth: period === CARD_RULE_PERIODS.ANCHOR_YEAR ? (prev.anchorMonth ?? 1) : null,
                    tiers: period === CARD_NO_PERFORMANCE_PERIOD ? [] : prev.tiers.length ? prev.tiers : [{ id: `tier-${Date.now()}-0`, threshold: null, benefit: '' }]
                  }));
                  onClearInvalid(`rule-period-${rule.id}`);
                }}
              >
                <SelectTrigger invalid={invalidFields.has(`rule-period-${rule.id}`)}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {selectablePeriods.map((option) => (
                    <SelectItem key={option} value={option}>
                      {option}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {rule.period === CARD_RULE_PERIODS.ANCHOR_YEAR ? (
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
                        tiers: [...prev.tiers, { id: `tier-${Date.now()}-${prev.tiers.length}`, threshold: null, benefit: '' }]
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
                          allowNegative={false}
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
                        혜택 요약 <span className="text-[11px] font-normal text-muted-foreground">(선택)</span>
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
                          className="w-full resize-y rounded-md border border-border-strong bg-card px-3 py-2 text-base md:text-sm font-normal focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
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
    </div>
  );
};
