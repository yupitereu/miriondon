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
import { Badge, Button, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, cn } from '@repo/ui-core';
import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import axios from 'axios';
import { ChevronRight, Loader2, LogOut, Monitor, Moon, Sun } from 'lucide-react';
import Link from 'next/link';
import { Component, Suspense, useId, useRef, useState, type ReactNode } from 'react';

import { parseProfileAvatarColor, useProfileEditorSubView } from './useProfileEditorSubView';

import type { MemberTaxProfile } from '@/entities/ledger';
import { PROFILE_QUERY_KEY, TAX_PROFILE_QUERY_KEY, useCachedLedgerProfile, useWithdrawAccount } from '@/features/auth-session';
import { useMemberBusinessSubView } from '@/features/ledger-members';
import { apiAssetUrl, apiClient } from '@/shared/api';
import { THEME_OPTIONS, applyThemeMode, readThemeMode, type ThemeMode } from '@/shared/lib';
import type { AuthMeResponseDto, OnboardingTaxProfileResponseDto, ProfileSettingsDto } from '@/shared/types';

const PASS_PLAN_LABELS: Record<string, string> = { basic: '베이직', plus: '플러스', family: '패밀리' };

const formatPassExpiry = (iso: string) =>
  new Date(iso).toLocaleDateString('ko-KR', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  });

const showSaveError = (error: unknown) => {
  if (axios.isAxiosError(error) && error.response?.status === 401) return;
  void dialog.alert({ title: '저장하지 못했어요', description: '잠시 후 다시 시도해 주세요.' });
};

// 프로필에서 선택하거나 꿀이에서 확인한 기본 가계부는 같은 저장 순서와 프로필 캐시를 사용한다.
export const useDefaultLedgerSave = () => {
  const queryClient = useQueryClient();
  return useMutation({
    scope: { id: 'personal-default-ledger' },
    mutationFn: async (defaultLedgerId: string | null) => {
      await apiClient.patch('/profile/default-ledger', { defaultLedgerId }, { errorNotice: 'handled' });
    },
    onSuccess: (_data, defaultLedgerId) => {
      queryClient.setQueryData<ProfileSettingsDto>(PROFILE_QUERY_KEY, (current) => (current ? { ...current, defaultLedgerId } : current));
    },
    onError: showSaveError
  });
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
  const [hasOpened, setHasOpened] = useState(open);
  if (open && !hasOpened) setHasOpened(true);
  const settings = useCachedLedgerProfile(open);
  const tax = useQuery({
    queryKey: TAX_PROFILE_QUERY_KEY,
    enabled: open,
    queryFn: async () => (await apiClient.get<OnboardingTaxProfileResponseDto>('/profile/tax')).data
  });
  if (!open && !hasOpened) return null;
  if (settings.isPending)
    return (
      <ResponsiveOverlay open={open} onOpenChange={onOpenChange}>
        <ResponsiveOverlayContent aria-describedby={undefined}>
          <ResponsiveOverlayHeader>
            <ResponsiveOverlayTitle>내 정보</ResponsiveOverlayTitle>
          </ResponsiveOverlayHeader>
          <ResponsiveOverlayBody>
            <div className="flex min-h-56 items-center justify-center" role="status" aria-label="내 정보 불러오는 중">
              <Loader2 className="size-6 animate-spin text-muted-foreground" />
            </div>
          </ResponsiveOverlayBody>
        </ResponsiveOverlayContent>
      </ResponsiveOverlay>
    );
  if (!settings.data)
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
      open={open}
      user={user}
      settings={settings.data}
      initialTax={tax.data?.profile ?? undefined}
      taxError={tax.isError && !tax.data}
      onRetryTax={() => void tax.refetch()}
      onOpenChange={onOpenChange}
      onLogout={onLogout}
      logoutPending={logoutPending}
      onTaxSaved={(profile) => {
        queryClient.setQueryData<OnboardingTaxProfileResponseDto>(TAX_PROFILE_QUERY_KEY, { profile });
        void queryClient.invalidateQueries({ queryKey: ['ledger-settings'] });
        void queryClient.invalidateQueries({
          predicate: (query) => Array.isArray(query.queryKey) && query.queryKey[0] === 'ledgers' && (query.queryKey[2] === 'expenses' || query.queryKey[2] === 'incomes')
        });
      }}
    />
  );
};

