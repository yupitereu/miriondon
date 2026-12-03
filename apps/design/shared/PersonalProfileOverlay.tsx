'use client';

import {
  ProfileAvatar,
  ProfileAvatarColorPicker,
  ResponsiveOverlay,
  ResponsiveOverlayBody,
  ResponsiveOverlayContent,
  ResponsiveOverlayFooter,
  ResponsiveOverlayHeader,
  ResponsiveOverlayTitle,
  dialog,
  type ProfileAvatarColor
} from '@repo/ui-composition';
import { Button, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, useIsMobileView } from '@repo/ui-core';
import { ArrowLeft, Clock, ImagePlus, LogOut, UserX, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState, type ChangeEvent } from 'react';

import { MemberTaxSettings, useMemberBusinessSubView } from '@/shared/MemberTaxSettings';
import { DEFAULT_ENTRY_LAST_VISITED, LedgerIcon, setDefaultEntryLedgerId, useDefaultEntryLedgerId, useDesignLedgers } from '@/shared/design-ledger-settings';
import { DESIGN_PROFILE_NAME, updatePersonalProfile, usePersonalProfile } from '@/shared/design-personal-businesses';

export const PersonalProfileOverlay = ({ onClose }: { onClose: () => void }) => {
  const router = useRouter();
  const isMobile = useIsMobileView();
  const [open, setOpen] = useState(true);
  const businessSubView = useMemberBusinessSubView(DESIGN_PROFILE_NAME);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    return () => {
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    };
  }, []);
  const handleMobileClose = () => {
    if (!open) return;
    setOpen(false);
    closeTimerRef.current = setTimeout(onClose, 220);
  };
  const closeOverlay = () => {
    if (isMobile) handleMobileClose();
    else onClose();
  };

  const handleLogout = async () => {
    const confirmed = await dialog.confirm({
      title: '로그아웃할까요?',
      description: '현재 기기에서 로그아웃하고 로그인 화면으로 이동해요.',
      confirmText: '로그아웃',
      cancelText: '취소'
    });
    if (!confirmed) return;
    closeOverlay();
    router.push('/preview/login');
  };

  const handleWithdraw = async () => {
    const confirmed = await dialog.confirm({
      title: '정말 회원 탈퇴할까요?',
      description: '탈퇴하면 계정 정보는 즉시 삭제되며 복구할 수 없어요.\n공동 가계부의 기존 거래·합계 내역은 장부 정합성을 위해 유지돼요.',
      notice: '유일한 소유자인 공동 가계부가 있다면 먼저 소유권을 이전하거나 가계부를 삭제해야 탈퇴할 수 있어요.',
      confirmText: '탈퇴',
      cancelText: '취소',
      variant: 'destructive',
      primaryAction: 'cancel'
    });
    if (!confirmed) return;
    closeOverlay();
    await dialog.alert({
      title: '회원 탈퇴가 완료되었어요',
      description: '그동안 미리온돈을 이용해 주셔서 감사합니다.'
    });
    router.push('/preview/landing');
  };

  const profile = usePersonalProfile();
  const ledgers = useDesignLedgers();
  const defaultEntryLedgerId = useDefaultEntryLedgerId();
  const [profileEditor, setProfileEditor] = useState<{ name: string; email: string; avatarColor: ProfileAvatarColor; avatarSrc: string | null } | null>(null);
  const [profileError, setProfileError] = useState('');
  const [emailError, setEmailError] = useState('');
  const avatarFileRef = useRef<HTMLInputElement | null>(null);
  const profileFormId = useId();
  const profileNameId = useId();
  const profileEmailId = useId();
  const profileSectionId = useId();
  const defaultLedgerSelectId = useId();

  const openProfileEdit = () => {
    setProfileError('');
    setEmailError('');
    setProfileEditor({ name: profile.name, email: profile.email, avatarColor: profile.avatarColor, avatarSrc: profile.avatarSrc });
  };

  const closeProfileEdit = () => {
    setProfileError('');
    setEmailError('');
    setProfileEditor(null);
  };

  const handleAvatarFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !profileEditor) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setProfileEditor((prev) => (prev ? { ...prev, avatarSrc: reader.result as string } : prev));
      }
    };
    reader.readAsDataURL(file);
  };

  const saveProfile = () => {
    if (!profileEditor) return;
    const trimmedName = profileEditor.name.trim();
    if (!trimmedName) return setProfileError('이름을 입력해 주세요.');
    const trimmedEmail = profileEditor.email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) return setEmailError('올바른 이메일 주소를 입력해 주세요.');
    updatePersonalProfile((current) => ({
      ...current,
      name: trimmedName,
      email: trimmedEmail,
      avatarColor: profileEditor.avatarColor,
      avatarSrc: profileEditor.avatarSrc
    }));
    setProfileError('');
    setEmailError('');
    setProfileEditor(null);
  };

  const previewName = (profileEditor?.name ?? profile.name) || profile.name;
  const previewSrc = profileEditor ? profileEditor.avatarSrc : profile.avatarSrc;
  const previewColor = profileEditor ? profileEditor.avatarColor : profile.avatarColor;

  const profileEditTitle = (
    <span className="flex items-center gap-1.5">
      <button
        type="button"
        aria-label="돌아가기"
        className="-ml-1 inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        onClick={closeProfileEdit}
      >
        <ArrowLeft className="size-4" />
      </button>
      <span>프로필 수정</span>
    </span>
  );

  const profileEditBody = profileEditor ? (
    <form
      id={profileFormId}
      className="grid min-w-0 gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        saveProfile();
      }}
    >
      <div className="flex justify-center">
        <div className="relative shrink-0">
          <input ref={avatarFileRef} type="file" accept="image/*" className="sr-only" onChange={handleAvatarFileChange} aria-label="프로필 사진 업로드" />
          <button
            type="button"
            aria-label={profileEditor.avatarSrc ? '프로필 사진 변경' : '프로필 사진 선택'}
            onClick={() => avatarFileRef.current?.click()}
            className="group relative inline-flex cursor-pointer rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <ProfileAvatar name={previewName} src={previewSrc} color={previewColor} className="size-14 text-base" />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-full bg-black/45 text-white opacity-0 transition-opacity group-hover:opacity-100"
            >
              <ImagePlus className="size-4.5" />
            </span>
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -right-0.5 -bottom-0.5 inline-flex size-5 items-center justify-center rounded-full border border-border-strong bg-surface-elevated text-foreground shadow-sm"
            >
              <ImagePlus className="size-3" />
            </span>
          </button>
          {profileEditor.avatarSrc ? (
            <button
              type="button"
              aria-label="사진 제거"
              onClick={() => setProfileEditor({ ...profileEditor, avatarSrc: null })}
              className="absolute -top-0.5 -right-0.5 inline-flex size-5 cursor-pointer items-center justify-center rounded-full border border-border-strong bg-surface-elevated text-foreground shadow-sm transition-colors hover:border-destructive hover:bg-destructive hover:text-destructive-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <X className="size-3" />
            </button>
          ) : null}
        </div>
      </div>

      <div className="grid gap-1.5">
        <span className="text-xs font-semibold">프로필 색상</span>
        <ProfileAvatarColorPicker value={profileEditor.avatarColor} onChange={(avatarColor) => setProfileEditor({ ...profileEditor, avatarColor, avatarSrc: null })} />
      </div>

      <div className="grid gap-1.5">
        <label htmlFor={profileNameId} className="text-xs font-semibold">
          내 이름
        </label>
        <Input
          id={profileNameId}
          required
          maxLength={30}
          value={profileEditor.name}
          error={profileError || undefined}
          onChange={(event) => {
            if (profileError) setProfileError('');
            setProfileEditor({ ...profileEditor, name: event.target.value });
          }}
        />
      </div>

      <div className="grid gap-1.5">
        <label htmlFor={profileEmailId} className="text-xs font-semibold">
          이메일
        </label>
        <Input
          id={profileEmailId}
          type="email"
          required
          maxLength={120}
          value={profileEditor.email}
          error={emailError || undefined}
          onChange={(event) => {
            if (emailError) setEmailError('');
            setProfileEditor({ ...profileEditor, email: event.target.value });
          }}
        />
      </div>
    </form>
  ) : null;

  const profileEditFooter = profileEditor ? (
    <>
      <Button type="button" variant="outline" onClick={closeProfileEdit}>
        취소
      </Button>
      <Button type="submit" form={profileFormId}>
        저장
      </Button>
    </>
  ) : null;

  const content = (
    <div className="flex min-w-0 flex-col gap-4">
      <section aria-labelledby={profileSectionId} className="flex min-w-0 flex-col gap-2.5">
        <div className="flex min-w-0 items-center justify-between gap-2 sm:gap-3">
          <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3">
            <ProfileAvatar name={profile.name} src={profile.avatarSrc} color={profile.avatarColor} className="size-10 shrink-0 text-sm" />
            <div className="min-w-0 flex-1">
              <h3 id={profileSectionId} className="truncate text-sm font-bold text-foreground">
                {profile.name}
              </h3>
              <p className="truncate text-xs text-muted-foreground">{profile.email}</p>
            </div>
          </div>
          <Button type="button" size="sm" variant="outline" className="shrink-0 whitespace-nowrap" aria-label="프로필 수정" onClick={openProfileEdit}>
            수정
          </Button>
        </div>
      </section>

      <section className="flex min-w-0 flex-col gap-2 border-t border-border pt-4">
        <div className="grid gap-1">
          <label htmlFor={defaultLedgerSelectId} className="text-xs font-bold text-foreground">
            기본 진입 가계부
          </label>
          <p className="text-[11px] leading-relaxed text-muted-foreground break-keep">로그인하거나 앱을 열 때 처음 보여줄 가계부를 선택해요.</p>
        </div>
        <Select value={defaultEntryLedgerId} onValueChange={setDefaultEntryLedgerId}>
          <SelectTrigger id={defaultLedgerSelectId}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={DEFAULT_ENTRY_LAST_VISITED}>
              <span className="inline-flex items-center gap-2">
                <Clock aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
                <span>마지막으로 본 가계부</span>
              </span>
            </SelectItem>
            {ledgers.map((ledger) => (
              <SelectItem key={ledger.id} value={ledger.id}>
                <span className="inline-flex items-center gap-2">
                  <LedgerIcon iconKey={ledger.iconKey} className="size-3.5 shrink-0 text-primary" />
                  <span>{ledger.name}</span>
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </section>

      <MemberTaxSettings owner={DESIGN_PROFILE_NAME} onAddBusiness={businessSubView.openAdd} onEditBusiness={businessSubView.openEdit} />

      <section aria-label="계정 작업" className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
        <Button type="button" variant="outline" size="sm" onClick={() => void handleLogout()}>
          <LogOut aria-hidden="true" className="size-3.5" />
          <span>로그아웃</span>
        </Button>
        <Button type="button" variant="destructive" size="sm" onClick={() => void handleWithdraw()}>
          <UserX aria-hidden="true" className="size-3.5" />
          <span>회원 탈퇴</span>
        </Button>
      </section>
    </div>
  );

  const activeTitle = businessSubView.editing ? businessSubView.titleContent : profileEditor ? profileEditTitle : '내 정보';
  const activeBody = businessSubView.editing ? businessSubView.bodyContent : profileEditor ? profileEditBody : content;
  const activeFooter = businessSubView.editing ? businessSubView.footerContent : profileEditor ? profileEditFooter : null;

  return (
    <ResponsiveOverlay
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) closeOverlay();
      }}
    >
      <ResponsiveOverlayContent aria-describedby={undefined}>
        <ResponsiveOverlayHeader>
          <ResponsiveOverlayTitle>{activeTitle}</ResponsiveOverlayTitle>
        </ResponsiveOverlayHeader>
        <ResponsiveOverlayBody dialogClassName="max-h-[calc(100dvh-11rem)]">{activeBody}</ResponsiveOverlayBody>
        {activeFooter ? <ResponsiveOverlayFooter sheetClassName="flex-wrap">{activeFooter}</ResponsiveOverlayFooter> : null}
      </ResponsiveOverlayContent>
    </ResponsiveOverlay>
  );
};
