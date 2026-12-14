'use client';

import {
  ProfileAvatar,
  ProfileAvatarColorPicker,
  ProfileSummary,
  ResponsiveOverlay,
  ResponsiveOverlayBody,
  ResponsiveOverlayContent,
  ResponsiveOverlayFooter,
  ResponsiveOverlayHeader,
  ResponsiveOverlayTitle,
  dialog,
  type ProfileAvatarColor
} from '@repo/ui-composition';
import { Badge, Button, FormField, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@repo/ui-core';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { useId, useState } from 'react';

import type { LedgerMember, LedgerOutsider, LedgerRole, LedgerTaxStatus, MemberBusinessRecord, MemberTaxProfile } from '@/entities/ledger';
import { MemberTaxFields, useMemberBusinessSubView } from '@/features/ledger-members';
import { parseProfileAvatarColor, useProfileEditorSubView } from '@/features/personal-profile';
import { apiAssetUrl } from '@/shared/api';
import { useUnsavedChanges } from '@/shared/ui';

/**
 * 참여 구성원·초대중 구성원 관리(권한 변경, 초대 재발송/취소, 내보내기, 세무·사업자 설정) 모달.
 */
export const LedgerMemberEditOverlay = ({
  memberEditor,
  currentMemberId,
  taxEnabled,
  canManageSettings,
  isOwner,
  personalTaxLoading,
  memberEditorTaxProfile,
  memberRole,
  onMemberRoleChange,
  memberEmail,
  onMemberEmailChange,
  memberEmailInvalid,
  onClearMemberEmailInvalid,
  onPersistTaxProfile,
  onMemberAction,
  memberActionPending,
  onResendInvitation,
  resendPending,
  onClose
}: {
  memberEditor: LedgerMember | null;
  currentMemberId: string;
  taxEnabled: boolean;
  canManageSettings: boolean;
  isOwner: boolean;
  personalTaxLoading: boolean;
  memberEditorTaxProfile: MemberTaxProfile;
  memberRole: LedgerRole;
  onMemberRoleChange: (role: LedgerRole) => void;
  memberEmail: string;
  onMemberEmailChange: (email: string) => void;
  memberEmailInvalid: boolean;
  onClearMemberEmailInvalid: () => void;
  onPersistTaxProfile: (next: MemberTaxProfile) => void;
  onMemberAction: (input: { memberId: string; role?: LedgerRole }) => void;
  memberActionPending: boolean;
  onResendInvitation: (input: { memberId: string; email: string }) => void;
  resendPending: boolean;
  onClose: () => void;
}) => {
  const memberTaxSubView = useMemberBusinessSubView({
    taxProfile: memberEditorTaxProfile,
    onSaveBusiness: (business: MemberBusinessRecord) =>
      onPersistTaxProfile({
        ...memberEditorTaxProfile,
        businesses: memberEditorTaxProfile.businesses.some((item) => item.id === business.id)
          ? memberEditorTaxProfile.businesses.map((item) => (item.id === business.id ? business : item))
          : [...memberEditorTaxProfile.businesses, business]
      }),
    onDeleteBusiness: (businessId) => onPersistTaxProfile({ ...memberEditorTaxProfile, businesses: memberEditorTaxProfile.businesses.filter((item) => item.id !== businessId) })
  });
  const profileEditor = useProfileEditorSubView();
  const [resending, setResending] = useState(false);
  const resendEmailId = useId();

  return (
    <ResponsiveOverlay
      open={Boolean(memberEditor)}
      onOpenChange={(open) => {
        if (!open) {
          if (resendPending) return;
          memberTaxSubView.reset();
          profileEditor.reset();
          setResending(false);
          onClose();
        }
      }}
    >
      {memberEditor ? (
        <ResponsiveOverlayContent aria-describedby={undefined} preventOutsideDismiss>
          <ResponsiveOverlayHeader>
            <ResponsiveOverlayTitle>
              {memberTaxSubView.editing ? (
                memberTaxSubView.titleContent
              ) : profileEditor.editing ? (
                profileEditor.titleContent
              ) : resending ? (
                <span className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label="돌아가기"
                    disabled={resendPending}
                    onClick={() => setResending(false)}
                    className="-ml-1 inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted disabled:pointer-events-none disabled:opacity-50"
                  >
                    <ArrowLeft className="size-4" />
                  </button>
                  다시 초대
                </span>
              ) : (
                `${memberEditor.name} 관리`
              )}
            </ResponsiveOverlayTitle>
          </ResponsiveOverlayHeader>
          <ResponsiveOverlayBody sheetClassName="gap-4" dialogClassName="gap-4">
            {memberTaxSubView.editing ? (
              memberTaxSubView.bodyContent
            ) : profileEditor.editing ? (
              profileEditor.bodyContent
            ) : resending ? (
              <FormField label="초대 이메일" id={resendEmailId}>
                {(id) => (
                  <>
                    <Input
                      id={id}
                      type="email"
                      value={memberEmail}
                      disabled={resendPending}
                      invalid={memberEmailInvalid}
                      placeholder="이메일 주소를 입력해 주세요"
                      onChange={(event) => {
                        onMemberEmailChange(event.target.value);
                        onClearMemberEmailInvalid();
                      }}
                    />
                    <p className="text-xs text-muted-foreground">새 초대 링크는 발송 후 7일 동안 유효해요.</p>
                  </>
                )}
              </FormField>
            ) : (
              <>
                <ProfileSummary
                  name={memberEditor.name}
                  avatarSrc={apiAssetUrl(memberEditor.avatarSrc)}
                  avatarColor={memberEditor.avatarColor}
                  badge={memberEditor.pending ? <Badge variant="warning">{memberEditor.invitationExpired ? '초대 만료' : '초대중'}</Badge> : null}
                  subtitle={memberEditor.invitationExpired ? '만료된 초대예요.' : memberEditor.email || (memberEditor.pending ? '이메일 확인 필요' : undefined)}
                  action={
                    memberEditor.id === currentMemberId ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          profileEditor.openEdit({
                            name: memberEditor.name,
                            email: memberEditor.email,
                            avatarColor: parseProfileAvatarColor(memberEditor.avatarColor),
                            avatarSrc: memberEditor.avatarSrc ?? null
                          })
                        }
                      >
                        수정
                      </Button>
                    ) : null
                  }
                />
                {(() => {
                  const showRoleSelect = canManageSettings && memberEditor.id !== currentMemberId && memberEditor.role !== '소유자';
                  const showEditableTax = taxEnabled && (memberEditor.id === currentMemberId || (canManageSettings && memberEditor.pending));
                  const showTaxNotice = taxEnabled && !memberEditor.pending && memberEditor.id !== currentMemberId;
                  if (!showRoleSelect && !showEditableTax && !showTaxNotice) return null;
                  const needsOuterDivider = showRoleSelect || showTaxNotice;
                  return (
                    <div className={needsOuterDivider ? 'space-y-4 border-t border-border pt-4' : 'space-y-4'}>
                      {showRoleSelect ? (
                        <div className="space-y-1.5">
                          <span className="text-sm font-semibold">권한</span>
                          <Select value={memberRole} onValueChange={(value) => onMemberRoleChange(value as LedgerRole)}>
                            <SelectTrigger>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="구성원">구성원</SelectItem>
                              <SelectItem value="관리자">관리자</SelectItem>
                              {isOwner && !memberEditor.pending ? <SelectItem value="소유자">소유자</SelectItem> : null}
                            </SelectContent>
                          </Select>
                        </div>
                      ) : null}
                      {showEditableTax ? (
                        personalTaxLoading && memberEditor.id === currentMemberId ? (
                          <p className="text-sm text-muted-foreground">세무 설정을 불러오는 중이에요.</p>
                        ) : (
                          <MemberTaxFields
                            taxProfile={memberEditorTaxProfile}
                            onTaxStatusChange={(taxStatus: LedgerTaxStatus) => onPersistTaxProfile({ ...memberEditorTaxProfile, taxStatus })}
                            onAddBusiness={memberTaxSubView.openAdd}
                            onEditBusiness={memberTaxSubView.openEdit}
                          />
                        )
                      ) : null}
                      {showTaxNotice ? <p className="text-xs text-muted-foreground">참여 구성원의 세무 설정은 본인이 내 정보에서 관리해요.</p> : null}
                    </div>
                  );
                })()}
              </>
            )}
          </ResponsiveOverlayBody>
          <ResponsiveOverlayFooter sheetClassName="flex-wrap">
            {memberTaxSubView.editing ? (
              memberTaxSubView.footerContent
            ) : profileEditor.editing ? (
              profileEditor.footerContent
            ) : resending ? (
              <>
                <Button type="button" variant="outline" disabled={resendPending} onClick={() => setResending(false)}>
                  취소
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  disabled={resendPending}
                  onClick={() => {
                    const email = memberEmail.trim();
                    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
                      onClearMemberEmailInvalid();
                      void dialog.alert({ title: '이메일을 확인해 주세요' });
                      return;
                    }
                    onResendInvitation({ memberId: memberEditor.id, email });
                  }}
                >
                  {resendPending ? (
                    <>
                      <Loader2 aria-hidden="true" className="size-4 animate-spin" />
                      발송 중…
                    </>
                  ) : (
                    '발송'
                  )}
                </Button>
              </>
            ) : (
              <>
                {canManageSettings && memberEditor.pending ? (
                  <Button
                    type="button"
                    variant="ghost"
                    className="mr-auto text-destructive"
                    onClick={async () => {
                      const confirmed = await dialog.confirm({
                        title: `${memberEditor.name}님 초대를 취소할까요?`,
                        description: '초대는 취소되지만 미참여 구성원과 연결된 기록은 유지돼요.',
                        confirmText: '초대 취소',
                        variant: 'destructive'
                      });
                      if (confirmed) onMemberAction({ memberId: memberEditor.id });
                    }}
                  >
                    초대 취소
                  </Button>
                ) : null}
                {!memberEditor.pending && canManageSettings && memberEditor.id !== currentMemberId && memberEditor.role !== '소유자' && (memberEditor.role !== '관리자' || isOwner) ? (
                  <Button
                    type="button"
                    variant="ghost"
                    className="mr-auto text-destructive"
                    onClick={async () => {
                      const confirmed = await dialog.confirm({
                        title: `${memberEditor.name}님을 내보낼까요?`,
                        description: '가계부 접근은 종료되며 기존 금융 기록은 유지돼요.',
                        confirmText: '내보내기',
                        variant: 'destructive'
                      });
                      if (confirmed) onMemberAction({ memberId: memberEditor.id });
                    }}
                  >
                    내보내기
                  </Button>
                ) : null}
                {memberEditor.pending && canManageSettings ? (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      onMemberEmailChange(memberEditor.email);
                      onClearMemberEmailInvalid();
                      setResending(true);
                    }}
                  >
                    다시 초대
                  </Button>
                ) : null}
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    memberTaxSubView.reset();
                    profileEditor.reset();
                    setResending(false);
                    onClose();
                  }}
                >
                  닫기
                </Button>
                {canManageSettings && memberEditor.id !== currentMemberId && memberEditor.role !== '소유자' ? (
                  <Button
                    type="button"
                    disabled={memberActionPending || memberRole === memberEditor.role}
                    onClick={async () => {
                      if (memberRole === '소유자') {
                        const confirmed = await dialog.confirm({
                          title: '소유권을 이전할까요?',
                          description: `${memberEditor.name}님이 새 소유자가 되고, 내 역할은 관리자로 변경돼요.`,
                          confirmText: '소유권 이전'
                        });
                        if (!confirmed) return;
                      }
                      onMemberAction({ memberId: memberEditor.id, role: memberRole });
                    }}
                  >
                    저장
                  </Button>
                ) : null}
              </>
            )}
          </ResponsiveOverlayFooter>
        </ResponsiveOverlayContent>
      ) : null}
    </ResponsiveOverlay>
  );
};

