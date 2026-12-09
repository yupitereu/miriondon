'use client';

import { useState } from 'react';

import { useSettingsData } from '../shared/SettingsFrame';

import { FixedRuleSection } from './FixedRuleSection';

import { RecurringRuleDialog, resolveIncomeKind } from '@/features/ledger-budget';
import type { LedgerSettingsResponseDto } from '@/shared/types';
import { useOpenAssistant } from '@/widgets/app-shell';

type Rule = LedgerSettingsResponseDto['recurringRules'][number];

/** 가계부 고정 수입·고정 지출 목록과 추가/수정 모달을 조합하는 설정 화면. */
export const FixedSettingsView = () => {
  const { settings } = useSettingsData();
  const openAssistant = useOpenAssistant();
  const [editor, setEditor] = useState<{ kind: 'income' | 'expense'; rule?: Rule } | null>(null);

  const memberMap = new Map([
    ...settings.members.map((member) => [member.id, { name: member.name, isNonMember: member.pending }] as const),
    ...settings.outsiders.map((outsider) => [outsider.id, { name: outsider.name, isNonMember: true }] as const)
  ]);
  const assetMap = new Map(settings.assets.map((asset) => [asset.id, asset.name]));
  const cardMap = new Map(settings.cards.map((card) => [card.id, `${card.name} (${card.lastFour})`]));
  const categoryMap = new Map(settings.categories.map((category) => [category.id, category.name]));

  const resolveMember = (memberId: string) => memberMap.get(memberId) ?? { name: '구성원', isNonMember: false };
  const resolveIncomeBadge = (rule: Rule) => (rule.incomeType ? resolveIncomeKind(rule.incomeType) : '수입');
  const resolveExpenseBadge = (rule: Rule) => (rule.categoryId ? (categoryMap.get(rule.categoryId) ?? '미분류') : '미분류');
  const resolveIncomeMethod = (rule: Rule) => (rule.assetId ? (assetMap.get(rule.assetId) ?? '계좌 미지정') : '입금 계좌 미지정');

  const resolveExpenseMethod = (rule: Rule) => {
    if (rule.cardId) return cardMap.get(rule.cardId) ?? '카드 미지정';
    if (rule.assetId) return assetMap.get(rule.assetId) ?? '계좌 미지정';
    return '지출 수단 미지정';
  };

  return (
    <>
      <div className="flex flex-col gap-5">
        <FixedRuleSection
          kind="income"
          rules={settings.recurringRules.filter((rule) => rule.kind === 'income')}
          resolveMember={resolveMember}
          resolveBadgeLabel={resolveIncomeBadge}
          resolveMethodLabel={resolveIncomeMethod}
          onAdd={() => setEditor({ kind: 'income' })}
          onEdit={(rule) => setEditor({ kind: 'income', rule })}
        />
        <FixedRuleSection
          kind="expense"
          rules={settings.recurringRules.filter((rule) => rule.kind === 'expense')}
          resolveMember={resolveMember}
          resolveBadgeLabel={resolveExpenseBadge}
          resolveMethodLabel={resolveExpenseMethod}
          onAdd={() => setEditor({ kind: 'expense' })}
          onEdit={(rule) => setEditor({ kind: 'expense', rule })}
        />
      </div>
      {editor ? <RecurringRuleDialog settings={settings} kind={editor.kind} rule={editor.rule} onClose={() => setEditor(null)} onOpenAssistant={openAssistant} /> : null}
    </>
  );
};
