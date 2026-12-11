'use client';

import { ResponsiveOverlay, ResponsiveOverlayBody, ResponsiveOverlayContent, ResponsiveOverlayFooter, ResponsiveOverlayHeader, ResponsiveOverlayTitle } from '@repo/ui-composition';
import { Button, Input } from '@repo/ui-core';
import { useId, useState } from 'react';

import { LedgerIconPicker } from '@/shared/LedgerIconPicker';
import type { LedgerIconKey } from '@/shared/design-ledger-settings';

type LedgerFormValues = {
  name: string;
  iconKey: LedgerIconKey;
};

type LedgerFormInnerProps = {
  mode: 'create' | 'edit';
  initialName: string;
  initialIconKey: LedgerIconKey;
  onCancel: () => void;
  onSubmit: (values: LedgerFormValues) => void;
};

const LedgerFormInner = ({ mode, initialName, initialIconKey, onCancel, onSubmit }: LedgerFormInnerProps) => {
  const formId = useId();
  const inputId = useId();
  const [name, setName] = useState(initialName);
  const [iconKey, setIconKey] = useState<LedgerIconKey>(initialIconKey);

  const handleSubmit = () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    onSubmit({ name: trimmed, iconKey });
  };

  return (
    <ResponsiveOverlayContent preventOutsideDismiss>
      <ResponsiveOverlayHeader>
        <ResponsiveOverlayTitle>{mode === 'create' ? '가계부 추가' : '가계부 수정'}</ResponsiveOverlayTitle>
      </ResponsiveOverlayHeader>
      <ResponsiveOverlayBody sheetClassName="gap-4" dialogClassName="gap-4">
        <form
          id={formId}
          onSubmit={(event) => {
            event.preventDefault();
            handleSubmit();
          }}
          className="flex flex-col gap-4"
        >
          <div className="flex flex-col gap-1.5">
            <label htmlFor={inputId} className="text-sm font-semibold text-foreground">
              이름
            </label>
            <Input id={inputId} maxLength={30} placeholder="예: 여행 경비 가계부" value={name} onChange={(event) => setName(event.target.value)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-semibold text-foreground">아이콘</span>
            <LedgerIconPicker value={iconKey} onChange={setIconKey} />
          </div>
        </form>
      </ResponsiveOverlayBody>
      <ResponsiveOverlayFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          취소
        </Button>
        <Button type="submit" form={formId} variant="primary" disabled={!name.trim()}>
          {mode === 'create' ? '가계부 추가' : '저장'}
        </Button>
      </ResponsiveOverlayFooter>
    </ResponsiveOverlayContent>
  );
};

export const LedgerFormOverlay = ({
  open,
  onOpenChange,
  mode,
  initialName = '',
  initialIconKey = 'book',
  onSubmit
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: 'create' | 'edit';
  initialName?: string;
  initialIconKey?: LedgerIconKey;
  onSubmit: (values: LedgerFormValues) => void;
}) => (
  <ResponsiveOverlay open={open} onOpenChange={onOpenChange}>
    {open ? <LedgerFormInner mode={mode} initialName={initialName} initialIconKey={initialIconKey} onCancel={() => onOpenChange(false)} onSubmit={onSubmit} /> : null}
  </ResponsiveOverlay>
);
