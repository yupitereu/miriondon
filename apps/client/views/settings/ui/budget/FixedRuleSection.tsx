'use client';

import { EmptyState } from '@repo/ui-composition';
import { Badge, Button, Popover, PopoverContent, PopoverTrigger, cn } from '@repo/ui-core';
import { ArrowDownCircle, ArrowUpCircle, ChevronRight, CircleHelp, Pencil, Plus } from 'lucide-react';

import { MemberAvatar } from '@/entities/ledger';
import { formatWon } from '@/shared/lib';
import type { LedgerSettingsResponseDto } from '@/shared/types';

type Rule = LedgerSettingsResponseDto['recurringRules'][number];
type MemberInfo = { name: string; isNonMember: boolean };

type FixedRuleSectionConfig = {
  id: string;
  title: string;
  ariaLabel: string;
  popoverAriaLabel: string;
  popoverText: string;
  addAriaLabel: string;
  emptyTitle: string;
  emptyDescription: string;
  badgeColumnLabel: string;
  partyColumnLabel: string;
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
    popoverText: '매월 반복되는 급여나 정기 수입을 등록하면 신규 생성 월 장부에 입금 예정으로 자동 추가돼요. 고정 수입을 기반으로 기본 예산을 설정할 수 있어요.',
    addAriaLabel: '고정 수입 추가',
    emptyTitle: '등록된 고정 수입이 없어요',
    emptyDescription: '매월 들어오는 급여나 정기 수입을 등록하면 월 예산과 바로 대조할 수 있어요.',
    badgeColumnLabel: '소득 분류',
    partyColumnLabel: '입금 계좌 · 구성원',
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
    badgeColumnLabel: '지출 분류',
    partyColumnLabel: '결제 수단 · 실사용자',
    amountColumnLabel: '예정 금액',
    amountTextClass: 'text-expense',
    buttonVariant: 'expense'
  }
};

type FixedRuleSectionProps = {
  kind: 'income' | 'expense';
  rules: Rule[];
  resolveMember: (memberId: string) => MemberInfo;
  resolveBadgeLabel: (rule: Rule) => string;
  resolveMethodLabel: (rule: Rule) => string;
  onAdd: () => void;
  onEdit: (rule: Rule) => void;
};

