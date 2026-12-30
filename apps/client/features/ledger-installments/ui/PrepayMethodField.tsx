'use client';

import type { PrepayMethod } from '@repo/domain';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@repo/ui-core';

const methodLabels: Record<PrepayMethod, string> = {
  equal: '남은 회차에 균등 분배',
  current_then_last: '당월 차감 후 마지막 회차부터 차감',
  shorten: '기간 단축 후 첫 청구월에 차액 반영',
  current_then_equal: '당월 차감 후 남은 회차에 균등 분배'
};

export const PrepayMethodField = ({ id, method, onChange }: { id: string; method: PrepayMethod; onChange: (value: PrepayMethod) => void }) => (
  <>
    <label htmlFor={id} className="text-xs font-semibold text-foreground">
      잔여 원금 반영 방식
    </label>
    <Select value={method} onValueChange={(value) => onChange(value as PrepayMethod)}>
      <SelectTrigger id={id} size="md">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {Object.entries(methodLabels).map(([key, label]) => (
          <SelectItem key={key} value={key}>
            {label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  </>
);
