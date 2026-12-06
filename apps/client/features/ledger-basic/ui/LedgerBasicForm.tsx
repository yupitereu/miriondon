'use client';

import { Checkbox, Input, cn } from '@repo/ui-core';
import { useId } from 'react';

import { LedgerIconPicker, type LedgerIconKey } from '@/entities/ledger';

type LedgerBasicFormProps = {
  name: string;
  onNameChange: (name: string) => void;
  nameInvalid?: boolean;
  iconKey: LedgerIconKey;
  onIconKeyChange: (iconKey: LedgerIconKey) => void;
  taxEnabled: boolean;
  onTaxEnabledChange: (enabled: boolean) => void;
  disabled?: boolean;
  taxDescription?: string;
  className?: string;
};

export const LedgerBasicForm = ({
  name,
  onNameChange,
  nameInvalid = false,
  iconKey,
  onIconKeyChange,
  taxEnabled,
  onTaxEnabledChange,
  disabled = false,
  taxDescription = '추후 업데이트 예정인 연말정산·종합소득세 신고 기능에서 활용할 정보를 미리 기록해 둘 수 있어요. 활성화하면 다음 단계에서 구성원별 세무 구분을 설정할 수 있어요.',
  className
}: LedgerBasicFormProps) => {
  const nameId = useId();

  return (
    <section className={cn('space-y-5 rounded-xl border border-border bg-card p-4 sm:p-5', className)}>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={nameId} className="text-sm font-semibold text-foreground">
          이름
        </label>
        <Input id={nameId} maxLength={30} placeholder="예: 우리집 가계부" value={name} invalid={nameInvalid} disabled={disabled} onChange={(event) => onNameChange(event.target.value)} />
      </div>

      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-semibold text-foreground">아이콘</span>
        <LedgerIconPicker value={iconKey} onChange={onIconKeyChange} disabled={disabled} className="sm:max-w-md" buttonClassName="h-11" />
      </div>

      <div className="border-t border-border pt-4">
        <Checkbox label="세무정보 기록하기" description={taxDescription} checked={taxEnabled} disabled={disabled} onCheckedChange={(checked) => onTaxEnabledChange(checked === true)} />
      </div>
    </section>
  );
};
