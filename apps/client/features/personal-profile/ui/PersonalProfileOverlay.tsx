'use client';

import {
  ProfileSummary,
  ResponsiveOverlay,
  ResponsiveOverlayBody,
  ResponsiveOverlayContent,
  ResponsiveOverlayFooter,
  ResponsiveOverlayHeader,
  ResponsiveOverlayTitle,
  dialog
} from '@repo/ui-composition';
import { Button, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, cn } from '@repo/ui-core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { Building2, LogOut, Plus } from 'lucide-react';
import { useId, useRef, useState } from 'react';

import { parseProfileAvatarColor, useProfileEditorSubView } from './useProfileEditorSubView';

import type { LedgerTaxStatus, MemberTaxProfile } from '@/entities/ledger';
import { PROFILE_QUERY_KEY, TAX_PROFILE_QUERY_KEY, useCachedLedgerProfile } from '@/features/auth-session';
import { useMemberBusinessSubView } from '@/features/ledger-members';
import { apiClient } from '@/shared/api';
import type { AuthMeResponseDto, OnboardingTaxProfileResponseDto, ProfileSettingsDto } from '@/shared/types';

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
  onDefaultSaved,
  onTaxSaved
}: {
  user: AuthMeResponseDto;
  settings: ProfileSettingsDto;
  initialTax: MemberTaxProfile;
  onOpenChange: (open: boolean) => void;
  onLogout: () => void;
  logoutPending: boolean;
  onDefaultSaved: (defaultLedgerId: string | null) => void;
  onTaxSaved: (profile: MemberTaxProfile) => void;
}) => {
  const [taxProfile, setTaxProfile] = useState(initialTax);
  const taxRevision = useRef(0);
  const lastSavedTax = useRef(initialTax);
  const selectId = useId();
  const profileEditor = useProfileEditorSubView();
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
  const activeTitle = business.editing ? business.titleContent : profileEditor.editing ? profileEditor.titleContent : '내 정보';
  return (
    <ResponsiveOverlay open onOpenChange={onOpenChange}>
      <ResponsiveOverlayContent aria-describedby={undefined}>
        <ResponsiveOverlayHeader>
          <ResponsiveOverlayTitle>{activeTitle}</ResponsiveOverlayTitle>
        </ResponsiveOverlayHeader>
        <ResponsiveOverlayBody dialogClassName="max-h-[calc(100dvh-11rem)]">
          {business.editing ? (
            business.bodyContent
          ) : profileEditor.editing ? (
            profileEditor.bodyContent
          ) : (
            <div className="flex min-w-0 flex-col gap-4">
              <section>
                <ProfileSummary
                  name={user.displayName ?? ''}
                  subtitle={user.email}
                  avatarSrc={settings.avatarSrc}
                  avatarColor={parseProfileAvatarColor(settings.avatarColor)}
                  action={
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        profileEditor.openEdit({ name: user.displayName ?? '', email: user.email ?? '', avatarColor: parseProfileAvatarColor(settings.avatarColor), avatarSrc: settings.avatarSrc })
                      }
                    >
                      수정
                    </Button>
                  }
                />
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
        ) : profileEditor.editing ? (
          <ResponsiveOverlayFooter>{profileEditor.footerContent}</ResponsiveOverlayFooter>
        ) : null}
      </ResponsiveOverlayContent>
    </ResponsiveOverlay>
  );
};
