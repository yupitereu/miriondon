'use client';

import { ResponsiveOverlay, ResponsiveOverlayBody, ResponsiveOverlayContent, ResponsiveOverlayFooter, ResponsiveOverlayHeader, ResponsiveOverlayTitle } from '@repo/ui-composition';
import { Button } from '@repo/ui-core';

import { MemberSelect, type LedgerMember } from '@/entities/ledger';

export const KeepMemberDialog = ({
  open,
  ledgerId,
  onOpenChange,
  draftKeepMemberId,
  onChangeDraft,
  nonOwnerParticipants,
  isPending,
  onSave
}: {
  open: boolean;
  ledgerId: string;
  onOpenChange: (open: boolean) => void;
  draftKeepMemberId: string;
  onChangeDraft: (id: string) => void;
  nonOwnerParticipants: readonly LedgerMember[];
  isPending: boolean;
  onSave: () => void;
}) => (
  <ResponsiveOverlay open={open} onOpenChange={onOpenChange}>
    <ResponsiveOverlayContent aria-describedby={undefined}>
      <ResponsiveOverlayHeader>
        <ResponsiveOverlayTitle>유지할 구성원 변경</ResponsiveOverlayTitle>
      </ResponsiveOverlayHeader>
      <ResponsiveOverlayBody sheetClassName="gap-3.5" dialogClassName="flex max-h-[calc(100dvh-11rem)] flex-col gap-3.5">
        <p className="text-xs leading-relaxed text-muted-foreground break-keep">플러스 플랜은 소유자 포함 최대 2명까지 참여할 수 있어요. 전환 시 유지할 구성원 1명을 선택해 주세요.</p>
        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-foreground" htmlFor="plan-keep-member-change">
            유지할 참여 구성원 (1명)
          </label>
          <MemberSelect
            ledgerId={ledgerId}
            label="구성원"
            id="plan-keep-member-change"
            value={draftKeepMemberId}
            placeholder="구성원 선택"
            options={nonOwnerParticipants.map((member) => ({ id: member.id, suffix: member.role }))}
            onChange={onChangeDraft}
          />
        </div>
      </ResponsiveOverlayBody>
      <ResponsiveOverlayFooter>
        <Button type="button" variant="outline" disabled={isPending} onClick={() => onOpenChange(false)}>
          취소
        </Button>
        <Button type="button" disabled={!draftKeepMemberId || isPending} onClick={onSave}>
          {isPending ? '저장 중…' : '저장'}
        </Button>
      </ResponsiveOverlayFooter>
    </ResponsiveOverlayContent>
  </ResponsiveOverlay>
);
