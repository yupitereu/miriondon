'use client';

import { cn } from '@repo/ui-core';

import { LEDGER_ICON_OPTIONS, type LedgerIconKey } from '../model/types';

export const LedgerIconPicker = ({
  value,
  onChange,
  className,
  buttonClassName,
  disabled = false
}: {
  value: LedgerIconKey;
  onChange: (key: LedgerIconKey) => void;
  className?: string;
  buttonClassName?: string;
  disabled?: boolean;
}) => (
  <div role="radiogroup" aria-label="가계부 아이콘" className={cn('grid grid-cols-6 gap-2', className)}>
    {LEDGER_ICON_OPTIONS.map((option) => {
      const selected = value === option.key;
      const OptionIcon = option.icon;
      return (
        <button
          key={option.key}
          type="button"
          role="radio"
          aria-checked={selected}
          disabled={disabled}
          aria-label={option.label}
          title={option.label}
          onClick={() => onChange(option.key)}
          className={cn(
            'flex h-10 cursor-pointer items-center justify-center rounded-lg border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-50',
            selected ? 'border-primary bg-primary-tint text-primary' : 'border-border bg-card text-muted-foreground hover:border-border-strong hover:bg-accent hover:text-foreground',
            buttonClassName
          )}
        >
          <OptionIcon aria-hidden="true" className="size-4.5" />
        </button>
      );
    })}
  </div>
);
