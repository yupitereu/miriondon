'use client';

import { EXPENSE_PAYMENT_STATUS_CODES, EXPENSE_PAYMENT_STATUS_LABELS, type ExpensePaymentStatusCode } from '@repo/domain';
import { PaymentStatusChip, type PaymentStatusChipTone } from '@repo/ui-composition';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@repo/ui-core';
import type { ComponentProps } from 'react';

const PAYMENT_STATUS_CHIP_TONES: Record<ExpensePaymentStatusCode, PaymentStatusChipTone> = {
  needs_preparation: 'action',
  pending: 'waiting',
  paid: 'done'
};

export type PaymentStatusSelectProps = {
  id?: string;
  ariaLabel?: string;
  size?: ComponentProps<typeof SelectTrigger>['size'];
  value: ExpensePaymentStatusCode;
  onValueChange: (value: ExpensePaymentStatusCode) => void;
  disabledStatuses?: Partial<Record<ExpensePaymentStatusCode, boolean>>;
};

/** 지출 납부 상태(납부 준비·납부 대기·납부 완료) 아이콘 드롭다운을 렌더링한다. */
export const PaymentStatusSelect = ({ id, ariaLabel, size, value, onValueChange, disabledStatuses }: PaymentStatusSelectProps) => (
  <Select value={value} onValueChange={(next) => onValueChange(next as ExpensePaymentStatusCode)}>
    <SelectTrigger id={id} size={size} aria-label={ariaLabel}>
      <SelectValue />
    </SelectTrigger>
    <SelectContent>
      {EXPENSE_PAYMENT_STATUS_CODES.map((code) => {
        const label = EXPENSE_PAYMENT_STATUS_LABELS[code];
        return (
          <SelectItem key={code} value={code} disabled={disabledStatuses?.[code]}>
            <span className="inline-flex items-center gap-2">
              <PaymentStatusChip tone={PAYMENT_STATUS_CHIP_TONES[code]} label={label} decorative />
              <span>{label}</span>
            </span>
          </SelectItem>
        );
      })}
    </SelectContent>
  </Select>
);
