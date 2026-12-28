'use client';

import { dialog, toast } from '@repo/ui-composition';
import { Badge, Button, Checkbox } from '@repo/ui-core';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { useState } from 'react';

import { type AssetDeactivationBlockInfo } from '../model/types';

import { ASSET_GROUPS, ASSET_SUBTYPES } from './AssetCardSettings';
import { AssetDeactivationBlockDialog } from './AssetDeactivationBlockDialog';
import { AssetDetailsFields } from './AssetDetailsFields';

import { assetStatesQueryKey, assetsOverviewQueryKey, getAssetBalance, updateAssetState } from '@/entities/asset';
import { hasLedgerSettingsMultipleParticipants, useLedgerMemberProfiles } from '@/entities/ledger';
import { apiClient } from '@/shared/api';
import { useAssistantConfirmation } from '@/shared/lib';
import type { AssetStateDto, LedgerAssetUpdatedDto, LedgerSettingsResponseDto } from '@/shared/types';
import { SettingsEditDialog, useUnsavedChanges } from '@/shared/ui';

type Asset = LedgerSettingsResponseDto['assets'][number];

export const AssetEditDialog = ({
  confirmDeleteOnOpen,
  proposal,
  asset,
  assetState,
  settings,
  onSaved,
  onClose
}: {
  confirmDeleteOnOpen?: boolean;
  proposal?: { field: string; value: string };
  asset: Asset;
  assetState: AssetStateDto;
  settings: LedgerSettingsResponseDto;
  onSaved?: (info: { id: string; label: string; isLiability: boolean }) => void;
  onClose: () => void;
}) => {
  const ledgerId = settings.ledger.id;
  const queryClient = useQueryClient();
  const canSwitchLiquidAccountKind = (asset.subtype === 'bank_account' || asset.subtype === 'cash') && (asset.kind === 'cash_account' || asset.kind === 'savings_deposit');
  const [kind, setKind] = useState(asset.kind);
  const [ownerMemberId, setOwnerMemberId] = useState(asset.ownerMemberId);
  const [initialVersion] = useState(assetState.version);
  const [name, setName] = useState(proposal?.field === 'name' ? proposal.value : asset.name);
  const [institution, setInstitution] = useState(proposal?.field === 'institution' ? proposal.value : asset.institution);
  const [memo, setMemo] = useState(proposal?.field === 'memo' ? proposal.value : asset.memo);
  const [isPrivate, setIsPrivate] = useState(Boolean(asset.isPrivate));
  const [nameInvalid, setNameInvalid] = useState(false);
  const [deactivationBlock, setDeactivationBlock] = useState<AssetDeactivationBlockInfo | null>(null);
  const memberProfiles = useLedgerMemberProfiles(ledgerId);
  const profileById = new Map(memberProfiles.data?.profiles.map((profile) => [profile.id, profile]) ?? []);
  const canTogglePrivate =
    (hasLedgerSettingsMultipleParticipants(settings) || Boolean(asset.isPrivate)) && asset.ownerMemberId === settings.ledger.memberId && ownerMemberId === settings.ledger.memberId;
  const canChangeOwner = settings.ledger.role !== 'member' && !asset.isPrivate && !isPrivate && [...settings.members, ...settings.outsiders].length > 1;
  const hasChanges =
    kind !== asset.kind ||
    name.trim() !== asset.name ||
    institution !== asset.institution ||
    memo !== asset.memo ||
    ownerMemberId !== asset.ownerMemberId ||
    isPrivate !== Boolean(asset.isPrivate);
  useUnsavedChanges(hasChanges);
  const owners = [...settings.members, ...settings.outsiders].map((owner) => {
    const profile = profileById.get(owner.id);
    return { value: owner.id, label: profile?.name ?? '구성원', avatarColor: profile?.avatarColor ?? undefined, avatarSrc: profile?.avatarSrc ?? null };
  });
  const refreshAssetDetails = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['ledger-settings', ledgerId] }),
      queryClient.invalidateQueries({ queryKey: assetsOverviewQueryKey(ledgerId) }),
      queryClient.invalidateQueries({ queryKey: ['ledgers', ledgerId] })
    ]);

  const applyAssetSettings = async (version: string) => {
    await updateAssetState(queryClient, ledgerId, { id: asset.id, version });
    onClose();
    await refreshAssetDetails();
  };
  const refreshAfterConflict = (error: unknown) => {
    if (!axios.isAxiosError(error) || error.response?.status !== 409) return;
    onClose();
    void Promise.all([refreshAssetDetails(), queryClient.invalidateQueries({ queryKey: assetStatesQueryKey(ledgerId) })]);
  };

  const save = useMutation({
    mutationFn: () =>
      apiClient.patch<LedgerAssetUpdatedDto>(`/ledgers/${ledgerId}/assets/${asset.id}`, {
        name: name.trim(),
        institution,
        kind,
        memo,
        ownerMemberId,
        subtype: asset.subtype,
        inactive: asset.inactive,
        isPrivate,
        version: initialVersion
      }),
    onSuccess: async ({ data }) => {
      await applyAssetSettings(data.version);
      if (onSaved) onSaved({ id: asset.id, label: name.trim() || asset.name, isLiability: kind === 'liability' });
      else toast({ title: asset.kind === 'liability' ? '부채 정보를 저장했어요' : '자산 정보를 저장했어요' });
    },
    onError: (error) => {
      if (axios.isAxiosError(error) && error.response?.status === 401) return;
      refreshAfterConflict(error);
      const message = axios.isAxiosError(error) && typeof error.response?.data?.message === 'string' ? error.response.data.message : '입력 내용을 확인한 뒤 다시 시도해 주세요.';
      void dialog.alert({ title: '자산 정보를 저장하지 못했어요', description: message });
    }
  });
  const toggleInactive = useMutation({
    mutationFn: (nextInactive: boolean) =>
      apiClient.patch<LedgerAssetUpdatedDto>(`/ledgers/${ledgerId}/assets/${asset.id}`, {
        name: asset.name,
        institution: asset.institution,
        kind: asset.kind,
        memo: asset.memo,
        ownerMemberId: asset.ownerMemberId,
        subtype: asset.subtype,
        inactive: nextInactive,
        version: initialVersion
      }),
    onSuccess: async ({ data }, nextInactive) => {
      await applyAssetSettings(data.version);
      toast({ title: nextInactive ? '자산을 사용 중지했어요' : '자산을 다시 사용해요' });
    },
    onError: (error) => {
      if (axios.isAxiosError(error) && error.response?.status === 401) return;
      refreshAfterConflict(error);
      const message = axios.isAxiosError(error) && typeof error.response?.data?.message === 'string' ? error.response.data.message : '상태를 변경하지 못했어요.';
      void dialog.alert({ title: '자산 상태를 변경하지 못했어요', description: message });
    }
  });
  const collectDeactivationBlockers = (action: 'deactivate' | 'delete'): AssetDeactivationBlockInfo | null => {
    const currentBalance = getAssetBalance(assetState) ?? 0;
    const connectedCards = settings.cards.filter((card) => card.paymentAssetId === asset.id || (card.cardType !== 'debit' && card.fundingAssetId === asset.id)).map((card) => card.name);
    const connectedFixedIncomes = settings.recurringRules.filter((rule) => rule.assetId === asset.id && rule.kind === 'income' && rule.status !== 'deleted').map((rule) => rule.title);
    const connectedFixedExpenses = settings.recurringRules.filter((rule) => rule.assetId === asset.id && rule.kind !== 'income' && rule.status !== 'deleted').map((rule) => rule.title);

    if (currentBalance === 0 && connectedCards.length === 0 && connectedFixedIncomes.length === 0 && connectedFixedExpenses.length === 0) {
      return null;
    }

    return {
      action,
      assetName: asset.name,
      currentBalance,
      connectedCards,
      connectedFixedIncomes,
      connectedFixedExpenses
    };
  };
  const handleToggleInactive = async (closeOnCancel = false) => {
    const nextInactive = !asset.inactive;
    if (nextInactive) {
      const blockers = collectDeactivationBlockers('deactivate');
      if (blockers) {
        setDeactivationBlock(blockers);
        return;
      }
    }
    const confirmed = await dialog.confirm({
      title: nextInactive ? `${asset.name} 사용을 중지할까요?` : `${asset.name}을 다시 사용할까요?`,
      description: nextInactive ? '새 거래 선택에서는 제외되지만 과거 거래와 자산 기록은 그대로 유지돼요.' : '새 거래·고정 거래 계좌 목록에서 다시 선택할 수 있어요.',
      confirmText: nextInactive ? '사용 중지' : '다시 사용',
      variant: nextInactive ? 'destructive' : 'default'
    });
    if (!confirmed) {
      if (closeOnCancel) onClose();
      return;
    }
    toggleInactive.mutate(nextInactive);
  };
  const remove = useMutation({
    mutationFn: () => apiClient.delete(`/ledgers/${ledgerId}/assets/${asset.id}`),
    onSuccess: async () => {
      await Promise.all([refreshAssetDetails(), queryClient.invalidateQueries({ queryKey: assetStatesQueryKey(ledgerId) })]);
      onClose();
      toast({ title: '자산을 삭제했어요' });
    },
    onError: (error) => {
      if (axios.isAxiosError(error) && error.response?.status === 401) return;
      const message = axios.isAxiosError(error) && typeof error.response?.data?.message === 'string' ? error.response.data.message : '자산을 삭제하지 못했어요.';
      void dialog.alert({ title: '자산을 삭제하지 못했어요', description: message });
    }
  });
  const handleDelete = async (closeOnCancel = false) => {
    const blockers = collectDeactivationBlockers('delete');
    if (blockers) {
      setDeactivationBlock(blockers);
      return;
    }
    const confirmed = await dialog.confirm({
      title: `${asset.name} 자산을 삭제할까요?`,
      description: '목록에서 영구적으로 숨겨지며 다시 복구할 수 없어요. 과거 거래와 자산 기록은 그대로 유지돼요.',
      confirmText: '삭제',
      variant: 'destructive'
    });
    if (!confirmed) {
      if (closeOnCancel) onClose();
      return;
    }
    remove.mutate();
  };
  const requestedStatus = proposal?.field === 'status' && proposal.value === (asset.inactive ? 'active' : 'inactive');
  useAssistantConfirmation(confirmDeleteOnOpen ? () => void handleDelete(true) : requestedStatus ? () => void handleToggleInactive(true) : undefined);
  const busy = save.isPending || toggleInactive.isPending || remove.isPending;
  const nameLabel = asset.kind === 'liability' ? '부채명' : '자산명';

  return (
    <>
      <SettingsEditDialog
        title="자산 정보 수정"
        description={asset.inactive ? '속성 변경과 재사용을 관리해요.' : '속성 변경과 사용 중지·삭제를 관리해요.'}
        size="lg"
        saving={busy}
        saveDisabled={!hasChanges}
        secondaryAction={
          asset.inactive ? (
            <Button type="button" variant="ghost" className="text-destructive hover:bg-destructive-tint hover:text-destructive" disabled={busy} onClick={() => void handleDelete()}>
              삭제
            </Button>
          ) : (
            <div className="flex items-center gap-1">
              <Button type="button" variant="ghost" className="text-muted-foreground hover:text-foreground" disabled={busy} onClick={() => void handleToggleInactive()}>
                사용 중지
              </Button>
              <Button type="button" variant="ghost" className="text-destructive hover:bg-destructive-tint hover:text-destructive" disabled={busy} onClick={() => void handleDelete()}>
                삭제
              </Button>
            </div>
          )
        }
        onClose={onClose}
        onSave={() => {
          if (!hasChanges) return;
          if (!name.trim()) {
            setNameInvalid(true);
            void dialog.alert({ title: `${nameLabel}을 입력해 주세요.` });
            return;
          }
          save.mutate();
        }}
      >
        {asset.inactive ? (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-muted/35 px-3 py-2.5">
            <div className="min-w-0">
              <Badge variant="neutral">사용 중지</Badge>
              <p className="mt-1 text-xs text-muted-foreground break-keep">새 거래 선택에서 제외돼요.</p>
            </div>
            <Button type="button" size="sm" variant={requestedStatus ? 'primary' : 'outline'} className="shrink-0" disabled={busy} onClick={() => void handleToggleInactive()}>
              다시 사용
            </Button>
          </div>
        ) : null}
        <AssetDetailsFields
          ledgerId={ledgerId}
          value={{ kind, subtype: asset.subtype, ownerMemberId, name, institution, memo }}
          kindOptions={canSwitchLiquidAccountKind ? ASSET_GROUPS.filter((group) => group.value === 'cash_account' || group.value === 'savings_deposit') : ASSET_GROUPS}
          subtypeOptions={ASSET_SUBTYPES[kind] ?? []}
          ownerOptions={owners}
          kindDisabled={!canSwitchLiquidAccountKind}
          subtypeDisabled
          ownerDisabled={!canChangeOwner}
          nameInvalid={nameInvalid}
          isEdit
          onChangeKind={(nextKind) => {
            if (canSwitchLiquidAccountKind) setKind(nextKind);
          }}
          onChangeSubtype={() => {}}
          onChangeOwner={setOwnerMemberId}
          onChangeName={(nextName) => {
            setName(nextName);
            setNameInvalid(false);
          }}
          onChangeInstitution={setInstitution}
          onChangeMemo={setMemo}
        />
        {canTogglePrivate ? (
          (() => {
            const hasLinkedCards = settings.cards.some((card) => card.paymentAssetId === asset.id || (card.cardType !== 'debit' && card.fundingAssetId === asset.id));
            const hasLinkedRules = settings.recurringRules.some((rule) => (rule.assetId === asset.id || rule.fundingAssetId === asset.id) && rule.status !== 'deleted');
            const privateBlocked = !asset.isPrivate && (hasLinkedCards || hasLinkedRules);
            return (
              <div className="rounded-xl border border-border bg-muted/25 px-3 py-2.5">
                <Checkbox
                  label="비공개 자산"
                  description={
                    privateBlocked
                      ? '연결된 카드 또는 고정 거래가 있어 비공개로 전환할 수 없어요.'
                      : '나만 자산 관리·현황에서 볼 수 있고 기본 자산 합계·거래 선택·AI에서 제외돼요. 기존 지출·회수 내역의 계좌명은 다른 구성원에게 ‘비공개 자산’으로 표시돼요.'
                  }
                  checked={isPrivate}
                  disabled={busy || privateBlocked}
                  onCheckedChange={(checked) => {
                    const nextChecked = checked === true;
                    if (!asset.isPrivate && nextChecked) {
                      void (async () => {
                        const confirmed = await dialog.confirm({
                          title: '비공개 자산으로 전환할까요?',
                          description:
                            '이 자산으로 기록된 기존 지출·회수 내역의 계좌명은 다른 구성원에게 ‘비공개 자산’으로 표시돼요. 기존 내역을 그대로 공개하고 싶다면 취소 후, 같은 세부유형의 새로운 비공개 자산을 추가해 주세요.',
                          confirmText: '비공개로 전환',
                          cancelText: '취소'
                        });
                        if (!confirmed) return;
                        setIsPrivate(true);
                        setOwnerMemberId(asset.ownerMemberId);
                      })();
                      return;
                    }
                    setIsPrivate(nextChecked);
                    if (nextChecked) setOwnerMemberId(asset.ownerMemberId);
                  }}
                />
              </div>
            );
          })()
        ) : null}
      </SettingsEditDialog>
      <AssetDeactivationBlockDialog info={deactivationBlock} onClose={() => setDeactivationBlock(null)} />
    </>
  );
};
