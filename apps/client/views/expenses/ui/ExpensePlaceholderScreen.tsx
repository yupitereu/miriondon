'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { LEDGER_ICON_OPTIONS, type LedgerIconKey, type LedgerSummary } from '@/entities/ledger';
import { apiClient } from '@/shared/api';
import type { ProfileSettingsDto } from '@/shared/types';
import { AppShell, AppShellSpinner } from '@/widgets/app-shell';

const resolveIconKey = (value: string): LedgerIconKey => LEDGER_ICON_OPTIONS.find((item) => item.key === value)?.key ?? 'home';

/** 지출 내역과 하위 경로에서 공통 앱 레이아웃만 표시한다. */
export const ExpensePlaceholderScreen = ({ title }: { title: string }) => {
  const [selectedLedgerId, setSelectedLedgerId] = useState<string | null>(null);
  const profile = useQuery({
    queryKey: ['profile'],
    queryFn: async () => (await apiClient.get<ProfileSettingsDto>('/profile')).data
  });

  const ledgers = profile.data?.ledgers ?? [];
  const activeLedgerId = selectedLedgerId ?? profile.data?.defaultLedgerId ?? ledgers[0]?.id ?? '';
  const shellLedgers: LedgerSummary[] = ledgers.map((ledger) => ({
    id: ledger.id,
    name: ledger.name,
    iconKey: resolveIconKey(ledger.icon),
    role: '구성원'
  }));

  return (
    <AppShell activeNav="expenses" title={title} ledgers={shellLedgers} ledgerId={activeLedgerId} onLedgerChange={setSelectedLedgerId}>
      {profile.isPending ? <AppShellSpinner /> : null}
    </AppShell>
  );
};
