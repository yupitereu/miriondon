'use client';

import { ResponsiveOverlay, ResponsiveOverlayBody, ResponsiveOverlayContent, ResponsiveOverlayFooter, ResponsiveOverlayHeader, ResponsiveOverlayTitle } from '@repo/ui-composition';
import { Button, FormField, Input } from '@repo/ui-core';
import { useId, useState } from 'react';

import { LedgerIconPicker, type LedgerIconKey } from '@/entities/ledger';
import { useUnsavedChanges } from '@/shared/ui';

const LedgerBasicEditInner = ({
  proposedName,
  initialName,
  initialIconKey,
  saving,
  onCancel,
  onSubmit
}: {
  proposedName?: string;
  initialName: string;
  initialIconKey: LedgerIconKey;
  saving: boolean;
  onCancel: () => void;
  onSubmit: (values: { name: string; iconKey: LedgerIconKey }) => void;
}) => {
  const formId = useId();
  const inputId = useId();
  const [name, setName] = useState(proposedName ?? initialName);
  const [iconKey, setIconKey] = useState<LedgerIconKey>(initialIconKey);
  const hasChanges = name.trim() !== initialName || iconKey !== initialIconKey;
  useUnsavedChanges(hasChanges);

  const handleSubmit = () => {
    const trimmed = name.trim();
    if (!trimmed || !hasChanges) return;
    onSubmit({ name: trimmed, iconKey });
  };

  return (
    <ResponsiveOverlayContent aria-describedby={undefined} preventOutsideDismiss>
      <ResponsiveOverlayHeader>
        <ResponsiveOverlayTitle>가계부 수정</ResponsiveOverlayTitle>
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
          <FormField label="이름" id={inputId}>
            {(id) => <Input id={id} maxLength={30} placeholder="예: 우리집 가계부" value={name} disabled={saving} onChange={(event) => setName(event.target.value)} />}
          </FormField>
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-foreground">아이콘</span>
            <LedgerIconPicker value={iconKey} onChange={setIconKey} disabled={saving} />
          </div>
        </form>
      </ResponsiveOverlayBody>
      <ResponsiveOverlayFooter>
        <Button type="button" variant="outline" disabled={saving} onClick={onCancel}>
          취소
        </Button>
        <Button type="submit" form={formId} variant="primary" disabled={saving || !name.trim() || !hasChanges}>
          {saving ? '저장 중…' : '저장'}
        </Button>
      </ResponsiveOverlayFooter>
    </ResponsiveOverlayContent>
  );
};

/** 가계부 이름 및 아이콘 수정 모달. */
export const LedgerBasicEditOverlay = ({
  open,
  onOpenChange,
  proposedName,
  initialName,
  initialIconKey,
  saving,
  onSubmit
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  proposedName?: string;
  initialName: string;
  initialIconKey: LedgerIconKey;
  saving: boolean;
  onSubmit: (values: { name: string; iconKey: LedgerIconKey }) => void;
}) => (
  <ResponsiveOverlay open={open} onOpenChange={onOpenChange}>
    {open ? (
      <LedgerBasicEditInner proposedName={proposedName} initialName={initialName} initialIconKey={initialIconKey} saving={saving} onCancel={() => onOpenChange(false)} onSubmit={onSubmit} />
    ) : null}
  </ResponsiveOverlay>
);
