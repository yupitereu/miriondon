'use client';

import { toast } from '@repo/ui-composition';
import { ToastAction } from '@repo/ui-core';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { useSettingsData } from '../shared/SettingsFrame';

import { FixedRuleSection } from './FixedRuleSection';

import { hasLedgerSettingsMultiplePeople, useLedgerMemberProfiles, type CategoryIconKey, type PaymentMethodVisual } from '@/entities/ledger';
import { RecurringRuleDialog, resolveIncomeKind } from '@/features/ledger-budget';
import { SAVED_TOAST_DURATION_MS, useAssistantReview, useRowHighlight } from '@/shared/lib';
import type { LedgerSettingsResponseDto } from '@/shared/types';
import { useOpenAssistant } from '@/widgets/app-shell';

type Rule = LedgerSettingsResponseDto['recurringRules'][number];

/** 가계부 고정 수입·고정 지출 목록과 추가/수정 모달을 조합하는 설정 화면. */
export const FixedSettingsView = ({ section }: { section: 'income' | 'expense' }) => {
  const { settings } = useSettingsData();
  const queryClient = useQueryClient();
  const memberProfiles = useLedgerMemberProfiles(settings.ledger.id);
  const openAssistant = useOpenAssistant();
  const [editor, setEditor] = useState<{ kind: 'income' | 'expense'; rule?: Rule; confirmDeleteOnOpen?: boolean; proposal?: { field: string; value: string } } | null>(null);
  const { highlightedId: highlightedRuleId, highlight: highlightRule } = useRowHighlight();

  const handleRuleSaved = (kind: 'income' | 'expense') => ({ id, isEdit, label }: { id: string; isEdit: boolean; label: string }) => {
    highlightRule(id);
    const kindLabel = kind === 'income' ? '고정 수입' : '고정 지출';
    toast({
      title: isEdit ? `${kindLabel}을 수정했어요` : `${kindLabel}을 추가했어요`,
      description: label,
      duration: SAVED_TOAST_DURATION_MS,
      action: (
        <ToastAction
          altText={`방금 저장한 ${kindLabel} 보기`}
          onClick={() => {
            const latest = queryClient.getQueryData<LedgerSettingsResponseDto>(['ledger-settings', settings.ledger.id]) ?? settings;
            const target = latest.recurringRules.find((row) => row.id === id);
            if (target) setEditor({ kind, rule: target });
          }}
        >
          보기
        </ToastAction>
      )
    });
  };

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
      return { kind: asset.subtype === 'cash' ? 'cash' : 'account', assetKind: asset.kind };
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
        {section === 'income' ? (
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
            highlightedRuleId={highlightedRuleId}
            showMember={hasLedgerSettingsMultiplePeople(settings)}
          />
        ) : (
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
            highlightedRuleId={highlightedRuleId}
            showMember={hasLedgerSettingsMultiplePeople(settings)}
          />
        )}
      </div>
      {editor ? (
        <RecurringRuleDialog
          confirmDeleteOnOpen={editor.confirmDeleteOnOpen}
          proposal={editor.proposal}
          settings={settings}
          kind={editor.kind}
          rule={editor.rule}
          onSaved={handleRuleSaved(editor.kind)}
          onClose={() => setEditor(null)}
          onOpenAssistant={openAssistant}
        />
      ) : null}
    </>
  );
};
