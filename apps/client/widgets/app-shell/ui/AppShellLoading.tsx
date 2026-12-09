'use client';

import { Loader2 } from 'lucide-react';

import type { AppNavKey } from '../model/navigation';

import { AppShell } from './AppShell';

export const AppShellSpinner = () => (
  <div role="status" aria-label="불러오는 중" className="flex min-h-[40dvh] items-center justify-center">
    <Loader2 aria-hidden="true" className="size-6 animate-spin text-muted-foreground" />
  </div>
);

export const AppShellLoading = ({ activeNav, title }: { activeNav: AppNavKey; title: string }) => (
  <AppShell activeNav={activeNav} title={title} profile={null}>
    <AppShellSpinner />
  </AppShell>
);
