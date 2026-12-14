'use client';

import { CATEGORY_NATURE_OPTIONS } from '@repo/domain';
import { dialog } from '@repo/ui-composition';
import { NumberInput } from '@repo/ui-core';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { useState } from 'react';

import { apiClient } from '@/shared/api';
import type { LedgerSettingsResponseDto } from '@/shared/types';
import { SettingsEditDialog, SettingsSelectField, SettingsTextField, useUnsavedChanges } from '@/shared/ui';

type Category = LedgerSettingsResponseDto['categories'][number];
const categoryTypes = CATEGORY_NATURE_OPTIONS;

export const CategoryEditDialog = ({ ledgerId, category, onClose }: { ledgerId: string; category?: Category; onClose: () => void }) => {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({ name: category?.name ?? '', type: category?.type ?? 'consumption', order: String(category?.order ?? 0), defaultBudget: category?.defaultBudget ?? '0' });
  const [invalid, setInvalid] = useState<string[]>([]);
  useUnsavedChanges(
    category
      ? form.name.trim() !== category.name || form.type !== category.type || form.order !== String(category.order) || form.defaultBudget !== (category.defaultBudget ?? '0')
      : Boolean(form.name.trim() || form.type !== 'consumption' || form.defaultBudget !== '0')
  );
  const change = (key: keyof typeof form, value: string) => {
    setForm((previous) => ({ ...previous, [key]: value }));
    setInvalid((previous) => previous.filter((field) => field !== key));
  };
  const save = useMutation({
    mutationFn: async () => {
      const endpoint = `/ledgers/${ledgerId}/categories`;
      const values = { name: form.name.trim(), type: form.type, defaultBudget: form.defaultBudget };
      if (!category) {
        await apiClient.post(endpoint, values);
        return;
      }
      await apiClient.patch(`${endpoint}/${category.id}`, { ...values, order: Number(form.order), status: category.status });
    },
    onSuccess: async () => {
      onClose();
      await Promise.all([queryClient.invalidateQueries({ queryKey: ['ledger-settings', ledgerId] }), queryClient.invalidateQueries({ queryKey: ['ledgers', ledgerId] })]);
      void dialog.alert({ title: '저장했어요' });
    },
    onError: (error) => {
      if (axios.isAxiosError(error) && error.response?.status === 401) return;
      void dialog.alert({ title: '분류를 저장하지 못했어요', description: '입력 내용을 확인한 뒤 다시 시도해 주세요.' });
    }
  });
  const submit = async () => {
    const fields = [
      ...(!form.name.trim() ? ['name'] : []),
      ...(category && (!/^\d+$/.test(form.order) || !Number.isSafeInteger(Number(form.order))) ? ['order'] : []),
      ...(!/^\d{1,15}$/.test(form.defaultBudget) ? ['defaultBudget'] : [])
    ];
    if (fields.length) {
      setInvalid(fields);
      void dialog.alert({
        title: '분류 정보를 확인해 주세요',
        description: fields
          .map((field) => (field === 'name' ? '분류명을 입력해 주세요.' : field === 'order' ? '표시 순서를 0 이상의 정수로 입력해 주세요.' : '기본 예산을 0 이상의 정수로 입력해 주세요.'))
          .join('\n')
      });
      return;
    }
    if (category && category.type !== form.type && !(await dialog.confirm({ title: '분류 유형을 변경할까요?', description: '이 분류의 지출과 저축·투자 통계가 다시 집계돼요.', confirmText: '변경' })))
      return;
    save.mutate();
  };

  return (
    <SettingsEditDialog title={category ? '분류 관리' : '분류 추가'} saving={save.isPending} onClose={onClose} onSave={() => void submit()}>
      <SettingsTextField label="분류명" maxLength={24} value={form.name} invalid={invalid.includes('name')} onChange={(event) => change('name', event.target.value)} />
      <SettingsSelectField label="분류 유형" value={form.type} options={categoryTypes} onChange={(value) => change('type', value)} />
      {category ? (
        <>
          <div className="grid gap-1.5">
            <label htmlFor="category-order" className="text-xs font-semibold text-foreground">
              표시 순서
            </label>
            <NumberInput
              id="category-order"
              allowNegative={false}
              formatThousands={false}
              value={form.order === '' ? null : Number(form.order)}
              invalid={invalid.includes('order')}
              onValueChange={(value) => change('order', value === null ? '' : String(value))}
            />
          </div>
          <div className="grid gap-1.5">
            <label htmlFor="category-default-budget" className="text-xs font-semibold text-foreground">
              기본 예산
            </label>
            <NumberInput
              id="category-default-budget"
              allowNegative={false}
              value={form.defaultBudget === '' ? null : Number(form.defaultBudget)}
              invalid={invalid.includes('defaultBudget')}
              onValueChange={(value) => change('defaultBudget', value === null ? '' : String(value))}
            />
          </div>
        </>
      ) : null}
    </SettingsEditDialog>
  );
};
