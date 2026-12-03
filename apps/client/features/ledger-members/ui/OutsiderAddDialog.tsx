'use client';

import { Button, Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle, Input } from '@repo/ui-core';
import { useId, useState } from 'react';

const OutsiderAddDialogInner = ({ existingNames, placeholder, onClose, onAdd }: { existingNames: readonly string[]; placeholder: string; onClose: () => void; onAdd: (name: string) => void }) => {
  const inputId = useId();
  const [name, setName] = useState('');
  const trimmed = name.trim();
  const isDuplicate = Boolean(trimmed && existingNames.includes(trimmed));

  return (
    <DialogContent aria-describedby={undefined}>
      <DialogHeader>
        <DialogTitle>미참여 구성원 추가</DialogTitle>
      </DialogHeader>
      <DialogBody>
        <label className="text-sm font-semibold text-foreground" htmlFor={inputId}>
          이름
        </label>
        <Input
          id={inputId}
          wrapperClassName="mt-2"
          maxLength={30}
          placeholder={placeholder}
          value={name}
          error={isDuplicate ? '같은 이름의 미참여 구성원이 있어요.' : undefined}
          onChange={(event) => setName(event.target.value)}
        />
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
  placeholder = '예: 부모님'
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  existingNames: readonly string[];
  onAdd: (name: string) => void;
  placeholder?: string;
}) => (
  <Dialog open={open} onOpenChange={onOpenChange}>
    {open ? <OutsiderAddDialogInner existingNames={existingNames} placeholder={placeholder} onClose={() => onOpenChange(false)} onAdd={onAdd} /> : null}
  </Dialog>
);
