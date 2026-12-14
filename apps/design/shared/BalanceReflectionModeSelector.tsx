import { Checkbox, cn } from '@repo/ui-core';

export type BalanceReflectionMode = 'balance' | 'adjustment' | 'none';

/** 잔액 반영·조정 반영·미반영 선택 UI를 시안에서 통일합니다. */
export const BalanceReflectionModeSelector = ({
  value,
  onChange,
  hasAdjustmentOption,
  balanceDisabled = false,
  adjustmentDisabled = false,
  adjustmentLabel = '추후 옮길 준비 금액만 조정'
}: {
  value: BalanceReflectionMode;
  onChange: (value: BalanceReflectionMode) => void;
  hasAdjustmentOption: boolean;
  balanceDisabled?: boolean;
  adjustmentDisabled?: boolean;
  adjustmentLabel?: string;
}) => {
  if (!hasAdjustmentOption) {
    return (
      <Checkbox
        label="계좌 잔액에 바로 반영"
        disabled={balanceDisabled}
        checked={!balanceDisabled && value === 'balance'}
        onCheckedChange={(checked) => onChange(checked === true ? 'balance' : 'none')}
      />
    );
  }

  const options = [
    { value: 'balance' as const, label: '계좌 잔액에 바로 반영', disabled: balanceDisabled },
    { value: 'adjustment' as const, label: adjustmentLabel, disabled: adjustmentDisabled },
    { value: 'none' as const, label: '반영 안 함', disabled: false }
  ];

  return (
    <div role="radiogroup" aria-label="반영 방식 선택" className="flex flex-col gap-2">
      {options.map((option) => {
        const selected = value === option.value && !option.disabled;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            disabled={option.disabled}
            onClick={() => onChange(option.value)}
            className="flex w-full cursor-pointer items-center gap-2 text-left text-xs font-medium text-foreground disabled:cursor-not-allowed disabled:opacity-45"
          >
            <span
              aria-hidden="true"
              className={cn(
                'flex size-4 shrink-0 items-center justify-center rounded-full border transition-colors',
                selected ? 'border-primary' : 'border-border-strong'
              )}
            >
              {selected ? <span className="size-2 rounded-full bg-primary" /> : null}
            </span>
            <span>{option.label}</span>
          </button>
        );
      })}
    </div>
  );
};
