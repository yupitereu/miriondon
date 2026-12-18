'use client';

import { Button, Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle, FormField, Input } from '@repo/ui-core';
import { useId, useState } from 'react';

import { useUnsavedChanges } from '@/shared/ui';

const OutsiderAddDialogInner = ({
  initialName,
  existingNames,
  placeholder,
  onClose,
  onAdd
}: {
  initialName?: string;
  existingNames: readonly string[];
  placeholder: string;
  onClose: () => void;
  onAdd: (name: string) => void;
}) => {
  const inputId = useId();
  const [name, setName] = useState(initialName ?? '');
  const trimmed = name.trim();
  const isDuplicate = Boolean(trimmed && existingNames.includes(trimmed));
  useUnsavedChanges(Boolean(trimmed));

  return (
    <DialogContent aria-describedby={undefined} preventOutsideDismiss>
      <DialogHeader>
        <DialogTitle>미참여 구성원 추가</DialogTitle>
      </DialogHeader>
      <DialogBody>
        <FormField label="이름" id={inputId}>
          {(id) => (
            <Input
              id={id}
              maxLength={30}
              placeholder={placeholder}
              value={name}
              error={isDuplicate ? '같은 이름의 미참여 구성원이 있어요.' : undefined}
              onChange={(event) => setName(event.target.value)}
            />
          )}
        </FormField>
      </DialogBody>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          취소
        </Button>
        <Button
          type="button"
          variant="primary"
          disabled={!trimmed || isDuplicate}
          onClick={() => {
            onAdd(trimmed);
            onClose();
          }}
        >
          추가
        </Button>
      </DialogFooter>
    </DialogContent>
  );
};

export const OutsiderAddDialog = ({
  open,
  onOpenChange,
  existingNames,
  onAdd,
  initialName,
  placeholder = '예: 부모님'
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  existingNames: readonly string[];
  onAdd: (name: string) => void;
  initialName?: string;
  placeholder?: string;
}) => (
  <Dialog open={open} onOpenChange={onOpenChange}>
    {open ? <OutsiderAddDialogInner initialName={initialName} existingNames={existingNames} placeholder={placeholder} onClose={() => onOpenChange(false)} onAdd={onAdd} /> : null}
  </Dialog>
);
