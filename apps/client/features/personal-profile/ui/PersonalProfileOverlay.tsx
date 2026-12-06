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
import { Button, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, cn } from '@repo/ui-core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { ArrowLeft, Building2, ImagePlus, LogOut, Plus, X } from 'lucide-react';
import { useId, useRef, useState, type ChangeEvent } from 'react';

import type { LedgerTaxStatus, MemberTaxProfile } from '@/entities/ledger';
import { AUTH_ME_QUERY_KEY, PROFILE_QUERY_KEY, TAX_PROFILE_QUERY_KEY, useCachedLedgerProfile } from '@/features/auth-session';
import { useMemberBusinessSubView } from '@/features/ledger-members';
import { apiClient } from '@/shared/api';
import type { AuthMeResponseDto, OnboardingTaxProfileResponseDto, ProfileSettingsDto } from '@/shared/types';

const colors = ['wine', 'rose', 'coral', 'amber', 'mint', 'teal', 'sky', 'indigo', 'lavender', 'stone', 'white', 'black'] as const;
const parseColor = (value: string): ProfileAvatarColor => colors.find((color) => color === value) ?? 'wine';
type ProfileInput = { name: string; email: string; avatarColor: ProfileAvatarColor; avatarSrc: string | null };
const showSaveError = (error: unknown) => {
  if (axios.isAxiosError(error) && error.response?.status === 401) return;
  void dialog.alert({ title: '저장하지 못했어요', description: '잠시 후 다시 시도해 주세요.' });
};

export const PersonalProfileOverlay = ({
  open,
  onOpenChange,
  user,
  onLogout,
  logoutPending
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  user: AuthMeResponseDto;
  onLogout: () => void;
  logoutPending: boolean;
}) => {
  const queryClient = useQueryClient();
  const settings = useCachedLedgerProfile(open);
  const tax = useQuery({
    queryKey: TAX_PROFILE_QUERY_KEY,
    enabled: open,
    queryFn: async () => (await apiClient.get<OnboardingTaxProfileResponseDto>('/onboarding/tax-profile')).data
  });
  if (!open) return null;
  if (settings.isPending || tax.isPending)
    return (
      <ResponsiveOverlay open={open} onOpenChange={onOpenChange}>
        <ResponsiveOverlayContent aria-describedby={undefined}>
          <ResponsiveOverlayHeader>
            <ResponsiveOverlayTitle>내 정보</ResponsiveOverlayTitle>
          </ResponsiveOverlayHeader>
          <ResponsiveOverlayBody>정보를 불러오는 중이에요.</ResponsiveOverlayBody>
        </ResponsiveOverlayContent>
      </ResponsiveOverlay>
    );
  if (!settings.data || !tax.data)
    return (
      <ResponsiveOverlay open={open} onOpenChange={onOpenChange}>
        <ResponsiveOverlayContent aria-describedby={undefined}>
          <ResponsiveOverlayHeader>
            <ResponsiveOverlayTitle>내 정보</ResponsiveOverlayTitle>
          </ResponsiveOverlayHeader>
          <ResponsiveOverlayBody>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                void settings.refetch();
                void tax.refetch();
              }}
            >
              다시 불러오기
            </Button>
          </ResponsiveOverlayBody>
        </ResponsiveOverlayContent>
      </ResponsiveOverlay>
    );
  return (
    <ProfileContent
      user={user}
      settings={settings.data}
      initialTax={tax.data.profile ?? { businesses: [] }}
      onOpenChange={onOpenChange}
      onLogout={onLogout}
      logoutPending={logoutPending}
      onProfileSaved={(profile) => {
        queryClient.setQueryData<ProfileSettingsDto>(PROFILE_QUERY_KEY, (current) => (current ? { ...current, avatarColor: profile.avatarColor, avatarSrc: profile.avatarSrc } : current));
        queryClient.setQueryData<AuthMeResponseDto>(AUTH_ME_QUERY_KEY, (current) => (current ? { ...current, displayName: profile.name.trim(), email: profile.email } : current));
      }}
      onDefaultSaved={(defaultLedgerId) => {
        queryClient.setQueryData<ProfileSettingsDto>(PROFILE_QUERY_KEY, (current) => (current ? { ...current, defaultLedgerId } : current));
      }}
      onTaxSaved={(profile) => queryClient.setQueryData<OnboardingTaxProfileResponseDto>(TAX_PROFILE_QUERY_KEY, { profile })}
    />
  );
};

