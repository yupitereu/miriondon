'use client';

import type { IncomeKind } from '@repo/domain';
import { EmptyState, FilterChipGroup, FilterMultiSelect, FilterResetButton, SearchFilterToolbar, SummaryHeroCard } from '@repo/ui-composition';
import {
  Badge,
  Button,
  Popover,
  PopoverContent,
  PopoverTrigger,
  SearchInput,
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  cn
} from '@repo/ui-core';
import { ChevronRight, CircleHelp, Plus, SlidersHorizontal } from 'lucide-react';
import { useMemo, useState } from 'react';

import { MemberAvatar, PaymentMethodIcon, type CategoryIconKey, type PaymentMethodVisual } from '@/entities/ledger';
import { CategoryIconChip, getCategoryColorValue } from '@/features/ledger-budget';
import { IncomeKindIcon } from '@/features/ledger-income';
import { SAVED_ROW_HIGHLIGHT_CLASS, formatWon } from '@/shared/lib';
import type { LedgerSettingsResponseDto } from '@/shared/types';

type Rule = LedgerSettingsResponseDto['recurringRules'][number];
type MemberInfo = { id: string; name: string };

type FixedRuleSectionConfig = {
  id: string;
  title: string;
  ariaLabel: string;
  popoverAriaLabel: string;
  popoverText: string;
  addAriaLabel: string;
  emptyTitle: string;
  emptyDescription: string;
  filteredEmptyTitle: string;
  searchPlaceholder: string;
  searchAriaLabel: string;
  badgeColumnLabel: string;
  memberFilterLabel: string;
  methodFilterLabel: string;
  amountColumnLabel: string;
  amountTextClass: string;
  buttonVariant: 'income' | 'expense';
};

const SECTION_CONFIG: Record<'income' | 'expense', FixedRuleSectionConfig> = {
  income: {
    id: 'fixed-income',
    title: '고정 수입',
    ariaLabel: '고정 수입 관리',
    popoverAriaLabel: '고정 수입 관리 안내',
    popoverText: '매월 반복되는 급여나 정기 수입을 등록하면 신규 생성 월 장부에 입금 예정으로 자동 추가돼요.',
    addAriaLabel: '고정 수입 추가',
    emptyTitle: '등록된 고정 수입이 없어요',
    emptyDescription: '매월 들어오는 급여나 정기 수입을 등록하면 월 예산과 바로 대조할 수 있어요.',
    filteredEmptyTitle: '조건에 맞는 고정 수입이 없어요',
    searchPlaceholder: '고정 수입 검색',
    searchAriaLabel: '고정 수입 검색',
    badgeColumnLabel: '분류',
    memberFilterLabel: '구성원',
    methodFilterLabel: '입금 계좌',
    amountColumnLabel: '예정 금액',
    amountTextClass: 'text-income',
    buttonVariant: 'income'
  },
  expense: {
    id: 'fixed-expense',
    title: '고정 지출',
    ariaLabel: '고정 지출 관리',
    popoverAriaLabel: '고정 지출 관리 안내',
    popoverText: '매월 반복되는 구독·통신비·공과금 등을 등록하면 신규 생성 월 장부에 예정 지출로 자동 추가되어 생활비와 카드 실적에 선반영돼요.',
    addAriaLabel: '고정 지출 추가',
    emptyTitle: '등록된 고정 지출이 없어요',
    emptyDescription: '매월 고정으로 나가는 지출을 등록하면 신규 생성 월 장부에 예정 지출로 자동 반영해요.',
    filteredEmptyTitle: '조건에 맞는 고정 지출이 없어요',
    searchPlaceholder: '고정 지출 검색',
    searchAriaLabel: '고정 지출 검색',
    badgeColumnLabel: '분류',
    memberFilterLabel: '실사용자',
    methodFilterLabel: '결제 수단',
    amountColumnLabel: '예정 금액',
    amountTextClass: 'text-expense',
    buttonVariant: 'expense'
  }
};

