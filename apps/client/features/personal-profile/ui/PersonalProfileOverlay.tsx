'use client';

import {
  ProfileSummary,
  MemberTaxSettingsPanel,
  ResponsiveOverlay,
  ResponsiveOverlayBody,
  ResponsiveOverlayContent,
  ResponsiveOverlayFooter,
  ResponsiveOverlayHeader,
  ResponsiveOverlayTitle,
  dialog
} from '@repo/ui-composition';
import { Button, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@repo/ui-core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { LogOut } from 'lucide-react';
import { useId, useRef, useState } from 'react';

import { parseProfileAvatarColor, useProfileEditorSubView } from './useProfileEditorSubView';

import type { MemberTaxProfile } from '@/entities/ledger';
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
    if (JSON.stringify(next) === JSON.stringify(taxProfile)) return;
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
      <ResponsiveOverlayContent aria-describedby={undefined} preventOutsideDismiss={business.editing || profileEditor.editing}>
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
                <Select
                  value={settings.defaultLedgerId ?? 'last'}
                  onValueChange={(value) => {
                    const nextLedgerId = value === 'last' ? null : value;
                    if (nextLedgerId !== settings.defaultLedgerId) defaultSave.mutate(nextLedgerId);
                  }}
                >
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
              <MemberTaxSettingsPanel
                taxStatus={taxProfile.taxStatus === '해당 없음' ? 'none' : taxProfile.taxStatus === '근로자' ? 'worker' : taxProfile.taxStatus === '근로자의 부양가족' ? 'dependent' : undefined}
                businesses={taxProfile.businesses}
                onTaxStatusChange={(status) => {
                  const nextStatus = status === 'none' ? '해당 없음' : status === 'worker' ? '근로자' : '근로자의 부양가족';
                  if (nextStatus !== taxProfile.taxStatus) updateTax({ ...taxProfile, taxStatus: nextStatus });
                }}
                onAddBusiness={business.openAdd}
                onEditBusiness={business.openEdit}
              />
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
