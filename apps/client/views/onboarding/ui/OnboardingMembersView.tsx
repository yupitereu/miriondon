'use client';

import {
  ProfileAvatar,
  ProfileSummary,
  ResponsiveOverlay,
  ResponsiveOverlayBody,
  ResponsiveOverlayContent,
  ResponsiveOverlayFooter,
  ResponsiveOverlayHeader,
  ResponsiveOverlayTitle,
  dialog
} from '@repo/ui-composition';
import { Button, NoticeBox } from '@repo/ui-core';
import { useState } from 'react';

import { useOnboardingDraft } from '../model/useOnboardingDraftStore';

import { type LedgerMember, type MemberBusinessRecord, type MemberTaxProfile } from '@/entities/ledger';
import { LedgerMembersSection, MemberTaxFields, OutsiderAddDialog, useMemberBusinessSubView } from '@/features/ledger-members';
import { parseProfileAvatarColor, useProfileEditorSubView } from '@/features/personal-profile';
import { apiAssetUrl } from '@/shared/api';

const EMPTY_TAX_PROFILE: MemberTaxProfile = { businesses: [] };

export const OnboardingMembersView = () => {
  const { members, setMembers, setAccountProfile, outsiders, setOutsiders, removeOutsider, livingAssets, taxEnabled, taxProfilesByKey, setTaxProfilesByKey, unsetTaxMembers } = useOnboardingDraft();
  const [outsiderOpen, setOutsiderOpen] = useState(false);
  const [editMemberId, setEditMemberId] = useState<string | null>(null);
  const [editOutsider, setEditOutsider] = useState<string | null>(null);
  const editMember = editMemberId ? (members.find((member) => member.id === editMemberId) ?? null) : null;
  const currentOutsider = outsiders.find((person) => person.id === editOutsider);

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
          taxStatus: business.active && (!prev.taxStatus || prev.taxStatus === '근로자의 부양가족') ? '해당 없음' : prev.taxStatus,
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

  const profileEditor = useProfileEditorSubView({
    onSaved: (profile) => {
      setAccountProfile({
        name: profile.name.trim(),
        email: profile.email.trim(),
        avatarColor: profile.avatarColor,
        avatarSrc: profile.avatarSrc
      });
    }
  });

  const legacyMembers = members.filter((member) => member.id !== 'me');

  const handleRemoveLegacyMember = async (member: LedgerMember) => {
    if (livingAssets.some((asset) => asset.ownerMemberId === member.id)) {
      await dialog.alert({ title: '이전 초대를 삭제할 수 없어요', description: '연결된 생활비 자산을 먼저 삭제해 주세요.' });
      return;
    }
    const confirmed = await dialog.confirm({
      title: '이전 초대 정보를 삭제할까요?',
      description: `${member.name}님의 초대 정보가 삭제돼요. 가계부를 시작한 후 설정에서 초대할 수 있어요.`,
      confirmText: '삭제',
      cancelText: '유지',
      variant: 'destructive'
    });
    if (!confirmed) return;
    setMembers((prev) => prev.filter((item) => item.id !== member.id));
    setTaxProfilesByKey((prev) => {
      const next = { ...prev };
      delete next[member.id];
      return next;
    });
  };

  return (
    <div className="space-y-4">
      {taxEnabled && unsetTaxMembers.length > 0 ? (
        <NoticeBox variant="warning">
          세무정보 기록하기를 사용 중이에요. <strong>{unsetTaxMembers.join(', ')}</strong>의 세무 설정을 완료해야 다음 단계로 넘어갈 수 있어요.
        </NoticeBox>
      ) : null}
      {legacyMembers.length > 0 ? (
        <NoticeBox variant="warning">
          <p>이전에 작성한 초대 정보가 있어요. 가계부를 시작하려면 삭제해 주세요. 초대는 시작 후 설정에서 할 수 있어요.</p>
          {legacyMembers.map((member) => (
            <div key={member.id} className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <span>
                {member.name}
                {member.email ? ` · ${member.email}` : ''}
              </span>
              <Button type="button" variant="outline" size="sm" onClick={() => void handleRemoveLegacyMember(member)}>
                삭제
              </Button>
            </div>
          ))}
        </NoticeBox>
      ) : null}

      <LedgerMembersSection
        members={members.filter((member) => member.id === 'me')}
        outsiders={outsiders}
        taxEnabled={taxEnabled}
        taxProfilesByKey={taxProfilesByKey}
        showHeading={false}
        inviteHint="가족·연인 등 여러 사람이 함께 관리할 수 있어요. 구성원 초대는 가계부를 시작한 후 설정에서 할 수 있어요."
        emptyOutsiderText="가계부에 가입하지 않은 가족·지인을 실사용자나 정산 상대로 기록할 때 추가할 수 있어요."
        onOpenAddOutsider={() => setOutsiderOpen(true)}
        onManageMember={(member) => {
          setEditOutsider(null);
          setEditMemberId(member.id);
        }}
        onManageOutsider={(person) => {
          setEditMemberId(null);
          setEditOutsider(person.id);
        }}
      />

      <OutsiderAddDialog
        open={outsiderOpen}
        onOpenChange={setOutsiderOpen}
        existingNames={[...members.filter((member) => member.id === 'me').map((member) => member.name), ...outsiders.map((person) => person.name)]}
        onAdd={(name) => {
          setOutsiders((prev) => [...prev, { id: crypto.randomUUID(), name }]);
        }}
      />

      <ResponsiveOverlay
        open={Boolean(editMember || editOutsider)}
        onOpenChange={(open) => {
          if (!open) {
            if (profileEditor.saving) return;
            taxSubView.reset();
            profileEditor.reset();
            setEditMemberId(null);
            setEditOutsider(null);
          }
        }}
      >
        {editMember || editOutsider ? (
          <ResponsiveOverlayContent aria-describedby={undefined} preventOutsideDismiss>
            <ResponsiveOverlayHeader>
              <ResponsiveOverlayTitle>
                {taxSubView.editing
                  ? taxSubView.titleContent
                  : profileEditor.editing
                    ? profileEditor.titleContent
                    : editMember
                      ? `${editMember.name} 관리`
                      : currentOutsider
                        ? `${currentOutsider.name} 관리`
                        : null}
              </ResponsiveOverlayTitle>
            </ResponsiveOverlayHeader>
            <ResponsiveOverlayBody sheetClassName="gap-4" dialogClassName="gap-4">
              {taxSubView.editing ? (
                taxSubView.bodyContent
              ) : profileEditor.editing ? (
                profileEditor.bodyContent
              ) : editMember ? (
                <>
                  <ProfileSummary
                    name={editMember.name}
                    subtitle={editMember.email || undefined}
                    avatarSrc={apiAssetUrl(editMember.avatarSrc)}
                    avatarColor={editMember.avatarColor}
                    action={
                      editMember.id === 'me' ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            profileEditor.openEdit({
                              name: editMember.name,
                              email: editMember.email,
                              avatarColor: parseProfileAvatarColor(editMember.avatarColor),
                              avatarSrc: editMember.avatarSrc ?? null
                            })
                          }
                        >
                          수정
                        </Button>
                      ) : null
                    }
                  />
                  {taxEnabled && manageTaxKey ? (
                    <MemberTaxFields
                      taxProfile={activeTaxProfile}
                      onTaxStatusChange={(status) => patchTaxProfile(manageTaxKey, (prev) => ({ ...prev, taxStatus: status }))}
                      onIsFreelancerChange={(isFreelancer) => patchTaxProfile(manageTaxKey, (prev) => ({ ...prev, taxStatus: prev.taxStatus ?? '해당 없음', isFreelancer }))}
                      onAddBusiness={taxSubView.openAdd}
                      onEditBusiness={taxSubView.openEdit}
                    />
                  ) : null}
                </>
              ) : editOutsider && currentOutsider ? (
                <>
                  <div className="flex items-center gap-3">
                    <ProfileAvatar name={currentOutsider.name} variant="non-member" className="size-9 cursor-default text-sm" />
                    <p className="text-sm font-bold">{currentOutsider.name}</p>
                  </div>
                  {taxEnabled && manageTaxKey ? (
                    <MemberTaxFields
                      taxProfile={activeTaxProfile}
                      onTaxStatusChange={(status) => patchTaxProfile(manageTaxKey, (prev) => ({ ...prev, taxStatus: status }))}
                      onIsFreelancerChange={(isFreelancer) => patchTaxProfile(manageTaxKey, (prev) => ({ ...prev, taxStatus: prev.taxStatus ?? '해당 없음', isFreelancer }))}
                      onAddBusiness={taxSubView.openAdd}
                      onEditBusiness={taxSubView.openEdit}
                    />
                  ) : null}
                </>
              ) : null}
            </ResponsiveOverlayBody>
            {taxSubView.editing ? (
              <ResponsiveOverlayFooter>{taxSubView.footerContent}</ResponsiveOverlayFooter>
            ) : profileEditor.editing ? (
              <ResponsiveOverlayFooter>{profileEditor.footerContent}</ResponsiveOverlayFooter>
            ) : editMember ? (
              <ResponsiveOverlayFooter>
                <Button type="button" variant="outline" onClick={() => setEditMemberId(null)}>
                  닫기
                </Button>
              </ResponsiveOverlayFooter>
            ) : editOutsider && currentOutsider ? (
              <ResponsiveOverlayFooter>
                <Button
                  type="button"
                  variant="ghost"
                  className="mr-auto text-destructive"
                  onClick={() => {
                    if (livingAssets.some((asset) => asset.ownerMemberId === editOutsider)) {
                      void dialog.alert({ title: '미참여 구성원을 삭제할 수 없어요', description: '연결된 생활비 자산을 먼저 삭제해 주세요.' });
                      return;
                    }
                    removeOutsider(editOutsider);
                    setEditOutsider(null);
                  }}
                >
                  삭제
                </Button>
                <Button type="button" variant="primary" onClick={() => setEditOutsider(null)}>
                  닫기
                </Button>
              </ResponsiveOverlayFooter>
            ) : null}
          </ResponsiveOverlayContent>
        ) : null}
      </ResponsiveOverlay>
    </div>
  );
};
