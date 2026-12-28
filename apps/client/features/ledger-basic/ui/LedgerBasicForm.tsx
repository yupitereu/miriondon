'use client';

import { FormField, Input, Popover, PopoverContent, PopoverTrigger, Switch, cn } from '@repo/ui-core';
import { CircleHelp } from 'lucide-react';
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
      <FormField label="이름" id={nameId}>
        {(id) => <Input id={id} maxLength={30} placeholder="예: 우리집 가계부" value={name} invalid={nameInvalid} disabled={disabled} onChange={(event) => onNameChange(event.target.value)} />}
      </FormField>

      <div className="flex flex-col gap-1.5">
        <span className="text-xs font-semibold text-foreground">아이콘</span>
        <LedgerIconPicker value={iconKey} onChange={onIconKeyChange} disabled={disabled} className="sm:max-w-md" buttonClassName="h-11" />
      </div>

      <div className="flex items-center justify-between gap-4 border-t border-border pt-4">
        <div className="flex items-center gap-1">
          <span className="text-[13px] font-semibold leading-snug text-foreground">세무정보 기록하기</span>
          <Popover>
            <PopoverTrigger asChild>
              <button
                type="button"
                aria-label="세무정보 기록하기 안내"
                className="inline-flex size-5 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary"
              >
                <CircleHelp aria-hidden="true" className="size-3.5" />
              </button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-[min(18rem,calc(100vw-2rem))] p-3 text-xs leading-relaxed text-foreground break-keep">
              {taxDescription}
            </PopoverContent>
          </Popover>
        </div>
        <Switch aria-label="세무정보 기록하기" checked={taxEnabled} disabled={disabled} onCheckedChange={onTaxEnabledChange} />
      </div>
    </section>
  );
};
