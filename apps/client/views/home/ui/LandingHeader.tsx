'use client';

import { ProfileAvatar, dialog, type ProfileAvatarColor } from '@repo/ui-composition';
import { Button } from '@repo/ui-core';
import axios from 'axios';
import Link from 'next/link';
import { useEffect, useState } from 'react';

import { useLedgerProfile, useLogout, useSession } from '@/features/auth-session';
import { PersonalProfileOverlay } from '@/features/personal-profile';
import { BrandSymbol, BrandWordmark } from '@/shared/ui';

const NAV_ITEMS = [
  { href: '#features', label: '핵심 기능' },
  { href: '#how-to-start', label: '시작 방법' },
  { href: '#security', label: '보안' },
  { href: '#faq', label: '자주 묻는 질문' }
];

export const LandingHeader = () => {
  const [profileOpen, setProfileOpen] = useState(false);
  const session = useSession();
  const profile = useLedgerProfile(session.isSuccess && !session.isFetching);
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
      <div className="mx-auto flex h-14 w-full max-w-5xl items-center justify-between gap-3 px-4 sm:h-16 sm:px-6">
        <Link href="/" className="flex shrink-0 items-center gap-2">
          <BrandSymbol className="size-7 shrink-0 sm:size-8" />
          <BrandWordmark size="sm" className="text-lg sm:text-xl" />
        </Link>

        <nav aria-label="랜딩 섹션 이동" className="hidden items-center gap-7 text-sm font-medium text-muted-foreground md:flex">
          {NAV_ITEMS.map((item) => (
            <a key={item.href} href={item.href} className="transition-colors hover:text-foreground">
              {item.label}
            </a>
          ))}
        </nav>

        {session.isSuccess && !logout.isSuccess ? (
          <>
            <button
              type="button"
              aria-label="내 정보"
              onClick={() => setProfileOpen(true)}
              className="inline-flex size-11 cursor-pointer items-center justify-center rounded-full hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <ProfileAvatar name={session.data.displayName ?? ''} src={profile.data?.avatarSrc} color={profile.data?.avatarColor as ProfileAvatarColor | undefined} className="size-9 text-sm" />
            </button>
            <PersonalProfileOverlay open={profileOpen} onOpenChange={setProfileOpen} user={session.data} onLogout={() => void confirmAndLogout()} logoutPending={logout.isPending} />
          </>
        ) : session.isFetching ? (
          <Button type="button" variant="ghost" size="sm" disabled>
            로그인
          </Button>
        ) : (
          <Button asChild variant="ghost" size="sm">
            <Link href="/auth">로그인</Link>
          </Button>
        )}
      </div>
    </header>
  );
};
