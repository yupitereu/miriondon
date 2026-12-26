'use client';

import { useState } from 'react';

import { useSettingsData } from '../shared/SettingsFrame';

import { FixedRuleSection } from './FixedRuleSection';

import { useLedgerMemberProfiles, type CategoryIconKey, type PaymentMethodVisual } from '@/entities/ledger';
import { RecurringRuleDialog, resolveIncomeKind } from '@/features/ledger-budget';
import { useAssistantReview } from '@/shared/lib';
import type { LedgerSettingsResponseDto } from '@/shared/types';
import { useOpenAssistant } from '@/widgets/app-shell';

type Rule = LedgerSettingsResponseDto['recurringRules'][number];

/** 가계부 고정 수입·고정 지출 목록과 추가/수정 모달을 조합하는 설정 화면. */
export const FixedSettingsView = ({ section }: { section?: 'income' | 'expense' }) => {
  const { settings } = useSettingsData();
  const memberProfiles = useLedgerMemberProfiles(settings.ledger.id);
  const openAssistant = useOpenAssistant();
  const [editor, setEditor] = useState<{ kind: 'income' | 'expense'; rule?: Rule; confirmDeleteOnOpen?: boolean; proposal?: { field: string; value: string } } | null>(null);

  useAssistantReview(settings.ledger.id, ['ruleEdit', 'ruleDelete'], ({ kind, targetId, field, value, after }) => {
    const rule = settings.recurringRules.find((row) => row.id === targetId);
    if (rule)
      setEditor({
        kind: rule.kind === 'income' ? 'income' : 'expense',
        rule,
        confirmDeleteOnOpen: kind === 'ruleDelete',
        proposal: kind === 'ruleEdit' && field && value ? { field, value: after ?? value } : undefined
      });
  });

  const memberMap = new Map((memberProfiles.data?.profiles ?? []).map((profile) => [profile.id, { id: profile.id, name: profile.name }]));
  const sortedAssets = [...settings.assets].sort((a, b) => a.sortOrder - b.sortOrder);
  const sortedCards = [...settings.cards].sort((a, b) => a.sortOrder - b.sortOrder);
  const assetMap = new Map(sortedAssets.map((asset) => [asset.id, asset.name]));
  const cardMap = new Map(sortedCards.map((card) => [card.id, card.name]));
  const categoryById = new Map(settings.categories.map((category) => [category.id, category]));
  const categoryMap = new Map(settings.categories.map((category) => [category.id, category.name]));
  const incomeMethodOrder = sortedAssets.map((asset) => `asset:${asset.id}`);
  const expenseMethodOrder = [...sortedCards.map((card) => `card:${card.id}`), ...incomeMethodOrder];

  const assetById = new Map(sortedAssets.map((asset) => [asset.id, asset]));
  const cardById = new Map(sortedCards.map((card) => [card.id, card]));
  const resolveMethodVisual = (methodKey: string): PaymentMethodVisual | undefined => {
    if (methodKey.startsWith('card:')) {
      const card = cardById.get(methodKey.slice('card:'.length));
      if (!card) return undefined;
      return {
        kind: 'card',
        issuer: card.issuer,
        plateColor: card.plateColor ?? null,
        plateOrientation: card.plateOrientation ?? 'vertical'
      };
    }
    if (methodKey.startsWith('asset:')) {
      const asset = assetById.get(methodKey.slice('asset:'.length));
      if (!asset) return undefined;
      return { kind: asset.subtype === 'cash' ? 'cash' : 'account' };
    }
    return undefined;
  };

  const resolveMember = (memberId: string) => memberMap.get(memberId) ?? { id: memberId, name: '구성원' };
  const resolveIncomeBadge = (rule: Rule) => (rule.incomeType ? resolveIncomeKind(rule.incomeType) : '수입');
  const resolveExpenseBadge = (rule: Rule) => (rule.categoryId ? (categoryMap.get(rule.categoryId) ?? '미분류') : '미분류');
  const resolveExpenseCategoryMeta = (rule: Rule) => {
    const category = rule.categoryId ? categoryById.get(rule.categoryId) : undefined;
    if (!category) return undefined;
    return { iconKey: category.iconKey as CategoryIconKey | undefined, color: category.color };
  };
  const resolveIncomeMethod = (rule: Rule) => (rule.assetId ? (assetMap.get(rule.assetId) ?? '계좌 미지정') : '입금 계좌 미지정');

  const resolveExpenseMethod = (rule: Rule) => {
    if (rule.cardId) return cardMap.get(rule.cardId) ?? '카드 미지정';
    if (rule.assetId) return assetMap.get(rule.assetId) ?? '계좌 미지정';
    return '지출 수단 미지정';
  };

  return (
    <>
      <div className="flex flex-col gap-5">
        {section !== 'expense' ? (
          <FixedRuleSection
            ledgerId={settings.ledger.id}
            kind="income"
            rules={settings.recurringRules.filter((rule) => rule.kind === 'income')}
            resolveMember={resolveMember}
            resolveBadgeLabel={resolveIncomeBadge}
            resolveMethodLabel={resolveIncomeMethod}
            resolveMethodVisual={resolveMethodVisual}
            methodOrder={incomeMethodOrder}
            onAdd={() => setEditor({ kind: 'income' })}
            onEdit={(rule) => setEditor({ kind: 'income', rule })}
          />
        ) : null}
        {section !== 'income' ? (
          <FixedRuleSection
            ledgerId={settings.ledger.id}
            kind="expense"
            rules={settings.recurringRules.filter((rule) => rule.kind === 'expense')}
            resolveMember={resolveMember}
            resolveBadgeLabel={resolveExpenseBadge}
            resolveCategoryMeta={resolveExpenseCategoryMeta}
            resolveMethodLabel={resolveExpenseMethod}
            resolveMethodVisual={resolveMethodVisual}
            methodOrder={expenseMethodOrder}
            onAdd={() => setEditor({ kind: 'expense' })}
            onEdit={(rule) => setEditor({ kind: 'expense', rule })}
          />
        ) : null}
      </div>
      {editor ? (
        <RecurringRuleDialog
          confirmDeleteOnOpen={editor.confirmDeleteOnOpen}
          proposal={editor.proposal}
          settings={settings}
          kind={editor.kind}
          rule={editor.rule}
          onClose={() => setEditor(null)}
          onOpenAssistant={openAssistant}
        />
      ) : null}
    </>
  );
};
