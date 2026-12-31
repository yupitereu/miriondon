'use client';

import { PROFILE_AVATAR_COLORS, ProfileAvatar, dialog, type ProfileAvatarColor } from '@repo/ui-composition';
import { Button } from '@repo/ui-core';
import axios from 'axios';
import Link from 'next/link';
import { useEffect, useState } from 'react';

import { useLedgerProfile, useLogout, useSession } from '@/features/auth-session';
import { PersonalProfileOverlay } from '@/features/personal-profile';
import { apiAssetUrl } from '@/shared/api';
import { trackEvent, type ProfileHint } from '@/shared/lib';
import { BrandSymbol, BrandWordmark } from '@/shared/ui';

const NAV_ITEMS = [
  { href: '#demo', label: '꿀이 체험' },
  { href: '#funds', label: '카드값 관리' },
  { href: '#cards', label: '실적·혜택' },
  { href: '#family', label: '가족 가계부' },
  { href: '#install', label: '앱 설치' },
  { href: '#faq', label: '이용 안내' }
];

export const LandingHeader = ({ hasSessionHint = true, profileHint }: { hasSessionHint?: boolean; profileHint?: ProfileHint }) => {
  const [profileOpen, setProfileOpen] = useState(false);
  const session = useSession({ enabled: hasSessionHint });
  const profile = useLedgerProfile(session.isSuccess && !session.isFetching);
  const initialAvatarSrc = profileHint?.avatarSrc ? apiAssetUrl(profileHint.avatarSrc) : undefined;
  const cachedAvatarColor = PROFILE_AVATAR_COLORS.find(({ id }) => id === profileHint?.avatarColor)?.id;
  const hasAvatarImageHint = profileHint?.hasAvatarImage ?? Boolean(initialAvatarSrc);
  const showCachedProfile = hasSessionHint && session.isFetching && Boolean(profileHint?.name && profileHint.email !== undefined);
  useEffect(() => {
    if (axios.isAxiosError(session.error) && (session.error.response?.status ?? 0) >= 500) {
      void dialog.alert({ title: '로그인 상태를 확인하지 못했어요', description: '잠시 후 다시 시도해 주세요.' });
    }
  }, [session.error]);
  const { logout, confirmAndLogout } = useLogout({
    onSuccess: () => setProfileOpen(false)
  });
  return (
    <header className="sticky top-0 z-30 border-b border-border/60 bg-background/80 backdrop-blur-lg">
      <div className="mx-auto flex h-14 w-full max-w-[1168px] items-center justify-between gap-1 px-2 sm:gap-3 sm:px-6 sm:h-16">
        <Link href="/" className="flex shrink-0 items-center gap-2">
          <BrandSymbol className="size-7 shrink-0 sm:size-8" />
          <BrandWordmark size="sm" className="text-lg sm:text-xl" />
        </Link>

        <nav aria-label="랜딩 섹션 이동" className="hidden items-center gap-6 text-base font-semibold text-muted-foreground lg:flex">
          {NAV_ITEMS.map((item) => (
            <a key={item.href} href={item.href} className="transition-colors hover:text-foreground">
              {item.label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-1 sm:gap-2">
          <Button asChild variant="ghost" size="sm" className="hidden xl:inline-flex">
            <Link href="/guides">기능 가이드</Link>
          </Button>

          {session.isSuccess && !logout.isSuccess ? (
            <>
              <button
                type="button"
                aria-label="내 정보"
                onClick={() => setProfileOpen(true)}
                className={`inline-flex size-11 cursor-pointer items-center justify-center rounded-full ${hasAvatarImageHint && !profile.data ? '' : 'hover:bg-accent'} focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary`}
              >
                {profile.data || initialAvatarSrc || cachedAvatarColor ? (
                  <ProfileAvatar
                    name={session.data.displayName ?? ''}
                    src={profile.data ? apiAssetUrl(profile.data.avatarSrc) : initialAvatarSrc}
                    color={(profile.data?.avatarColor as ProfileAvatarColor | undefined) ?? cachedAvatarColor}
                    fetchPriority="high"
                    className="size-9 text-sm"
                  />
                ) : !hasAvatarImageHint ? (
                  <span aria-hidden="true" className="size-9 rounded-full bg-muted" />
                ) : null}
              </button>
              <PersonalProfileOverlay open={profileOpen} onOpenChange={setProfileOpen} user={session.data} onLogout={() => void confirmAndLogout()} logoutPending={logout.isPending} />
            </>
          ) : showCachedProfile ? (
            <button type="button" aria-label="내 정보 불러오는 중" disabled className="inline-flex size-11 items-center justify-center rounded-full">
              {initialAvatarSrc || cachedAvatarColor ? (
                <ProfileAvatar name={profileHint?.name ?? ''} src={initialAvatarSrc} color={cachedAvatarColor} fetchPriority="high" className="size-9 text-sm" />
              ) : (
                <span aria-hidden="true" className="size-9 rounded-full bg-muted" />
              )}
            </button>
          ) : hasSessionHint && session.isFetching ? (
            <span aria-hidden="true" className="size-11" />
          ) : (
            <Button asChild variant="ghost" size="sm">
              <Link href="/auth" onClick={() => trackEvent('cta_click', { location: 'header_login', destination: '/auth' })}>
                로그인
              </Link>
            </Button>
          )}
        </div>
      </div>
    </header>
  );
};