const ProfileContent = ({
  user,
  settings,
  initialTax,
  onOpenChange,
  onLogout,
  logoutPending,
  onProfileSaved,
  onDefaultSaved,
  onTaxSaved
}: {
  user: AuthMeResponseDto;
  settings: ProfileSettingsDto;
  initialTax: MemberTaxProfile;
  onOpenChange: (open: boolean) => void;
  onLogout: () => void;
  logoutPending: boolean;
  onProfileSaved: (profile: ProfileInput) => void;
  onDefaultSaved: (defaultLedgerId: string | null) => void;
  onTaxSaved: (profile: MemberTaxProfile) => void;
}) => {
  const [editor, setEditor] = useState<ProfileInput | null>(null);
  const [taxProfile, setTaxProfile] = useState(initialTax);
  const taxRevision = useRef(0);
  const lastSavedTax = useRef(initialTax);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const formId = useId();
  const nameId = useId();
  const emailId = useId();
  const selectId = useId();
  const save = useMutation({
    scope: { id: 'personal-profile-settings' },
    mutationFn: async (body: ProfileInput) => {
      await apiClient.patch('/profile', body, { errorNotice: 'handled' });
    },
    onSuccess: (_data, profile) => onProfileSaved(profile),
    onError: showSaveError
  });
  const defaultSave = useMutation({
    scope: { id: 'personal-default-ledger' },
    mutationFn: async (defaultLedgerId: string | null) => {
      await apiClient.patch('/profile/default-ledger', { defaultLedgerId }, { errorNotice: 'handled' });
    },
    onSuccess: (_data, defaultLedgerId) => onDefaultSaved(defaultLedgerId),
    onError: showSaveError
  });
  const taxSave = useMutation({
    scope: { id: 'personal-tax-settings' },
    mutationFn: async ({ profile }: { profile: MemberTaxProfile; revision: number }) => {
      await apiClient.patch('/profile/tax', profile, { errorNotice: 'handled' });
    },
    onSuccess: (_data, { profile }) => {
      lastSavedTax.current = profile;
      onTaxSaved(profile);
    },
    onError: (_error, { revision }) => {
      if (revision === taxRevision.current) setTaxProfile(lastSavedTax.current);
      showSaveError(_error);
    }
  });
  const updateTax = (next: MemberTaxProfile) => {
    setTaxProfile(next);
    taxSave.mutate({ profile: next, revision: ++taxRevision.current });
  };
  const business = useMemberBusinessSubView({
    variant: 'profile',
    taxProfile,
    onSaveBusiness: (item) =>
      updateTax({
        ...taxProfile,
        taxStatus: item.active && taxProfile.taxStatus === '근로자의 부양가족' ? '해당 없음' : taxProfile.taxStatus,
        businesses: [...taxProfile.businesses.filter((b) => b.id !== item.id), item]
      }),
    onDeleteBusiness: (id) => updateTax({ ...taxProfile, businesses: taxProfile.businesses.filter((item) => item.id !== id) })
  });
  const handleImage = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !editor) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 4 * 1024 * 1024) {
      await dialog.alert({ title: '사진을 확인해 주세요', description: '4MB 이하의 PNG, JPG 또는 WebP 사진을 선택해 주세요.' });
      return;
    }
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 160;
      canvas.height = 160;
      const context = canvas.getContext('2d');
      if (context) {
        const size = Math.min(image.width, image.height);
        context.drawImage(image, (image.width - size) / 2, (image.height - size) / 2, size, size, 0, 0, 160, 160);
        setEditor((prev) => (prev ? { ...prev, avatarSrc: canvas.toDataURL('image/webp', 0.8) } : prev));
      }
      URL.revokeObjectURL(url);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      void dialog.alert({ title: '사진을 불러오지 못했어요' });
    };
    image.src = url;
  };
  const editTitle = (
    <span className="flex items-center gap-1.5">
      <button type="button" aria-label="돌아가기" onClick={() => setEditor(null)} className="-ml-1 inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted">
        <ArrowLeft className="size-4" />
      </button>
      프로필 수정
    </span>
  );
  const activeTitle = business.editing ? business.titleContent : editor ? editTitle : '내 정보';
  return (
    <ResponsiveOverlay open onOpenChange={onOpenChange}>
      <ResponsiveOverlayContent aria-describedby={undefined}>
        <ResponsiveOverlayHeader>
          <ResponsiveOverlayTitle>{activeTitle}</ResponsiveOverlayTitle>
        </ResponsiveOverlayHeader>
        <ResponsiveOverlayBody dialogClassName="max-h-[calc(100dvh-11rem)]">
          {business.editing ? (
            business.bodyContent
          ) : editor ? (
            <form
              id={formId}
              className="grid min-w-0 gap-3"
              onSubmit={(event) => {
                event.preventDefault();
                save.mutate(editor, { onSuccess: () => setEditor(null) });
              }}
            >
              <div className="flex justify-center">
                <div className="relative shrink-0">
                  <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(event) => void handleImage(event)} aria-label="프로필 사진 업로드" />
                  <button
                    type="button"
                    aria-label={editor.avatarSrc ? '프로필 사진 변경' : '프로필 사진 선택'}
                    onClick={() => fileRef.current?.click()}
                    className="relative inline-flex cursor-pointer rounded-full"
                  >
                    <ProfileAvatar name={editor.name} src={editor.avatarSrc} color={editor.avatarColor} className="size-14 text-base" />
                    <span className="absolute -right-0.5 -bottom-0.5 inline-flex size-5 items-center justify-center rounded-full border border-border-strong bg-surface-elevated">
                      <ImagePlus className="size-3" />
                    </span>
                  </button>
                  {editor.avatarSrc && (
                    <button
                      type="button"
                      aria-label="사진 제거"
                      onClick={() => setEditor({ ...editor, avatarSrc: null })}
                      className="absolute -top-0.5 -right-0.5 inline-flex size-5 items-center justify-center rounded-full border bg-surface-elevated"
                    >
                      <X className="size-3" />
                    </button>
                  )}
                </div>
              </div>
              <div className="grid gap-1.5">
                <span className="text-xs font-semibold">프로필 색상</span>
                <ProfileAvatarColorPicker value={editor.avatarColor} onChange={(avatarColor) => setEditor({ ...editor, avatarColor, avatarSrc: null })} />
              </div>
              <div className="grid gap-1.5">
                <label htmlFor={nameId} className="text-xs font-semibold">
                  내 이름
                </label>
                <Input id={nameId} required maxLength={30} value={editor.name} onChange={(event) => setEditor({ ...editor, name: event.target.value })} />
              </div>
              <div className="grid gap-1.5">
                <label htmlFor={emailId} className="text-xs font-semibold">
                  이메일
                </label>
                <Input id={emailId} type="email" required maxLength={120} value={editor.email} onChange={(event) => setEditor({ ...editor, email: event.target.value })} />
              </div>
            </form>
          ) : (
            <div className="flex min-w-0 flex-col gap-4">
              <section className="flex min-w-0 items-center justify-between gap-2">
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                  <ProfileAvatar name={user.displayName ?? ''} src={settings.avatarSrc} color={parseColor(settings.avatarColor)} className="size-10 shrink-0 text-sm" />
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate text-sm font-bold">{user.displayName}</h3>
                    <p className="truncate text-xs text-muted-foreground">{user.email}</p>
                  </div>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setEditor({ name: user.displayName ?? '', email: user.email ?? '', avatarColor: parseColor(settings.avatarColor), avatarSrc: settings.avatarSrc })}
                >
                  수정
                </Button>
              </section>
              <section className="flex flex-col gap-2 border-t border-border pt-4">
                <label htmlFor={selectId} className="text-xs font-bold">
                  기본 진입 가계부
                </label>
                <p className="text-[11px] leading-relaxed text-muted-foreground">로그인하거나 앱을 열 때 처음 보여줄 가계부를 선택해요.</p>
                <Select value={settings.defaultLedgerId ?? 'last'} onValueChange={(value) => defaultSave.mutate(value === 'last' ? null : value)}>
                  <SelectTrigger id={selectId}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="last">마지막으로 본 가계부</SelectItem>
                    {settings.ledgers.map((ledger) => (
                      <SelectItem key={ledger.id} value={ledger.id}>
                        {ledger.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </section>
              <section className="grid gap-3 border-t border-border pt-3">
                <h3 className="text-sm font-bold">세무 기록 설정</h3>
                <div className="grid gap-3.5 rounded-xl border border-border bg-muted/30 p-3.5">
                  <section className="grid gap-2">
                    <h4 className="text-xs font-semibold">근로자 · 부양가족 구분</h4>
                    <div role="radiogroup" aria-label="근로자 · 부양가족 구분" className="grid gap-1.5">
                      {(['해당 없음', '근로자', '근로자의 부양가족'] as LedgerTaxStatus[])
                        .filter((item) => item !== '근로자의 부양가족' || !taxProfile.businesses.some((b) => b.active))
                        .map((item) => (
                          <button
                            type="button"
                            key={item}
                            role="radio"
                            aria-checked={taxProfile.taxStatus === item}
                            onClick={() => {
                              if (taxProfile.taxStatus !== item) updateTax({ ...taxProfile, taxStatus: item });
                            }}
                            className={cn(
                              'flex items-center gap-2.5 rounded-lg border px-3 py-2 text-left text-sm',
                              taxProfile.taxStatus === item ? 'border-primary bg-primary-tint/45' : 'border-border bg-card'
                            )}
                          >
                            <span
                              className={cn(
                                'inline-flex size-4 items-center justify-center rounded-full border',
                                taxProfile.taxStatus === item ? 'border-primary bg-primary' : 'border-border-strong bg-background'
                              )}
                            >
                              {taxProfile.taxStatus === item && <span className="size-1.5 rounded-full bg-primary-foreground" />}
                            </span>
                            {item}
                          </button>
                        ))}
                    </div>
                  </section>
                  <section className="grid gap-2.5 border-t border-border pt-3.5">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-semibold">개인사업자</h4>
                      <Button type="button" size="sm" variant="outline" onClick={business.openAdd}>
                        <Plus className="size-4" /> 사업자 정보 추가
                      </Button>
                    </div>
                    {taxProfile.businesses.length ? (
                      <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
                        {taxProfile.businesses.map((item) => (
                          <li key={item.id} className="flex items-center justify-between gap-2 px-3 py-2.5">
                            <div className="flex min-w-0 flex-col">
                              <span className="text-sm font-medium">
                                {item.name}
                                {!item.active && ' · 사용 중지'}
                              </span>
                              <span className="text-xs text-muted-foreground">{item.vatType ? `${item.vatType}${item.businessNumber ? ` · ${item.businessNumber}` : ''}` : item.businessNumber}</span>
                            </div>
                            <Button type="button" size="sm" variant="ghost" onClick={() => business.openEdit(item)}>
                              수정
                            </Button>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <div className="flex items-center justify-center gap-2 rounded-lg border border-dashed border-border-strong bg-background/70 px-3 py-3">
                        <Building2 className="size-4 text-primary" />
                        <span className="text-xs text-muted-foreground">등록된 사업자가 없어요</span>
                      </div>
                    )}
                  </section>
                </div>
              </section>
              <section aria-label="계정 작업" className="border-t border-border pt-4">
                <Button type="button" variant="outline" size="sm" disabled={logoutPending} onClick={onLogout}>
                  <LogOut className="size-3.5" />
                  로그아웃
                </Button>
              </section>
            </div>
          )}
        </ResponsiveOverlayBody>
        {business.editing ? (
          <ResponsiveOverlayFooter>{business.footerContent}</ResponsiveOverlayFooter>
        ) : editor ? (
          <ResponsiveOverlayFooter>
            <Button type="button" variant="outline" onClick={() => setEditor(null)}>
              취소
            </Button>
            <Button type="submit" form={formId} disabled={save.isPending}>
              저장
            </Button>
          </ResponsiveOverlayFooter>
        ) : null}
      </ResponsiveOverlayContent>
    </ResponsiveOverlay>
  );
};
