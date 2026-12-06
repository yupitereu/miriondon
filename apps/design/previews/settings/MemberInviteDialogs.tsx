'use client';

import { dialog } from '@repo/ui-composition';
import { Button, Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@repo/ui-core';
import { useId, useState } from 'react';

import type { SettingsRole } from '@/previews/settings/settings-store';

type InviteFormPayload = {
  name: string;
  email: string;
  role: SettingsRole;
};

const MemberInviteDialogInner = ({
  namePlaceholder,
  existingNames,
  onClose,
  onInvite
}: {
  namePlaceholder: string;
  existingNames: readonly string[];
  onClose: () => void;
  onInvite: (payload: InviteFormPayload) => void;
}) => {
  const nameId = useId();
  const emailId = useId();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<SettingsRole>('구성원');

  const isDuplicate = Boolean(name.trim() && existingNames.includes(name.trim()));
  const isValid = Boolean(name.trim()) && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

  return (
    <DialogContent aria-describedby={undefined}>
      <DialogHeader>
        <DialogTitle>구성원 초대</DialogTitle>
      </DialogHeader>
      <DialogBody className="flex flex-col gap-4">
        <div>
          <label className="text-sm font-semibold text-foreground" htmlFor={nameId}>
            표시 이름
          </label>
          <Input id={nameId} wrapperClassName="mt-2" placeholder={namePlaceholder} value={name} invalid={isDuplicate} onChange={(event) => setName(event.target.value)} />
          <p className="mt-1.5 text-xs text-muted-foreground break-keep">초대 수락 전에도 이 이름으로 자산·카드를 미리 설정할 수 있어요.</p>
        </div>
        <div>
          <label className="text-sm font-semibold text-foreground" htmlFor={emailId}>
            이메일
          </label>
          <Input id={emailId} wrapperClassName="mt-2" type="email" placeholder="이메일 주소" value={email} onChange={(event) => setEmail(event.target.value)} />
        </div>
        <div>
          <span className="text-sm font-semibold text-foreground">역할</span>
          <Select value={role} onValueChange={(next) => setRole(next as SettingsRole)}>
            <SelectTrigger className="mt-2">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="구성원">구성원</SelectItem>
              <SelectItem value="관리자">관리자</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </DialogBody>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          취소
        </Button>
        <Button
          type="button"
          variant="primary"
          disabled={!isValid}
          onClick={() => {
            if (isDuplicate) {
              void dialog.alert({ title: '이미 사용 중인 이름이에요', description: '기존 미참여 구성원을 선택해 초대해 주세요.' });
              return;
            }
            onInvite({ name: name.trim(), email: email.trim(), role });
            onClose();
          }}
        >
          초대
        </Button>
      </DialogFooter>
    </DialogContent>
  );
};

export const MemberInviteDialog = ({
  open,
  onOpenChange,
  onInvite,
  existingNames = [],
  namePlaceholder = '예: 영숙'
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onInvite: (payload: InviteFormPayload) => void;
  existingNames?: readonly string[];
  namePlaceholder?: string;
}) => (
  <Dialog open={open} onOpenChange={onOpenChange}>
    {open ? <MemberInviteDialogInner namePlaceholder={namePlaceholder} existingNames={existingNames} onClose={() => onOpenChange(false)} onInvite={onInvite} /> : null}
  </Dialog>
);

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
