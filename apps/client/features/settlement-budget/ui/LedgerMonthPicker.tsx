'use client';

import { PeriodPicker, type PeriodCellStatus, type PeriodMonthValue } from '@repo/ui-composition';

/** 월 단위 가계부 화면 상단 헤더에서 공통으로 사용하는 월 선택기. */
export const LedgerMonthPicker = ({
  value,
  onChange,
  getCellStatus,
  disabled = false
}: {
  value: PeriodMonthValue;
  onChange: (next: PeriodMonthValue) => void;
  getCellStatus?: (target: { year: number; month?: number }) => PeriodCellStatus | undefined;
  disabled?: boolean;
}) => (
  <PeriodPicker
    mode="month"
    valueWeight="semibold"
    value={value}
    onChange={onChange}
    getCellStatus={getCellStatus}
    disabled={disabled}
    minYear={2000}
    maxYear={2100}
  />
);
