'use client';

import { ResponsiveOverlay, ResponsiveOverlayBody, ResponsiveOverlayContent, ResponsiveOverlayFooter, ResponsiveOverlayHeader, ResponsiveOverlayTitle, dialog } from '@repo/ui-composition';
import { Badge, Button, NoticeBox, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@repo/ui-core';
import { useState } from 'react';

import { useOnboardingDraft } from '../model/useOnboardingDraftStore';

import { MemberAvatar, type LedgerMember, type LedgerRole, type MemberBusinessRecord, type MemberTaxProfile } from '@/entities/ledger';
import { LedgerMembersSection, MemberInviteDialog, MemberTaxFields, OutsiderAddDialog, useMemberBusinessSubView } from '@/features/ledger-members';

const EMPTY_TAX_PROFILE: MemberTaxProfile = { businesses: [] };

export const OnboardingMembersView = () => {
  const { members, setMembers, outsiders, setOutsiders, taxEnabled, taxProfilesByKey, setTaxProfilesByKey, unsetTaxMembers } = useOnboardingDraft();
  const [inviteOpen, setInviteOpen] = useState(false);
  const [outsiderOpen, setOutsiderOpen] = useState(false);
  const [editMember, setEditMember] = useState<LedgerMember | null>(null);
  const [draftRole, setDraftRole] = useState<LedgerRole>('구성원');
  const [editOutsider, setEditOutsider] = useState<string | null>(null);

  const manageTaxKey = editMember ? editMember.id : editOutsider ? `outsider:${editOutsider}` : null;
  const activeTaxProfile = manageTaxKey ? (taxProfilesByKey[manageTaxKey] ?? EMPTY_TAX_PROFILE) : EMPTY_TAX_PROFILE;

  const patchTaxProfile = (key: string, updater: (prev: MemberTaxProfile) => MemberTaxProfile) => {
    setTaxProfilesByKey((prev) => ({
      ...prev,
      [key]: updater(prev[key] ?? EMPTY_TAX_PROFILE)
    }));
  };

  const taxSubView = useMemberBusinessSubView({
    taxProfile: activeTaxProfile,
    onSaveBusiness: (business: MemberBusinessRecord) => {
      if (!manageTaxKey) return;
      patchTaxProfile(manageTaxKey, (prev) => {
        const exists = prev.businesses.some((item) => item.id === business.id);
        return {
          ...prev,
          businesses: exists ? prev.businesses.map((item) => (item.id === business.id ? business : item)) : [...prev.businesses, business]
        };
      });
    },
    onDeleteBusiness: (businessId: string) => {
      if (!manageTaxKey) return;
      patchTaxProfile(manageTaxKey, (prev) => ({
        ...prev,
        businesses: prev.businesses.filter((item) => item.id !== businessId)
      }));
    }
  });

  const handleCancelInvite = async (member: LedgerMember) => {
    const confirmed = await dialog.confirm({
      title: '초대를 취소할까요?',
      description: `${member.name}(${member.email})에게 보낸 초대가 즉시 취소돼요.`,
      confirmText: '초대 취소',
      cancelText: '유지',
      variant: 'destructive'
    });
    if (!confirmed) return;
    setMembers((prev) => prev.filter((item) => item.id !== member.id));
  };

  return (
    <div className="space-y-4">
      {taxEnabled && unsetTaxMembers.length > 0 ? (
        <NoticeBox variant="warning">
          세무정보 기록하기를 사용 중이에요. <strong>{unsetTaxMembers.join(', ')}</strong>의 세무 설정을 완료해야 다음 단계로 넘어갈 수 있어요.
        </NoticeBox>
      ) : null}

      <LedgerMembersSection
        members={members}
        outsiders={outsiders}
        taxEnabled={taxEnabled}
        taxProfilesByKey={taxProfilesByKey}
        showHeading={false}
        emptyOutsiderText="가계부에 가입하지 않은 가족·지인을 실사용자나 정산 상대로 기록할 때 추가할 수 있어요."
        onOpenInvite={() => setInviteOpen(true)}
        onOpenAddOutsider={() => setOutsiderOpen(true)}
        onManageMember={(member) => {
          setEditOutsider(null);
          setEditMember(member);
          setDraftRole(member.role);
        }}
        onManageOutsider={(person) => {
          setEditMember(null);
          setEditOutsider(person);
        }}
      />

      <MemberInviteDialog
        open={inviteOpen}
        onOpenChange={setInviteOpen}
        namePlaceholder="예: 영숙"
        onInvite={({ name, email, role }) => {
          setMembers((prev) => [...prev, { id: `invite-${Date.now()}`, name, email, role, pending: true }]);
        }}
      />

      <OutsiderAddDialog
        open={outsiderOpen}
        onOpenChange={setOutsiderOpen}
        existingNames={outsiders}
        onAdd={(name) => {
          setOutsiders((prev) => [...prev, name]);
        }}
      />

      <ResponsiveOverlay
        open={Boolean(editMember || editOutsider)}
        onOpenChange={(open) => {
          if (!open) {
            taxSubView.reset();
            setEditMember(null);
            setEditOutsider(null);
          }
        }}
      >
        {editMember || editOutsider ? (
          <ResponsiveOverlayContent>
            {taxSubView.editing ? (
              <>
                <ResponsiveOverlayHeader>
                  <ResponsiveOverlayTitle>{taxSubView.titleContent}</ResponsiveOverlayTitle>
                </ResponsiveOverlayHeader>
                <ResponsiveOverlayBody>{taxSubView.bodyContent}</ResponsiveOverlayBody>
                <ResponsiveOverlayFooter>{taxSubView.footerContent}</ResponsiveOverlayFooter>
              </>
            ) : editMember ? (
              <>
                <ResponsiveOverlayHeader>
                  <ResponsiveOverlayTitle>{editMember.name} 관리</ResponsiveOverlayTitle>
                </ResponsiveOverlayHeader>
                <ResponsiveOverlayBody sheetClassName="gap-4" dialogClassName="gap-4">
                  <div className="flex items-center gap-3">
                    <MemberAvatar name={editMember.name} src={editMember.avatarSrc} color={editMember.avatarColor} size="md" mode="icon-hover" className="!size-9 !text-sm" />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="text-sm font-bold">{editMember.name}</p>
                        {editMember.pending ? <Badge variant="warning">초대중</Badge> : null}
                      </div>
                      <p className="text-xs text-muted-foreground">{editMember.email}</p>
                    </div>
                  </div>
                  {editMember.pending ? (
                    <div>
                      <span className="text-sm font-semibold text-foreground">역할</span>
                      <Select value={draftRole} onValueChange={(next) => setDraftRole(next as LedgerRole)}>
                        <SelectTrigger className="mt-2">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="구성원">구성원</SelectItem>
                          <SelectItem value="관리자">관리자</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  ) : null}
                  {taxEnabled && manageTaxKey ? (
                    <MemberTaxFields
                      taxProfile={activeTaxProfile}
                      onTaxStatusChange={(status) => patchTaxProfile(manageTaxKey, (prev) => ({ ...prev, taxStatus: status }))}
                      onAddBusiness={taxSubView.openAdd}
                      onEditBusiness={taxSubView.openEdit}
                    />
                  ) : null}
                </ResponsiveOverlayBody>
                <ResponsiveOverlayFooter>
                  {editMember.pending ? (
                    <Button
                      type="button"
                      variant="ghost"
                      className="mr-auto text-destructive"
                      onClick={() => {
                        void handleCancelInvite(editMember).then(() => setEditMember(null));
                      }}
                    >
                      초대 취소
                    </Button>
                  ) : null}
                  <Button type="button" variant="outline" onClick={() => setEditMember(null)}>
                    닫기
                  </Button>
                  {editMember.pending ? (
                    <Button
                      type="button"
                      variant="primary"
                      onClick={() => {
                        setMembers((prev) => prev.map((item) => (item.id === editMember.id ? { ...item, role: draftRole } : item)));
                        setEditMember(null);
                      }}
                    >
                      저장
                    </Button>
                  ) : null}
                </ResponsiveOverlayFooter>
              </>
            ) : editOutsider ? (
              <>
                <ResponsiveOverlayHeader>
                  <ResponsiveOverlayTitle>{editOutsider} 관리</ResponsiveOverlayTitle>
                </ResponsiveOverlayHeader>
                <ResponsiveOverlayBody sheetClassName="gap-4" dialogClassName="gap-4">
                  <div className="flex items-center gap-3">
                    <MemberAvatar name={editOutsider} isNonMember size="md" mode="icon-hover" className="!size-9 !text-sm" />
                    <p className="text-sm font-bold">{editOutsider}</p>
                  </div>
                  {taxEnabled && manageTaxKey ? (
                    <MemberTaxFields
                      taxProfile={activeTaxProfile}
                      onTaxStatusChange={(status) => patchTaxProfile(manageTaxKey, (prev) => ({ ...prev, taxStatus: status }))}
                      onAddBusiness={taxSubView.openAdd}
                      onEditBusiness={taxSubView.openEdit}
                    />
                  ) : null}
                </ResponsiveOverlayBody>
                <ResponsiveOverlayFooter>
                  <Button
                    type="button"
                    variant="ghost"
                    className="mr-auto text-destructive"
                    onClick={() => {
                      setOutsiders((prev) => prev.filter((item) => item !== editOutsider));
                      setEditOutsider(null);
                    }}
                  >
                    삭제
                  </Button>
                  <Button type="button" variant="primary" onClick={() => setEditOutsider(null)}>
                    닫기
                  </Button>
                </ResponsiveOverlayFooter>
              </>
            ) : null}
          </ResponsiveOverlayContent>
        ) : null}
      </ResponsiveOverlay>
    </div>
  );
};