/**
 * 미참여 구성원(외부 인물) 프로필 수정, 초대 전환, 삭제 및 세무·사업자 설정을 관리하는 모달.
 */
export const LedgerOutsiderEditOverlay = ({
  outsiderEditor,
  outsiderName,
  onOutsiderNameChange,
  outsiderAvatarColor,
  onOutsiderAvatarColorChange,
  duplicateOutsiderName,
  taxEnabled,
  outsiderEditorTaxProfile,
  onPersistTaxProfile,
  onInviteOutsider,
  onOutsiderAction,
  outsiderActionPending,
  onClose
}: {
  outsiderEditor: LedgerOutsider | null;
  outsiderName: string;
  onOutsiderNameChange: (name: string) => void;
  outsiderAvatarColor: ProfileAvatarColor;
  onOutsiderAvatarColorChange: (color: ProfileAvatarColor) => void;
  duplicateOutsiderName: boolean;
  taxEnabled: boolean;
  outsiderEditorTaxProfile: MemberTaxProfile;
  onPersistTaxProfile: (next: MemberTaxProfile) => void;
  onInviteOutsider: (person: LedgerOutsider) => void;
  onOutsiderAction: (input: { personId: string; name?: string; avatarColor?: ProfileAvatarColor }) => Promise<unknown>;
  outsiderActionPending: boolean;
  onClose: () => void;
}) => {
  const [editingProfile, setEditingProfile] = useState(false);
  const nameId = useId();
  const outsiderTaxSubView = useMemberBusinessSubView({
    taxProfile: outsiderEditorTaxProfile,
    onSaveBusiness: (business: MemberBusinessRecord) =>
      onPersistTaxProfile({
        ...outsiderEditorTaxProfile,
        businesses: outsiderEditorTaxProfile.businesses.some((item) => item.id === business.id)
          ? outsiderEditorTaxProfile.businesses.map((item) => (item.id === business.id ? business : item))
          : [...outsiderEditorTaxProfile.businesses, business]
      }),
    onDeleteBusiness: (businessId) => onPersistTaxProfile({ ...outsiderEditorTaxProfile, businesses: outsiderEditorTaxProfile.businesses.filter((item) => item.id !== businessId) })
  });
  useUnsavedChanges(Boolean(outsiderEditor && editingProfile && (outsiderName.trim() !== outsiderEditor.name || outsiderAvatarColor !== outsiderEditor.avatarColor)));

  const handleClose = () => {
    outsiderTaxSubView.reset();
    setEditingProfile(false);
    onClose();
  };

  return (
    <ResponsiveOverlay
      open={Boolean(outsiderEditor)}
      onOpenChange={(open) => {
        if (!open) handleClose();
      }}
    >
      {outsiderEditor ? (
        <ResponsiveOverlayContent aria-describedby={undefined} preventOutsideDismiss={editingProfile || outsiderTaxSubView.editing}>
          <ResponsiveOverlayHeader>
            <ResponsiveOverlayTitle>
              {outsiderTaxSubView.editing ? (
                outsiderTaxSubView.titleContent
              ) : editingProfile ? (
                <span className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label="돌아가기"
                    onClick={() => setEditingProfile(false)}
                    className="-ml-1 inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted"
                  >
                    <ArrowLeft className="size-4" />
                  </button>
                  프로필 수정
                </span>
              ) : (
                `${outsiderEditor.name} 관리`
              )}
            </ResponsiveOverlayTitle>
          </ResponsiveOverlayHeader>
          <ResponsiveOverlayBody sheetClassName="gap-4" dialogClassName="gap-4">
            {outsiderTaxSubView.editing ? (
              outsiderTaxSubView.bodyContent
            ) : editingProfile ? (
              <div className="grid min-w-0 gap-3">
                <div className="flex justify-center">
                  <ProfileAvatar name={outsiderName.trim() || outsiderEditor.name} color={outsiderAvatarColor} variant="non-member" className="size-14 text-base" />
                </div>
                <div className="grid gap-1.5">
                  <span className="text-xs font-semibold">프로필 색상</span>
                  <ProfileAvatarColorPicker value={outsiderAvatarColor} onChange={onOutsiderAvatarColorChange} />
                </div>
                <div className="grid gap-1.5">
                  <label htmlFor={nameId} className="text-xs font-semibold">
                    이름
                  </label>
                  <Input id={nameId} value={outsiderName} maxLength={30} invalid={duplicateOutsiderName} onChange={(event) => onOutsiderNameChange(event.target.value)} />
                  {duplicateOutsiderName ? <span className="text-xs font-normal text-destructive">같은 이름의 구성원이 있어요.</span> : null}
                </div>
              </div>
            ) : (
              <>
                <ProfileSummary
                  name={outsiderEditor.name}
                  avatarColor={outsiderEditor.avatarColor}
                  avatarVariant="non-member"
                  action={
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        onOutsiderNameChange(outsiderEditor.name);
                        onOutsiderAvatarColorChange(parseProfileAvatarColor(outsiderEditor.avatarColor));
                        setEditingProfile(true);
                      }}
                    >
                      수정
                    </Button>
                  }
                />
                <div className="space-y-4 border-t border-border pt-4">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-foreground">구성원 초대</p>
                      <p className="mt-0.5 text-xs text-muted-foreground break-keep">초대하면 기존 자산과 거래를 이어받아요.</p>
                    </div>
                    <Button type="button" size="sm" variant="outline" className="shrink-0" onClick={() => onInviteOutsider(outsiderEditor)}>
                      초대
                    </Button>
                  </div>
                  {taxEnabled ? (
                    <MemberTaxFields
                      taxProfile={outsiderEditorTaxProfile}
                      onTaxStatusChange={(taxStatus: LedgerTaxStatus) => onPersistTaxProfile({ ...outsiderEditorTaxProfile, taxStatus })}
                      onAddBusiness={outsiderTaxSubView.openAdd}
                      onEditBusiness={outsiderTaxSubView.openEdit}
                    />
                  ) : null}
                </div>
              </>
            )}
          </ResponsiveOverlayBody>
          <ResponsiveOverlayFooter sheetClassName="flex-wrap">
            {outsiderTaxSubView.editing ? (
              outsiderTaxSubView.footerContent
            ) : editingProfile ? (
              <>
                <Button type="button" variant="outline" onClick={() => setEditingProfile(false)}>
                  취소
                </Button>
                <Button
                  type="button"
                  disabled={
                    outsiderActionPending ||
                    duplicateOutsiderName ||
                    !outsiderName.trim() ||
                    (outsiderName.trim() === outsiderEditor.name && outsiderAvatarColor === parseProfileAvatarColor(outsiderEditor.avatarColor))
                  }
                  onClick={async () => {
                    try {
                      await onOutsiderAction({ personId: outsiderEditor.id, name: outsiderName.trim(), avatarColor: outsiderAvatarColor });
                      setEditingProfile(false);
                    } catch {
                      // 오류 다이얼로그는 mutation onError에서 처리함
                    }
                  }}
                >
                  저장
                </Button>
              </>
            ) : (
              <>
                <Button
                  type="button"
                  variant="ghost"
                  className="mr-auto text-destructive"
                  onClick={async () => {
                    const confirmed = await dialog.confirm({
                      title: `${outsiderEditor.name}님을 삭제할까요?`,
                      description: '기존 거래 내역은 유지돼요.',
                      confirmText: '삭제',
                      variant: 'destructive'
                    });
                    if (confirmed) void onOutsiderAction({ personId: outsiderEditor.id });
                  }}
                >
                  삭제
                </Button>
                <Button type="button" variant="outline" onClick={handleClose}>
                  닫기
                </Button>
              </>
            )}
          </ResponsiveOverlayFooter>
        </ResponsiveOverlayContent>
      ) : null}
    </ResponsiveOverlay>
  );
};