type FixedRuleSectionProps = {
  ledgerId: string;
  kind: 'income' | 'expense';
  rules: Rule[];
  resolveMember: (memberId: string) => MemberInfo;
  resolveBadgeLabel: (rule: Rule) => string;
  resolveCategoryMeta?: (rule: Rule) => { iconKey?: CategoryIconKey; color?: number } | undefined;
  resolveMethodLabel: (rule: Rule) => string;
  resolveMethodVisual?: (methodKey: string) => PaymentMethodVisual | undefined;
  methodOrder?: readonly string[];
  onAdd: () => void;
  onEdit: (rule: Rule) => void;
  highlightedRuleId?: string | null;
  showMember?: boolean;
};

const getRuleMethodKey = (rule: Rule) => {
  if (rule.cardId) return `card:${rule.cardId}`;
  if (rule.assetId) return `asset:${rule.assetId}`;
  return 'none';
};

const getRuleDisplayAmount = (kind: 'income' | 'expense', rule: Rule) => {
  if (rule.amount === null) return { net: null, discount: 0 };
  const amount = Number(rule.amount) || 0;
  const discount = kind === 'expense' ? Math.max(0, Number(rule.discountAmount ?? '0') || 0) : 0;
  return { net: Math.max(0, amount - discount), discount };
};

