'use client';

import { dialog } from '@repo/ui-composition';
import {
  Button,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FormField,
  Input,
  NoticeBox,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@repo/ui-core';
import { Loader2 } from 'lucide-react';
import { useId, useState } from 'react';

import type { LedgerOutsider, LedgerRole } from '@/entities/ledger';
import { useUnsavedChanges } from '@/shared/ui';

type InviteFormPayload = {
  name: string;
  email: string;
  role: LedgerRole;
  personId?: string;
};

const MemberInviteDialogInner = ({
  initialName,
  initialEmail,
  namePlaceholder,
  existingPerson,
  existingNames,
  pending,
  onClose,
  onInvite
}: {
  initialName?: string;
  initialEmail?: string;
  namePlaceholder: string;
  existingPerson?: LedgerOutsider | null;
  existingNames: readonly string[];
  pending: boolean;
  onClose: () => void;
  onInvite: (payload: InviteFormPayload) => void;
}) => {
  const nameId = useId();
  const emailId = useId();
  const [name, setName] = useState(existingPerson?.name ?? initialName ?? '');
  const [email, setEmail] = useState(initialEmail ?? '');
  const [role, setRole] = useState<LedgerRole>('구성원');
  useUnsavedChanges(Boolean((!existingPerson && name.trim()) || email.trim() || role !== '구성원'));

  const duplicateName = !existingPerson && existingNames.some((existingName) => existingName.trim().toLowerCase() === name.trim().toLowerCase());
  const isValid = Boolean(name.trim()) && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) && !duplicateName;

  return (
    <DialogContent preventOutsideDismiss>
      <DialogHeader>
        <DialogTitle>구성원 초대</DialogTitle>
        <DialogDescription>초대 링크는 발송 후 7일 동안 유효해요.</DialogDescription>
      </DialogHeader>
      <DialogBody className="flex flex-col gap-4">
        <FormField label="표시 이름" id={nameId}>
          {(id) => (
            <>
              <Input
                id={id}
                maxLength={30}
                placeholder={namePlaceholder}
                value={name}
                disabled={Boolean(existingPerson) || pending}
                invalid={duplicateName}
                onChange={(event) => setName(event.target.value)}
              />
              {!existingPerson && duplicateName ? (
                <p className="mt-1.5 text-xs text-muted-foreground break-keep">같은 이름의 미참여 구성원을 선택해 초대해 주세요.</p>
              ) : null}
            </>
          )}
        </FormField>
        <FormField label="이메일" id={emailId}>
          {(id) => <Input id={id} maxLength={120} type="email" placeholder="이메일 주소" value={email} disabled={pending} onChange={(event) => setEmail(event.target.value)} />}
        </FormField>
        <FormField label="역할">
          {(id) => (
            <Select value={role} disabled={pending} onValueChange={(next) => setRole(next as LedgerRole)}>
              <SelectTrigger id={id}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="구성원">구성원</SelectItem>
                <SelectItem value="관리자">관리자</SelectItem>
              </SelectContent>
            </Select>
          )}
        </FormField>
        {existingPerson ? null : <NoticeBox variant="info">초대 수락 전에는 미참여 구성원으로 등록돼요.</NoticeBox>}
      </DialogBody>
      <DialogFooter>
        <Button type="button" variant="outline" disabled={pending} onClick={onClose}>
          취소
        </Button>
        <Button
          type="button"
          variant="primary"
          disabled={!isValid || pending}
          onClick={async () => {
            const trimmedName = name.trim();
            const trimmedEmail = email.trim();
            const confirmed = await dialog.confirm({
              title: `${trimmedName}님을 초대할까요?`,
              description: existingPerson
                ? `${trimmedEmail} 주소로 초대 메일을 보내고, 수락하면 기존 자산과 거래를 이어받아요.`
                : `${trimmedEmail} 주소로 초대 메일을 보내고, ${role} 권한으로 초대해요.`,
              confirmText: '초대'
            });
            if (!confirmed) return;
            onInvite({ name: trimmedName, email: trimmedEmail, role, ...(existingPerson ? { personId: existingPerson.id } : {}) });
          }}
        >
          {pending ? (
            <>
              <Loader2 aria-hidden="true" className="size-4 animate-spin" />
              발송 중…
            </>
          ) : (
            '초대'
          )}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
};

export const MemberInviteDialog = ({
  open,
  onOpenChange,
  onInvite,
  existingPerson,
  existingNames = [],
  pending = false,
  initialName,
  initialEmail,
  namePlaceholder = '예: 영숙'
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onInvite: (payload: InviteFormPayload) => void;
  existingPerson?: LedgerOutsider | null;
  existingNames?: readonly string[];
  pending?: boolean;
  initialName?: string;
  initialEmail?: string;
  namePlaceholder?: string;
}) => (
  <Dialog
    open={open}
    onOpenChange={(nextOpen) => {
      if (!nextOpen && pending) return;
      onOpenChange(nextOpen);
    }}
  >
    {open ? (
      <MemberInviteDialogInner
        initialName={initialName}
        initialEmail={initialEmail}
        namePlaceholder={namePlaceholder}
        existingPerson={existingPerson}
        existingNames={existingNames}
        pending={pending}
        onClose={() => onOpenChange(false)}
        onInvite={onInvite}
      />
    ) : null}
  </Dialog>
);
