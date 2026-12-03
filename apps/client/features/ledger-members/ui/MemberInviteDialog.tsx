'use client';

import { Button, Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@repo/ui-core';
import { useId, useState } from 'react';

import type { LedgerRole } from '@/entities/ledger';

type InviteFormPayload = {
  name: string;
  email: string;
  role: LedgerRole;
};

const MemberInviteDialogInner = ({ namePlaceholder, onClose, onInvite }: { namePlaceholder: string; onClose: () => void; onInvite: (payload: InviteFormPayload) => void }) => {
  const nameId = useId();
  const emailId = useId();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<LedgerRole>('구성원');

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
          <Input id={nameId} wrapperClassName="mt-2" placeholder={namePlaceholder} value={name} onChange={(event) => setName(event.target.value)} />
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
          <Select value={role} onValueChange={(next) => setRole(next as LedgerRole)}>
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
  namePlaceholder = '예: 영숙'
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onInvite: (payload: InviteFormPayload) => void;
  namePlaceholder?: string;
}) => (
  <Dialog open={open} onOpenChange={onOpenChange}>
    {open ? <MemberInviteDialogInner namePlaceholder={namePlaceholder} onClose={() => onOpenChange(false)} onInvite={onInvite} /> : null}
  </Dialog>
);