/** 고정 수입 또는 고정 지출 목록(검색·필터 + 모바일 구분선 리스트 + 태블릿/PC 테이블) 섹션. */
export const FixedRuleSection = ({ ledgerId, kind, rules, resolveMember, resolveBadgeLabel, resolveCategoryMeta, resolveMethodLabel, resolveMethodVisual, methodOrder, onAdd, onEdit, highlightedRuleId, showMember }: FixedRuleSectionProps) => {
  const config = SECTION_CONFIG[kind];

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategories, setSelectedCategories] = useState<Set<string>>(() => new Set());
  const [selectedMembers, setSelectedMembers] = useState<Set<string>>(() => new Set());
  const [selectedMethods, setSelectedMethods] = useState<Set<string>>(() => new Set());
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);

  const enrichedRules = useMemo(() => {
    const sorted = [...rules].sort((a, b) => b.day - a.day || (a.title || a.payer || '').localeCompare(b.title || b.payer || '', 'ko'));
    return sorted.map((rule) => {
      const member = resolveMember(kind === 'expense' && rule.personId ? rule.personId : rule.ownerMemberId);
      const badgeLabel = resolveBadgeLabel(rule);
      const categoryKey = kind === 'expense' ? (rule.categoryId ?? 'uncategorized') : badgeLabel;
      const methodKey = getRuleMethodKey(rule);
      const methodLabel = resolveMethodLabel(rule);
      return { rule, member, badgeLabel, categoryKey, methodKey, methodLabel };
    });
  }, [kind, resolveBadgeLabel, resolveMember, resolveMethodLabel, rules]);

  const categoryMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of enrichedRules) {
      if (!map.has(item.categoryKey)) map.set(item.categoryKey, item.badgeLabel);
    }
    return map;
  }, [enrichedRules]);

  const categoryOptions = useMemo(
    () => Array.from(categoryMap.entries()).sort((a, b) => a[1].localeCompare(b[1], 'ko')).map(([value]) => value),
    [categoryMap]
  );

  const memberOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of enrichedRules) {
      if (!map.has(item.member.id)) map.set(item.member.id, item.member.name);
    }
    return Array.from(map.entries()).sort((a, b) => a[1].localeCompare(b[1], 'ko')).map(([value]) => value);
  }, [enrichedRules]);

  const methodMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of enrichedRules) {
      if (!map.has(item.methodKey)) map.set(item.methodKey, item.methodLabel);
    }
    return map;
  }, [enrichedRules]);

  const methodOptions = useMemo(() => {
    const entries = Array.from(methodMap.entries());
    if (!methodOrder || methodOrder.length === 0) {
      return entries.sort((a, b) => a[1].localeCompare(b[1], 'ko')).map(([value]) => value);
    }
    const orderIndex = new Map(methodOrder.map((key, index) => [key, index]));
    return entries
      .sort(([keyA, labelA], [keyB, labelB]) => {
        const indexA = orderIndex.get(keyA);
        const indexB = orderIndex.get(keyB);
        if (indexA !== undefined && indexB !== undefined) return indexA - indexB;
        if (indexA !== undefined) return -1;
        if (indexB !== undefined) return 1;
        return labelA.localeCompare(labelB, 'ko');
      })
      .map(([value]) => value);
  }, [methodMap, methodOrder]);

  const filteredRules = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLowerCase();

    return enrichedRules.filter(({ rule, member, badgeLabel, categoryKey, methodKey, methodLabel }) => {
      if (selectedCategories.size > 0 && !selectedCategories.has(categoryKey)) return false;
      if (selectedMembers.size > 0 && !selectedMembers.has(member.id)) return false;
      if (selectedMethods.size > 0 && !selectedMethods.has(methodKey)) return false;
      if (normalizedQuery) {
        const haystack = [rule.title, rule.payer, badgeLabel, methodLabel, member.name].filter(Boolean).join(' ').toLowerCase();
        if (!haystack.includes(normalizedQuery)) return false;
      }
      return true;
    });
  }, [enrichedRules, searchQuery, selectedCategories, selectedMembers, selectedMethods]);

  const renderCategoryIcon = (rule: Rule, badgeLabel: string) => {
    if (kind === 'income') {
      return <IncomeKindIcon kind={badgeLabel as IncomeKind} size="sm" withChip />;
    }
    const meta = resolveCategoryMeta?.(rule);
    if (!meta) return null;
    return <CategoryIconChip name={badgeLabel} iconKey={meta.iconKey} color={getCategoryColorValue(meta.color)} size="sm" />;
  };

  const renderCategoryBadge = (rule: Rule, badgeLabel: string) => {
    if (kind === 'income') {
      return (
        <span className="inline-flex min-w-0 items-center gap-1.5 font-medium text-foreground">
          <IncomeKindIcon kind={badgeLabel as IncomeKind} size="xs" withChip decorative />
          <span className="truncate">{badgeLabel}</span>
        </span>
      );
    }
    const meta = resolveCategoryMeta?.(rule);
    if (!meta) return <span className="font-medium text-muted-foreground">{badgeLabel}</span>;
    const colorValue = getCategoryColorValue(meta.color);
    return (
      <span className="inline-flex min-w-0 items-center gap-1.5 font-medium text-foreground">
        <CategoryIconChip name={badgeLabel} iconKey={meta.iconKey} color={colorValue} size="xs" />
        <span className="truncate">{badgeLabel}</span>
      </span>
    );
  };

  const selectedFilterCount = selectedCategories.size + selectedMembers.size + selectedMethods.size;
  const hasActiveFilters = Boolean(searchQuery.trim()) || selectedFilterCount > 0;

  const handleResetDetailFilters = () => {
    setSelectedCategories(new Set());
    setSelectedMembers(new Set());
    setSelectedMethods(new Set());
  };

  const handleResetFilters = () => {
    setSearchQuery('');
    handleResetDetailFilters();
  };

  const showMemberColumn = showMember ?? memberOptions.length > 1;
  const filterGroups = [
    {
      key: 'category',
      label: config.badgeColumnLabel,
      options: categoryOptions,
      selected: selectedCategories,
      onChange: setSelectedCategories,
      renderOption: (option: string) => categoryMap.get(option) ?? option
    },
    ...(showMemberColumn
      ? [
          {
            key: 'member',
            label: config.memberFilterLabel,
            options: memberOptions,
            selected: selectedMembers,
            onChange: setSelectedMembers,
            renderOption: (option: string) => <MemberAvatar ledgerId={ledgerId} memberId={option} size="xs" variant="compact" />
          }
        ]
      : []),
    {
      key: 'method',
      label: config.methodFilterLabel,
      options: methodOptions,
      selected: selectedMethods,
      onChange: setSelectedMethods,
      renderOption: (option: string) => {
        const label = methodMap.get(option) ?? option;
        const visual = resolveMethodVisual?.(option);
        if (!visual) return label;
        return (
          <span className="inline-flex min-w-0 max-w-full items-center gap-1.5">
            <PaymentMethodIcon kind={visual.kind} assetKind={visual.assetKind} issuer={visual.issuer} label={label} plateColor={visual.plateColor} plateOrientation={visual.plateOrientation} />
            <span className="truncate">{label}</span>
          </span>
        );
      }
    }
  ] as const;

  const heroStats = useMemo(() => {
    let activeCount = 0;
    let inactiveCount = 0;
    let monthlyTotal = 0;
    let monthlyDiscount = 0;
    for (const { rule } of filteredRules) {
      if (rule.status === 'active') {
        activeCount += 1;
        const { net, discount } = getRuleDisplayAmount(kind, rule);
        monthlyTotal += net ?? 0;
        monthlyDiscount += discount;
      } else {
        inactiveCount += 1;
      }
    }
    return { activeCount, inactiveCount, monthlyTotal, annualTotal: monthlyTotal * 12, monthlyDiscount };
  }, [filteredRules, kind]);

  return (
    <div className="flex flex-col gap-stack-mobile lg:gap-stack-desktop">
      <SummaryHeroCard
        variant={kind === 'income' ? 'hero-income' : 'hero-expense'}
        title={kind === 'income' ? '월 고정 수입 합계' : '월 고정 지출 합계'}
        value={heroStats.activeCount > 0 ? formatWon(heroStats.monthlyTotal) : '0원'}
        aria-label={
          hasActiveFilters
            ? kind === 'income'
              ? '검색 결과 고정 수입 요약'
              : '검색 결과 고정 지출 요약'
            : kind === 'income'
              ? '월 고정 수입 요약'
              : '월 고정 지출 요약'
        }
        action={
          hasActiveFilters ? (
            <span className="rounded-full border border-hero-foreground/25 bg-hero-foreground/15 px-3 py-0.5 text-[11px] font-semibold text-hero-foreground">검색 결과</span>
          ) : null
        }
        helpLabel={kind === 'income' ? '월 고정 수입 합계 안내' : '월 고정 지출 합계 안내'}
        helpText={kind === 'income' ? '활성 상태인 고정 수입의 월 합계예요.' : '활성 상태인 고정 지출의 할인 반영 월 합계예요.'}
        mobileSummary={[
          { label: '연 환산', value: formatWon(heroStats.annualTotal) },
          { label: '활성 건수', value: `${heroStats.activeCount}건` }
        ]}
        groups={[
          {
            key: 'totals',
            items: [
              { label: '연 환산 (×12)', value: formatWon(heroStats.annualTotal) },
              ...(kind === 'expense' && heroStats.monthlyDiscount > 0 ? [{ label: '할인 금액', value: formatWon(heroStats.monthlyDiscount) }] : [])
            ]
          },
          {
            key: 'counts',
            items: [
              { label: '활성 건수', value: `${heroStats.activeCount}건` },
              ...(heroStats.inactiveCount > 0 ? [{ label: '비활성 건수', value: `${heroStats.inactiveCount}건` }] : [])
            ]
          }
        ]}
      />
      <section id={config.id} className="scroll-mt-20 rounded-xl border border-border bg-card p-4 sm:p-5" aria-label={config.ariaLabel}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <h2 className="text-base font-bold">{config.title}</h2>
          <Popover>
            <PopoverTrigger asChild>
              <button
                type="button"
                aria-label={config.popoverAriaLabel}
                className="-my-1 inline-flex size-6 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              >
                <CircleHelp aria-hidden="true" className="size-3.5" />
              </button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-[min(18rem,calc(100vw-2rem))] p-3 text-xs leading-relaxed text-foreground break-keep">
              {config.popoverText}
            </PopoverContent>
          </Popover>
        </div>
        <Button type="button" variant={config.buttonVariant} size="sm" aria-label={config.addAriaLabel} onClick={onAdd}>
          <Plus aria-hidden="true" className="size-4" /> 추가
        </Button>
      </div>

      {rules.length > 0 ? (
        <div className="mb-3">
          <SearchFilterToolbar
            ariaLabel={`${config.title} 검색 및 상세 검색`}
            search={
              <SearchInput
                size="md"
                value={searchQuery}
                onValueChange={setSearchQuery}
                placeholder={config.searchPlaceholder}
                aria-label={config.searchAriaLabel}
                wrapperClassName="min-w-0 flex-1"
              />
            }
            mobileAction={
              <button
                type="button"
                aria-label={selectedFilterCount > 0 ? `${config.title} 상세 검색 ${selectedFilterCount}개 선택됨` : `${config.title} 상세 검색`}
                onClick={() => setMobileFilterOpen(true)}
                className={cn(
                  'inline-flex min-h-control-md shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-3 text-xs transition-colors md:hidden',
                  selectedFilterCount > 0 ? 'border-primary bg-primary-tint font-bold text-primary' : 'border-border bg-card font-semibold text-foreground hover:bg-muted/40'
                )}
              >
                <SlidersHorizontal className="size-4 shrink-0" />
                <span className="hidden min-[360px]:inline">상세 검색</span>
                {selectedFilterCount > 0 ? (
                  <span className="inline-flex min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-extrabold text-primary-foreground tabular-nums">
                    {selectedFilterCount}
                  </span>
                ) : null}
              </button>
            }
            filters={
              <>
                {filterGroups.map((group) => (
                  <FilterMultiSelect
                    key={group.key}
                    label={group.label}
                    options={group.options}
                    selected={group.selected}
                    onChange={group.onChange}
                    renderOption={'renderOption' in group ? group.renderOption : undefined}
                  />
                ))}
                {hasActiveFilters ? <FilterResetButton onClick={handleResetFilters} /> : null}
              </>
            }
          />
        </div>
      ) : null}

      {rules.length === 0 ? (
        <EmptyState title={config.emptyTitle} description={config.emptyDescription} />
      ) : filteredRules.length === 0 ? (
        <EmptyState
          title={config.filteredEmptyTitle}
          description="검색어나 필터 조건을 조정해 보세요."
          actions={
            <Button type="button" variant="outline" size="md" onClick={handleResetFilters}>
              필터 초기화
            </Button>
          }
        />
      ) : (
        <>
          <div className="-mx-4 overflow-hidden border-t border-border sm:-mx-5 md:hidden">
            {Array.from(
              filteredRules.reduce((groups, entry) => {
                const list = groups.get(entry.rule.day) ?? [];
                list.push(entry);
                groups.set(entry.rule.day, list);
                return groups;
              }, new Map<number, typeof filteredRules>())
            ).map(([day, dayItems]) => (
              <section key={day} aria-label={`매월 ${day}일 ${config.title} 내역`} className="border-t border-border-strong/60 first:border-t-0">
                <div className="border-b border-border/60 bg-muted/70 px-list-x py-1.5 text-xs font-bold text-foreground/75 tabular-nums">매월 {day}일</div>
                <div className="divide-y divide-border">
                  {dayItems.map(({ rule, member, badgeLabel, methodKey, methodLabel }) => {
                    const isPaused = rule.status === 'paused';
                    const displayTitle = rule.payer || rule.title || (kind === 'income' ? '고정 수입' : '고정 지출');
                    const description = rule.payer && rule.title && rule.title !== rule.payer ? rule.title : null;
                    const { net, discount } = getRuleDisplayAmount(kind, rule);
                    return (
                      <div
                        key={rule.id}
                        role="button"
                        tabIndex={0}
                        aria-label={`${displayTitle} 수정`}
                        className={cn(
                          'flex min-h-20 cursor-pointer items-center gap-3 px-list-x py-list-y text-left transition-colors duration-500 hover:bg-muted/35 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary',
                          isPaused && 'opacity-70',
                          rule.id === highlightedRuleId && SAVED_ROW_HIGHLIGHT_CLASS
                        )}
                        onClick={() => onEdit(rule)}
                        onKeyDown={(event) => {
                          if (event.key !== 'Enter' && event.key !== ' ') return;
                          event.preventDefault();
                          onEdit(rule);
                        }}
                      >
                        {renderCategoryIcon(rule, badgeLabel)}
                        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                          <div className="flex min-w-0 items-center gap-1.5">
                            <strong className="truncate text-sm font-bold text-foreground">{displayTitle}</strong>
                            {isPaused ? (
                              <Badge variant="warning" className="shrink-0">
                                일시중지
                              </Badge>
                            ) : null}
                          </div>
                          {description ? <p className="truncate text-xs leading-snug text-muted-foreground">{description}</p> : null}
                          <div className="mt-0.5 flex min-w-0 items-center gap-1 text-[11px] font-medium leading-tight text-muted-foreground">
                            {showMemberColumn ? (
                              <MemberAvatar ledgerId={ledgerId} memberId={member.id} size="xs" variant="avatar" />
                            ) : (() => {
                              const visual = resolveMethodVisual?.(methodKey);
                              return visual ? <PaymentMethodIcon kind={visual.kind} assetKind={visual.assetKind} issuer={visual.issuer} label={methodLabel} plateColor={visual.plateColor} plateOrientation={visual.plateOrientation} /> : null;
                            })()}
                            <span className="truncate">{methodLabel}</span>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5 leading-5">
                          <div className="text-right">
                            <strong className={cn('block text-sm font-bold whitespace-nowrap tabular-nums', config.amountTextClass)}>
                              {net === null ? '금액 미입력' : formatWon(net)}
                            </strong>
                            {discount > 0 ? <span className="block text-[11px] font-medium whitespace-nowrap text-muted-foreground tabular-nums">할인 -{formatWon(discount)}</span> : null}
                          </div>
                          <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground/60" />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>

          <div className="hidden overflow-hidden rounded-lg border border-border md:block">
            <table className="w-full table-fixed border-collapse text-sm">
              <thead className="bg-muted/40 text-xs text-muted-foreground">
                <tr className="border-b border-border">
                  <th scope="col" className="w-20 px-2 py-list-y text-center font-medium whitespace-nowrap lg:w-24">
                    예정일
                  </th>
                  <th scope="col" className="w-24 px-2 py-list-y text-center font-medium whitespace-nowrap">
                    {config.badgeColumnLabel}
                  </th>
                  <th scope="col" className="px-3 py-list-y text-left font-medium whitespace-nowrap">
                    내용
                  </th>
                  <th scope="col" className="w-32 px-2 py-list-y text-left font-medium whitespace-nowrap lg:w-40">
                    {config.methodFilterLabel}
                  </th>
                  {showMemberColumn ? (
                    <th scope="col" className="w-14 px-2 py-list-y text-center font-medium whitespace-nowrap xl:w-24">
                      {config.memberFilterLabel}
                    </th>
                  ) : null}
                  <th scope="col" className="w-32 px-3 py-list-y text-right font-medium whitespace-nowrap lg:w-36">
                    {config.amountColumnLabel}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredRules.map(({ rule, member, badgeLabel, methodKey, methodLabel }) => {
                  const isPaused = rule.status === 'paused';
                  const displayTitle = rule.payer || rule.title || (kind === 'income' ? '고정 수입' : '고정 지출');
                  const description = rule.payer && rule.title && rule.title !== rule.payer ? rule.title : null;
                  const { net, discount } = getRuleDisplayAmount(kind, rule);
                  return (
                    <tr
                      key={rule.id}
                      role="button"
                      tabIndex={0}
                      aria-label={`${displayTitle} 수정`}
                      onClick={() => onEdit(rule)}
                      onKeyDown={(event) => {
                        if (event.key !== 'Enter' && event.key !== ' ') return;
                        event.preventDefault();
                        onEdit(rule);
                      }}
                      className={cn(
                        'cursor-pointer transition-colors duration-500 hover:bg-muted/35 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary',
                        isPaused && 'opacity-70',
                        rule.id === highlightedRuleId && SAVED_ROW_HIGHLIGHT_CLASS
                      )}
                    >
                      <td className="px-2 py-list-y text-center text-xs">
                        <p className="font-semibold text-foreground tabular-nums">매월 {rule.day}일</p>
                        {isPaused ? <p className="mt-0.5 text-[11px] font-medium text-warning">일시중지</p> : null}
                      </td>
                      <td className="px-2 py-list-y text-center text-xs font-medium text-foreground whitespace-nowrap">
                        <div className="flex justify-center">{renderCategoryBadge(rule, badgeLabel)}</div>
                      </td>
                      <td className="px-3 py-list-y">
                        <p className="truncate font-semibold text-foreground">{displayTitle}</p>
                        {description || (!rule.payer && kind === 'income') ? (
                          <p className="truncate text-xs text-muted-foreground">{description ?? '지급처 미입력'}</p>
                        ) : null}
                      </td>
                      <td className="min-w-0 px-2 py-list-y">
                        <p className="flex min-w-0 items-center gap-1.5 text-xs font-medium text-foreground">
                          {(() => {
                            const visual = resolveMethodVisual?.(methodKey);
                            return visual ? <PaymentMethodIcon kind={visual.kind} assetKind={visual.assetKind} issuer={visual.issuer} label={methodLabel} plateColor={visual.plateColor} plateOrientation={visual.plateOrientation} /> : null;
                          })()}
                          <span className="truncate">{methodLabel}</span>
                        </p>
                      </td>
                      {showMemberColumn ? (
                        <td className="px-2 py-list-y text-center whitespace-nowrap">
                          <span className="inline-flex justify-center xl:hidden">
                            <MemberAvatar ledgerId={ledgerId} memberId={member.id} size="xs" variant="avatar" />
                          </span>
                          <span className="hidden justify-center xl:inline-flex">
                            <MemberAvatar ledgerId={ledgerId} memberId={member.id} size="xs" variant="compact" />
                          </span>
                        </td>
                      ) : null}
                      <td className="px-3 py-list-y text-right whitespace-nowrap tabular-nums">
                        <p className={cn('font-bold', config.amountTextClass)}>{net === null ? '금액 미입력' : formatWon(net)}</p>
                        {discount > 0 ? <p className="mt-0.5 text-[11px] font-medium text-muted-foreground">할인 -{formatWon(discount)}</p> : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      <Sheet open={mobileFilterOpen} onOpenChange={setMobileFilterOpen}>
        <SheetContent side="bottom">
          <SheetHeader>
            <SheetTitle>{config.title} 상세 검색</SheetTitle>
            <SheetDescription>
              {config.badgeColumnLabel}·{config.memberFilterLabel}·{config.methodFilterLabel}을 선택해 좁혀 볼 수 있어요.
            </SheetDescription>
          </SheetHeader>
          <SheetBody className="max-h-[60dvh] gap-4 overflow-y-auto pb-1">
            {filterGroups.map((group) => (
              <FilterChipGroup
                key={group.key}
                label={group.label}
                options={group.options}
                selected={group.selected}
                onChange={group.onChange}
                renderOption={'renderOption' in group ? group.renderOption : undefined}
              />
            ))}
          </SheetBody>
          <SheetFooter className="grid grid-cols-3 gap-2">
            <Button type="button" variant="outline" size="md" disabled={selectedFilterCount === 0} onClick={handleResetDetailFilters}>
              초기화
            </Button>
            <Button type="button" variant="primary" size="md" className="col-span-2 tabular-nums" onClick={() => setMobileFilterOpen(false)}>
              {filteredRules.length}건 보기
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
      </section>
    </div>
  );
};