const ProfileContent = ({
  open,
  user,
  settings,
  initialTax,
  taxError,
  onRetryTax,
  onOpenChange,
  onLogout,
  logoutPending,
  onTaxSaved
}: {
  open: boolean;
  user: AuthMeResponseDto;
  settings: ProfileSettingsDto;
  initialTax?: MemberTaxProfile;
  taxError: boolean;
  onRetryTax: () => void;
  onOpenChange: (open: boolean) => void;
  onLogout: () => void;
  logoutPending: boolean;
  onTaxSaved: (profile: MemberTaxProfile) => void;
}) => {
  const [taxProfileOverride, setTaxProfileOverride] = useState<MemberTaxProfile | null>(null);
  const taxProfile = taxProfileOverride ?? initialTax ?? { businesses: [] };
  const taxRevision = useRef(0);
  const lastSavedTax = useRef<MemberTaxProfile>(initialTax ?? { businesses: [] });
  const [taxBoundaryKey, setTaxBoundaryKey] = useState(0);
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => readThemeMode());
  const selectId = useId();
  const profileEditor = useProfileEditorSubView();
  const { withdraw, confirmAndWithdraw } = useWithdrawAccount({ onSuccess: () => onOpenChange(false) });
  const defaultSave = useDefaultLedgerSave();
  const taxSave = useMutation({
    scope: { id: 'personal-tax-settings' },
    mutationFn: async ({ profile }: { profile: MemberTaxProfile; revision: number }) => {
      await apiClient.patch('/profile/tax', profile, { errorNotice: 'handled' });
    },
    onSuccess: (_data, { profile }) => {
      lastSavedTax.current = profile;
      setTaxProfileOverride(profile);
      onTaxSaved(profile);
    },
    onError: (_error, { revision }) => {
      if (revision === taxRevision.current) setTaxProfileOverride(lastSavedTax.current);
      showSaveError(_error);
    }
  });
  const updateTax = (next: MemberTaxProfile) => {
    if (JSON.stringify(next) === JSON.stringify(taxProfile)) return;
    if (taxProfileOverride === null) lastSavedTax.current = taxProfile;
    setTaxProfileOverride(next);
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
  const availablePasses = (settings.passes ?? []).filter((pass) => pass.status === 'available');
  const activeTitle = business.editing ? business.titleContent : profileEditor.editing ? profileEditor.titleContent : '내 정보';
  return (
    <ResponsiveOverlay open={open} onOpenChange={onOpenChange}>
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
                  avatarSrc={apiAssetUrl(settings.avatarSrc)}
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
              <section className="grid gap-1.5 border-t border-border pt-4" aria-label="화면 테마">
                <span className="text-xs font-bold text-foreground">화면 테마</span>
                <div role="group" aria-label="화면 테마 선택" className="grid grid-cols-3 gap-1.5 rounded-lg border border-border bg-muted/40 p-1">
                  {THEME_OPTIONS.map((option) => {
                    const active = themeMode === option.value;
                    const Icon = option.value === 'system' ? Monitor : option.value === 'light' ? Sun : Moon;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          setThemeMode(option.value);
                          applyThemeMode(option.value);
                        }}
                        className={cn(
                          'inline-flex min-h-9 cursor-pointer items-center justify-center gap-1.5 rounded-md px-2 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
                          active ? 'bg-card text-primary shadow-xs ring-1 ring-border' : 'text-muted-foreground hover:text-foreground'
                        )}
                      >
                        <Icon aria-hidden="true" className="size-3.5 shrink-0" />
                        <span>{option.label}</span>
                      </button>
                    );
                  })}
                </div>
              </section>
              {taxError ? (
                <TaxProfileSectionFallback onRetry={onRetryTax} />
              ) : (
                <Suspense fallback={<TaxProfileSectionFallback />}>
                  <TaxProfileErrorBoundary
                    key={taxBoundaryKey}
                    onRetry={() => {
                      setTaxBoundaryKey((current) => current + 1);
                      onRetryTax();
                    }}
                  >
                    <TaxSettingsContent
                      taxProfile={taxProfile}
                      onTaxStatusChange={(status) => {
                        const nextStatus = status === 'none' ? '해당 없음' : status === 'worker' ? '근로자' : '근로자의 부양가족';
                        if (nextStatus !== taxProfile.taxStatus) updateTax({ ...taxProfile, taxStatus: nextStatus });
                      }}
                      onIsFreelancerChange={(isFreelancer) => {
                        updateTax({ ...taxProfile, taxStatus: taxProfile.taxStatus ?? '해당 없음', isFreelancer });
                      }}
                      onAddBusiness={business.openAdd}
                      onEditBusiness={business.openEdit}
                    />
                  </TaxProfileErrorBoundary>
                </Suspense>
              )}
              {availablePasses.length > 0 ? (
                <section className="flex flex-col gap-2 border-t border-border pt-4" aria-label="보유 이용권">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-bold">보유 이용권</h3>
                    <Button asChild type="button" variant="outline" size="sm" className="h-7 gap-0.5 px-2.5 text-xs">
                      <Link href="/settings/plan">
                        <span>사용하러 가기</span>
                        <ChevronRight aria-hidden="true" className="size-3.5" />
                      </Link>
                    </Button>
                  </div>
                  <ul className="flex flex-col gap-2">
                    {availablePasses.map((pass) => (
                      <li key={pass.id} className="flex items-start justify-between gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2.5">
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-foreground">{pass.name}</p>
                          <p className="mt-0.5 text-[11px] text-muted-foreground">
                            {PASS_PLAN_LABELS[pass.targetPlan] ?? pass.targetPlan} {pass.durationMonths}개월
                            {pass.expiresAt ? ` · ${formatPassExpiry(pass.expiresAt)} 전까지` : ''}
                          </p>
                        </div>
                        <Badge variant="positive" size="sm" className="shrink-0">
                          사용 가능
                        </Badge>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
              <div className="flex justify-start border-t border-border pt-3">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-8 px-2 text-muted-foreground hover:text-foreground"
                  disabled={logoutPending || withdraw.isPending}
                  onClick={onLogout}
                >
                  <LogOut className="size-3.5" />
                  로그아웃
                </Button>
              </div>
            </div>
          )}
        </ResponsiveOverlayBody>
        {business.editing ? (
          <ResponsiveOverlayFooter>{business.footerContent}</ResponsiveOverlayFooter>
        ) : profileEditor.editing ? (
          <ResponsiveOverlayFooter>
            <button
              type="button"
              className="mr-auto cursor-pointer px-1 text-xs font-medium text-muted-foreground underline-offset-4 transition-colors hover:text-destructive hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30 disabled:pointer-events-none disabled:opacity-50"
              disabled={logoutPending || withdraw.isPending}
              onClick={() => void confirmAndWithdraw()}
            >
              {withdraw.isPending ? '탈퇴 중…' : '회원 탈퇴'}
            </button>
            {profileEditor.footerContent}
          </ResponsiveOverlayFooter>
        ) : null}
      </ResponsiveOverlayContent>
    </ResponsiveOverlay>
  );
};

class TaxProfileErrorBoundary extends Component<{ children: ReactNode; onRetry: () => void }, { hasError: boolean }> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) return <TaxProfileSectionFallback onRetry={this.props.onRetry} />;

    return this.props.children;
  }
}