/** 고정 수입 또는 고정 지출 목록(모바일 구분선 리스트 + 태블릿/PC 테이블) 섹션. */
export const FixedRuleSection = ({ kind, rules, resolveMember, resolveBadgeLabel, resolveMethodLabel, onAdd, onEdit }: FixedRuleSectionProps) => {
  const config = SECTION_CONFIG[kind];
  const Icon = kind === 'income' ? ArrowDownCircle : ArrowUpCircle;
  const sortedRules = [...rules].sort((a, b) => a.day - b.day || (a.title || a.payer || '').localeCompare(b.title || b.payer || '', 'ko'));

  return (
    <section id={config.id} className="scroll-mt-20 rounded-xl border border-border bg-card p-4 sm:p-5" aria-label={config.ariaLabel}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Icon aria-hidden="true" className={cn('size-4', config.amountTextClass)} />
          <h2 className="text-base font-bold">{config.title}</h2>
          <Badge variant="count" className="tabular-nums">
            {rules.length}
          </Badge>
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

      {sortedRules.length === 0 ? (
        <EmptyState title={config.emptyTitle} description={config.emptyDescription} />
      ) : (
        <>
          <div className="divide-y divide-border border-t border-border md:hidden">
            {sortedRules.map((rule) => {
              const member = resolveMember(kind === 'expense' && rule.personId ? rule.personId : rule.ownerMemberId);
              const isPaused = rule.status === 'paused';
              const displayTitle = rule.title || rule.payer || (kind === 'income' ? '고정 수입' : '고정 지출');
              return (
                <div
                  key={rule.id}
                  role="button"
                  tabIndex={0}
                  aria-label={`${displayTitle} 수정`}
                  className={cn(
                    'flex cursor-pointer flex-col gap-2 py-3 transition-colors last:pb-0 hover:bg-muted/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
                    isPaused && 'opacity-70'
                  )}
                  onClick={() => onEdit(rule)}
                  onKeyDown={(event) => {
                    if (event.key !== 'Enter' && event.key !== ' ') return;
                    event.preventDefault();
                    onEdit(rule);
                  }}
                >
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="font-medium text-muted-foreground">{resolveBadgeLabel(rule)}</span>
                    <span aria-hidden="true" className="text-muted-foreground">
                      ·
                    </span>
                    <span className="font-medium text-foreground tabular-nums">매월 {rule.day}일</span>
                    {isPaused ? <Badge variant="warning">일시중지</Badge> : null}
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <strong className="block truncate text-sm font-bold text-foreground">{displayTitle}</strong>
                      {rule.title && rule.payer ? <p className="mt-0.5 truncate text-xs text-muted-foreground">{rule.payer}</p> : null}
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <strong className={cn('text-sm font-bold whitespace-nowrap tabular-nums', config.amountTextClass)}>
                        {rule.amount === null ? '금액 미입력' : formatWon(Number(rule.amount))}
                      </strong>
                      <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                    </div>
                  </div>
                  <div className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                    <MemberAvatar name={member.name} isNonMember={member.isNonMember} size="sm" mode="icon-hover" />
                    <span className="min-w-0 flex-1 truncate">{resolveMethodLabel(rule)}</span>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="hidden overflow-hidden rounded-lg border border-border md:block">
            <table className="w-full table-fixed border-collapse text-sm">
              <thead className="bg-muted/40 text-xs text-muted-foreground">
                <tr className="border-b border-border">
                  <th scope="col" className="w-20 px-2 py-2.5 text-center font-medium whitespace-nowrap lg:w-24">
                    예정일
                  </th>
                  <th scope="col" className="w-24 px-2 py-2.5 text-center font-medium whitespace-nowrap">
                    {config.badgeColumnLabel}
                  </th>
                  <th scope="col" className="px-3 py-2.5 text-left font-medium whitespace-nowrap">
                    내용
                  </th>
                  <th scope="col" className="w-36 px-2 py-2.5 text-left font-medium whitespace-nowrap lg:w-44">
                    {config.partyColumnLabel}
                  </th>
                  <th scope="col" className="w-24 px-2 py-2.5 text-right font-medium whitespace-nowrap lg:w-28">
                    {config.amountColumnLabel}
                  </th>
                  <th scope="col" className="w-12 px-1 py-2.5 text-center font-medium whitespace-nowrap">
                    수정
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {sortedRules.map((rule) => {
                  const member = resolveMember(kind === 'expense' && rule.personId ? rule.personId : rule.ownerMemberId);
                  const isPaused = rule.status === 'paused';
                  return (
                    <tr key={rule.id} className={cn('hover:bg-muted/20', isPaused && 'opacity-70')}>
                      <td className="px-2 py-2.5 text-center text-xs">
                        <p className="font-semibold text-foreground tabular-nums">매월 {rule.day}일</p>
                        {isPaused ? <p className="mt-0.5 text-[11px] font-medium text-warning">일시중지</p> : null}
                      </td>
                      <td className="px-2 py-2.5 text-center">
                        <Badge variant="neutral">{resolveBadgeLabel(rule)}</Badge>
                      </td>
                      <td className="px-3 py-2.5">
                        <p className="truncate font-semibold text-foreground">{rule.title || rule.payer || (kind === 'income' ? '고정 수입' : '고정 지출')}</p>
                        <p className="truncate text-xs text-muted-foreground">
                          {rule.title
                            ? rule.payer || (kind === 'income' ? '지급처 미입력' : `${rule.startMonth.slice(0, 7).replace('-', '.')}부터`)
                            : `${rule.startMonth.slice(0, 7).replace('-', '.')}부터`}
                        </p>
                      </td>
                      <td className="px-2 py-2.5">
                        <p className="truncate text-xs font-medium text-foreground">{resolveMethodLabel(rule)}</p>
                        <div className="mt-0.5 flex items-center gap-1.5">
                          <MemberAvatar name={member.name} isNonMember={member.isNonMember} size="xs" mode="icon-hover" />
                          <span className="truncate text-xs text-muted-foreground">{member.name}</span>
                        </div>
                      </td>
                      <td className={cn('px-2 py-2.5 text-right font-bold whitespace-nowrap tabular-nums', config.amountTextClass)}>
                        {rule.amount === null ? '금액 미입력' : formatWon(Number(rule.amount))}
                      </td>
                      <td className="px-1 py-2.5 text-center">
                        <Button
                          type="button"
                          size="icon-xs"
                          variant="outline"
                          aria-label={`${rule.title || rule.payer || '고정 거래'} 수정`}
                          title={`${rule.title || rule.payer || '고정 거래'} 수정`}
                          onClick={() => onEdit(rule)}
                        >
                          <Pencil aria-hidden="true" className="size-3.5" />
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
};
