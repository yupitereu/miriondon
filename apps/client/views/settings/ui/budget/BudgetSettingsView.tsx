'use client';

import { Button } from '@repo/ui-core';
import { Plus } from 'lucide-react';
import { useState } from 'react';

import { useSettingsData } from '../shared/SettingsFrame';
import { SettingsListCard, SettingsRow } from '../shared/SettingsList';

import { CategoryEditDialog } from '@/features/ledger-budget';
import { formatWon } from '@/shared/lib';
import type { LedgerSettingsResponseDto } from '@/shared/types';

type Category = LedgerSettingsResponseDto['categories'][number];

export const BudgetSettingsView = () => {
  const { settings } = useSettingsData();
  const [editor, setEditor] = useState<{ category?: Category } | null>(null);
  const canManageSettings = settings.ledger.role !== 'member';
  return (
    <>
      <SettingsListCard
        title="분류 · 예산"
        count={settings.categories.length}
        action={
          canManageSettings ? (
            <Button type="button" size="sm" onClick={() => setEditor({})}>
              <Plus /> 추가
            </Button>
          ) : undefined
        }
      >
        {settings.categories.map((category) => (
          <SettingsRow
            key={category.id}
            title={category.name}
            detail={category.type === 'saving_investment' ? '저축 · 투자' : '소비'}
            value={category.defaultBudget === null ? '예산 미설정' : formatWon(Number(category.defaultBudget))}
            onEdit={canManageSettings ? () => setEditor({ category }) : undefined}
          />
        ))}
      </SettingsListCard>
      {editor ? <CategoryEditDialog ledgerId={settings.ledger.id} category={editor.category} onClose={() => setEditor(null)} /> : null}
    </>
  );
};