/** 조회 결과가 준비될 때까지 세무 설정 영역만 대기시킨다. */
const TaxSettingsContent = ({
  taxProfile,
  onTaxStatusChange,
  onIsFreelancerChange,
  onAddBusiness,
  onEditBusiness
}: {
  taxProfile: MemberTaxProfile;
  onTaxStatusChange: (status: 'none' | 'worker' | 'dependent') => void;
  onIsFreelancerChange: (isFreelancer: boolean) => void;
  onAddBusiness: () => void;
  onEditBusiness: (business: MemberTaxProfile['businesses'][number]) => void;
}) => {
  const { data } = useSuspenseQuery({
    queryKey: TAX_PROFILE_QUERY_KEY,
    queryFn: async () => (await apiClient.get<OnboardingTaxProfileResponseDto>('/profile/tax')).data
  });
  const profile = data.profile ?? taxProfile;

  return (
    <MemberTaxSettingsPanel
      taxStatus={profile.taxStatus === '해당 없음' ? 'none' : profile.taxStatus === '근로자' ? 'worker' : profile.taxStatus === '근로자의 부양가족' ? 'dependent' : undefined}
      isFreelancer={profile.isFreelancer ?? taxProfile.isFreelancer}
      businesses={taxProfile.businesses}
      onTaxStatusChange={onTaxStatusChange}
      onIsFreelancerChange={onIsFreelancerChange}
      onAddBusiness={onAddBusiness}
      onEditBusiness={onEditBusiness}
    />
  );
};

/** 세무정보 제목과 패널 크기를 유지한 채 내부 콘텐츠 상태만 표시한다. */
const TaxProfileSectionFallback = ({ onRetry }: { onRetry?: () => void }) => (
  <section className="grid min-w-0 gap-3 border-t border-border pt-3">
    <h3 className="text-sm font-bold text-foreground">세무 기록 설정</h3>
    <div className="flex min-h-56 items-center justify-center rounded-xl border border-border bg-muted/30 p-3.5">
      {onRetry ? (
        <div className="flex flex-col items-center gap-3">
          <p className="text-sm text-muted-foreground">세무 정보를 불러오지 못했어요.</p>
          <Button type="button" variant="outline" size="sm" onClick={onRetry}>
            다시 불러오기
          </Button>
        </div>
      ) : (
        <div className="flex min-h-48 items-center justify-center" role="status" aria-label="세무 정보 불러오는 중">
          <Loader2 className="size-6 animate-spin text-muted-foreground" />
        </div>
      )}
    </div>
  </section>
);
