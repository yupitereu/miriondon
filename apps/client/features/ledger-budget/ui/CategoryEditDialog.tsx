'use client';

import { dialog } from '@repo/ui-composition';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { useState } from 'react';

import { apiClient } from '@/shared/api';
import type { LedgerSettingsResponseDto } from '@/shared/types';
import { SettingsEditDialog, SettingsSelectField, SettingsTextField } from '@/shared/ui';

type Category = LedgerSettingsResponseDto['categories'][number];
const categoryTypes = [
  { value: 'consumption', label: '소비' },
  { value: 'saving_investment', label: '저축·투자' }
];

export const CategoryEditDialog = ({ ledgerId, category, onClose }: { ledgerId: string; category?: Category; onClose: () => void }) => {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({ name: category?.name ?? '', type: category?.type ?? 'consumption', order: String(category?.order ?? 0), defaultBudget: category?.defaultBudget ?? '0' });
  const [invalid, setInvalid] = useState<string[]>([]);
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
      await queryClient.invalidateQueries({ queryKey: ['ledger-settings', ledgerId] });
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
      <SettingsTextField label="분류명" value={form.name} invalid={invalid.includes('name')} onChange={(event) => change('name', event.target.value)} />
      <SettingsSelectField label="분류 유형" value={form.type} options={categoryTypes} onChange={(value) => change('type', value)} />
      {category ? (
        <>
          <SettingsTextField label="표시 순서" type="number" value={form.order} invalid={invalid.includes('order')} onChange={(event) => change('order', event.target.value)} />
          <SettingsTextField label="기본 예산" type="number" value={form.defaultBudget} invalid={invalid.includes('defaultBudget')} onChange={(event) => change('defaultBudget', event.target.value)} />
        </>
      ) : null}
    </SettingsEditDialog>
  );
};
