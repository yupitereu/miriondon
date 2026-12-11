'use client';

import { dialog } from '@repo/ui-composition';
import { Button, Card, CardContent } from '@repo/ui-core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { applyAssetStatesToOverview, fetchAssetsOverview, patchAssetBalance } from '../model/assets-data';

import { type AssetBalanceEditSubmitPayload } from './AssetsDialogs';
import { AssetsView } from './AssetsView';

import { assetStatesQueryKey, assetsOverviewQueryKey, updateAssetState, useAssetStates } from '@/entities/asset';
import { LEDGER_ICON_OPTIONS, useLedgerMemberProfiles, type LedgerIconKey, type LedgerSummary } from '@/entities/ledger';
import { apiClient } from '@/shared/api';
import type { ProfileSettingsDto } from '@/shared/types';
import { AppShell, AppShellSpinner } from '@/widgets/app-shell';

const resolveIconKey = (value: string): LedgerIconKey => LEDGER_ICON_OPTIONS.find((item) => item.key === value)?.key ?? 'home';

export const AssetsScreen = () => {
  const router = useRouter();
  const queryClient = useQueryClient();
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
  const memberProfiles = useLedgerMemberProfiles(activeLedgerId);

  const assetsQuery = useQuery({
    queryKey: assetsOverviewQueryKey(activeLedgerId),
    enabled: Boolean(activeLedgerId),
    queryFn: () => fetchAssetsOverview(activeLedgerId)
  });
  const assetStates = useAssetStates(activeLedgerId);

  const saveBalanceMutation = useMutation({
    mutationFn: ({ ledgerId, assetId, ...payload }: AssetBalanceEditSubmitPayload & { ledgerId: string }) => patchAssetBalance(ledgerId, assetId, payload),
    onSuccess: async ({ id, version, balance, quantity, quantityUnit }, { ledgerId }) => {
      await updateAssetState(queryClient, ledgerId, { id, version, balance, quantity, quantityUnit });
    },
    onError: (error, { ledgerId }) => {
      if (axios.isAxiosError(error) && error.response?.status === 401) return;
      if (axios.isAxiosError(error) && error.response?.status === 409) {
        void dialog.alert({ title: '자산 정보가 변경되었어요', description: '수정 창을 닫고 최신 잔액을 확인한 뒤 다시 시도해 주세요.' });
        void queryClient.invalidateQueries({ queryKey: assetStatesQueryKey(ledgerId) });
        return;
      }
      void dialog.alert({ title: '잔액을 저장하지 못했어요', description: '잠시 후 다시 시도해 주세요.' });
    }
  });

  if (profile.isPending || (Boolean(activeLedgerId) && (assetsQuery.isPending || assetStates.isPending || memberProfiles.isPending))) {
    return (
      <AppShell activeNav="assets" title="자산 현황" ledgers={shellLedgers} ledgerId={activeLedgerId} onLedgerChange={setSelectedLedgerId}>
        <AppShellSpinner />
      </AppShell>
    );
  }

  if (profile.isError || (Boolean(activeLedgerId) && (assetsQuery.isError || assetStates.isError || memberProfiles.isError))) {
    return (
      <AppShell activeNav="assets" title="자산 현황" ledgers={shellLedgers} ledgerId={activeLedgerId} onLedgerChange={setSelectedLedgerId}>
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-8 text-center">
            <p className="text-sm text-muted-foreground">자산 현황을 불러오지 못했어요.</p>
            <Button
              variant="outline"
              onClick={() => {
                if (profile.isError) void profile.refetch();
                else {
                  if (assetsQuery.isError) void assetsQuery.refetch();
                  if (assetStates.isError) void assetStates.refetch();
                  if (memberProfiles.isError) void memberProfiles.refetch();
                }
              }}
            >
              다시 불러오기
            </Button>
          </CardContent>
        </Card>
      </AppShell>
    );
  }

  if (!activeLedgerId || !assetsQuery.data || !assetStates.data || !memberProfiles.data) {
    return (
      <AppShell activeNav="assets" title="자산 현황" ledgers={[]} ledgerId="">
        <Card>
          <CardContent className="py-8 text-center text-sm text-muted-foreground">가계부를 먼저 만들어 주세요.</CardContent>
        </Card>
      </AppShell>
    );
  }

  return (
    <AssetsView
      data={applyAssetStatesToOverview(assetsQuery.data, assetStates.data)}
      memberProfiles={memberProfiles.data.profiles}
      ledgers={shellLedgers}
      activeLedgerId={activeLedgerId}
      onLedgerChange={setSelectedLedgerId}
      isSavingBalance={saveBalanceMutation.isPending}
      onSaveBalance={(payload, onDone) => {
        saveBalanceMutation.mutate(
          { ...payload, ledgerId: activeLedgerId },
          {
            onSuccess: () => {
              onDone();
            }
          }
        );
      }}
      onOpenAssetSettings={() => router.push('/settings/assets')}
    />
  );
};
