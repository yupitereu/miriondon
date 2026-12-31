'use client';

import { PROFILE_AVATAR_COLORS } from '@repo/ui-composition';
import { Loader2 } from 'lucide-react';

import type { AppNavKey } from '../model/navigation';

import { AppShell } from './AppShell';

import { apiAssetUrl } from '@/shared/api';
import type { ProfileHint } from '@/shared/lib';

export const AppShellSpinner = () => (
  <div role="status" aria-label="불러오는 중" className="flex min-h-[40dvh] items-center justify-center">
    <Loader2 aria-hidden="true" className="size-6 animate-spin text-muted-foreground" />
  </div>
);

export const AppShellLoading = ({ activeNav, title, profileHint }: { activeNav: AppNavKey; title: string; profileHint?: ProfileHint }) => {
  const avatarSrc = profileHint?.avatarSrc ? apiAssetUrl(profileHint.avatarSrc) : undefined;
  const avatarColor = PROFILE_AVATAR_COLORS.find(({ id }) => id === profileHint?.avatarColor)?.id;
  const profile = profileHint?.name && profileHint.email !== undefined ? { name: profileHint.name, email: profileHint.email, avatarSrc, avatarColor, avatarPriority: true } : null;

  return (
    <AppShell activeNav={activeNav} title={title} profile={profile} disableConfirmationAutoOpen>
      <AppShellSpinner />
    </AppShell>
  );
};
