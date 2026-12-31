'use client';

import { CARD_PLATE_COLOR_VALUES, type CardPlateColor, type CardPlateOrientation } from '@repo/domain';
import { dialog, toast } from '@repo/ui-composition';
import { Badge, Button } from '@repo/ui-core';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { useState } from 'react';

import { type AssetDeactivationBlockInfo, type CardDetailsFormValue } from '../model/types';

import { AssetDeactivationBlockDialog } from './AssetDeactivationBlockDialog';
import { CardDetailsFields } from './CardDetailsFields';
import { CardPlateStylePicker } from './CardPlateStylePicker';
import { getCardPaymentDayOptions } from './cardPaymentDayOptions';

import { InstitutionLogo, useLedgerMemberProfiles } from '@/entities/ledger';
import { apiClient } from '@/shared/api';
import { showValidationAlert, useAssistantConfirmation } from '@/shared/lib';
import type { LedgerSettingsResponseDto } from '@/shared/types';
import { SettingsEditDialog, useUnsavedChanges } from '@/shared/ui';

type LedgerCard = LedgerSettingsResponseDto['cards'][number];

export const CardEditDialog = ({
  confirmDeleteOnOpen,
  proposal,
  card,
  settings,
  onSaved,
  onClose
}: {
  confirmDeleteOnOpen?: boolean;
  proposal?: { field: string; value: string };
  card: LedgerCard;
  settings: LedgerSettingsResponseDto;
  onSaved?: (info: { id: string; label: string }) => void;
  onClose: () => void;
}) => {
  const ledgerId = settings.ledger.id;
  const queryClient = useQueryClient();
  const isDebit = card.cardType === 'debit';
  const isInactive = card.status === 'inactive';
  const initialPlateColor: CardPlateColor | null = card.plateColor && (CARD_PLATE_COLOR_VALUES as readonly string[]).includes(card.plateColor) ? (card.plateColor as CardPlateColor) : null;
  const initialPlateOrientation: CardPlateOrientation = card.plateOrientation === 'horizontal' ? 'horizontal' : 'vertical';
  const initialPlateLabel = card.plateLabel ?? '';
  const [plateColor, setPlateColor] = useState<CardPlateColor | null>(initialPlateColor);
  const [plateOrientation, setPlateOrientation] = useState<CardPlateOrientation>(initialPlateOrientation);
  const [plateLabel, setPlateLabel] = useState(initialPlateLabel);
  const [form, setForm] = useState({
    name: proposal?.field === 'name' ? proposal.value : card.name,
    ownerMemberId: card.ownerMemberId,
    lastFour: proposal?.field === 'lastFour' && /^\d{4}$/.test(proposal.value) ? proposal.value : card.lastFour,
    paymentAssetId: proposal?.field === 'paymentAssetId' ? proposal.value : card.paymentAssetId,
    fundingAssetId: proposal?.field === 'fundingAssetId' ? proposal.value : card.fundingAssetId,
    paymentDay: proposal?.field === 'day' && !isDebit ? proposal.value : card.paymentDay === null ? '' : String(card.paymentDay),
    annualFeeMonth: card.annualFeeMonth?.toString() ?? ''
  });
  const [invalid, setInvalid] = useState<string[]>([]);
  const [deactivationBlock, setDeactivationBlock] = useState<AssetDeactivationBlockInfo | null>(null);
  const connectedFixedExpenses = settings.recurringRules.filter((rule) => rule.cardId === card.id && rule.status !== 'deleted').map((rule) => rule.title);
  const futureInstallmentCount = card.futureInstallmentCount ?? 0;
  const collectCardBlockers = (action: 'deactivate' | 'delete', fallbackFutureCount = 0): AssetDeactivationBlockInfo | null => {
    const installmentCount = action === 'delete' ? Math.max(futureInstallmentCount, fallbackFutureCount) : 0;
    if (connectedFixedExpenses.length === 0 && installmentCount === 0) return null;
    return {
      action,
      assetName: card.name,
      currentBalance: 0,
      connectedCards: [],
      connectedFixedIncomes: [],
      connectedFixedExpenses,
      futureInstallmentCount: installmentCount
    };
  };
  const nextFundingAssetId = isDebit ? form.paymentAssetId : form.fundingAssetId;
  const nextPaymentDay = isDebit || form.paymentDay === '' ? null : Number(form.paymentDay);
  const hasChanges =
    form.name.trim() !== card.name ||
    form.ownerMemberId !== card.ownerMemberId ||
    form.lastFour !== card.lastFour ||
    form.paymentAssetId !== card.paymentAssetId ||
    nextFundingAssetId !== card.fundingAssetId ||
    nextPaymentDay !== card.paymentDay ||
    form.annualFeeMonth !== (card.annualFeeMonth?.toString() ?? '') ||
    plateColor !== initialPlateColor ||
    plateOrientation !== initialPlateOrientation ||
    plateLabel.trim() !== initialPlateLabel;
  useUnsavedChanges(hasChanges);
  const memberProfiles = useLedgerMemberProfiles(ledgerId);
  const profileById = new Map(memberProfiles.data?.profiles.map((profile) => [profile.id, profile]) ?? []);
  const ownerOptions = [...settings.members, ...settings.outsiders].map((owner) => {
    const profile = profileById.get(owner.id);
    return { value: owner.id, label: profile?.name ?? '구성원', avatarColor: profile?.avatarColor ?? undefined, avatarSrc: profile?.avatarSrc ?? null };
  });
  const accountOptions = settings.assets
    .filter((asset) => (asset.subtype === 'bank_account' && !asset.inactive) || asset.id === card.paymentAssetId || (!isDebit && asset.id === card.fundingAssetId))
    .map(({ id, name, inactive, ownerMemberId }) => ({ value: id, label: inactive ? `${name} (사용 중지)` : name, ownerMemberId }));
  const paymentAccountOptions = accountOptions.filter((account) => account.ownerMemberId === form.ownerMemberId);
  const change = (key: keyof CardDetailsFormValue, value: string) => {
    setForm((previous) => ({ ...previous, [key]: value }));
    setInvalid((previous) => previous.filter((field) => field !== key));
  };
  const save = useMutation({
    mutationFn: () =>
      apiClient.patch(`/ledgers/${ledgerId}/cards/${card.id}`, {
        name: form.name.trim(),
        ownerMemberId: form.ownerMemberId,
        lastFour: form.lastFour,
        paymentAssetId: form.paymentAssetId,
        fundingAssetId: nextFundingAssetId,
        paymentDay: nextPaymentDay,
        ...(form.annualFeeMonth !== (card.annualFeeMonth?.toString() ?? '') ? { annualFeeMonth: form.annualFeeMonth ? Number(form.annualFeeMonth) : null } : {}),
        ...(plateColor !== initialPlateColor ? { plateColor } : {}),
        ...(plateOrientation !== initialPlateOrientation ? { plateOrientation } : {}),
        ...(plateLabel.trim() !== initialPlateLabel ? { plateLabel: plateLabel.trim() || null } : {}),
        version: card.version
      }),
    onSuccess: async () => {
      onClose();
      await Promise.all([queryClient.invalidateQueries({ queryKey: ['ledger-settings', ledgerId] }), queryClient.invalidateQueries({ queryKey: ['ledgers', ledgerId] })]);
      if (onSaved) onSaved({ id: card.id, label: form.name.trim() || card.name });
      else toast({ title: '카드 정보를 저장했어요' });
    },
    onError: (error) => {
      if (axios.isAxiosError(error) && error.response?.status === 401) return;
      const message = axios.isAxiosError(error) && typeof error.response?.data?.message === 'string' ? error.response.data.message : '입력 내용을 확인한 뒤 다시 시도해 주세요.';
      void dialog.alert({ title: '카드 정보를 저장하지 못했어요', description: message });
    }
  });
  const toggleInactive = useMutation({
    mutationFn: (nextInactive: boolean) =>
      apiClient.patch(`/ledgers/${ledgerId}/cards/${card.id}`, {
        name: card.name,
        ownerMemberId: card.ownerMemberId,
        lastFour: card.lastFour,
        paymentAssetId: card.paymentAssetId,
        fundingAssetId: card.fundingAssetId,
        paymentDay: card.paymentDay,
        inactive: nextInactive,
        version: card.version
      }),
    onSuccess: async (_data, nextInactive) => {
      onClose();
      await Promise.all([queryClient.invalidateQueries({ queryKey: ['ledger-settings', ledgerId] }), queryClient.invalidateQueries({ queryKey: ['ledgers', ledgerId] })]);
      toast({ title: nextInactive ? '카드를 사용 중지했어요' : '카드를 다시 사용해요' });
    },
    onError: (error) => {
      if (axios.isAxiosError(error) && error.response?.status === 401) return;
      const message = axios.isAxiosError(error) && typeof error.response?.data?.message === 'string' ? error.response.data.message : '상태를 변경하지 못했어요.';
      void dialog.alert({ title: '카드 상태를 변경하지 못했어요', description: message });
    }
  });
  const remove = useMutation({
    mutationFn: () => apiClient.delete(`/ledgers/${ledgerId}/cards/${card.id}`),
    onSuccess: async () => {
      onClose();
      await Promise.all([queryClient.invalidateQueries({ queryKey: ['ledger-settings', ledgerId] }), queryClient.invalidateQueries({ queryKey: ['ledgers', ledgerId] })]);
      toast({ title: '카드를 삭제했어요' });
    },
    onError: (error) => {
      if (axios.isAxiosError(error) && error.response?.status === 401) return;
      const message = axios.isAxiosError(error) && typeof error.response?.data?.message === 'string' ? error.response.data.message : '카드를 삭제하지 못했어요.';
      if (axios.isAxiosError(error) && error.response?.status === 409 && message.includes('할부')) {
        setDeactivationBlock(collectCardBlockers('delete', 1));
        return;
      }
      void dialog.alert({ title: '카드를 삭제하지 못했어요', description: message });
    }
  });
  const handleToggleInactive = async (closeOnCancel = false) => {
    const nextInactive = !isInactive;
    if (nextInactive) {
      const blockers = collectCardBlockers('deactivate');
      if (blockers) {
        setDeactivationBlock(blockers);
        return;
      }
    }
    const confirmed = await dialog.confirm({
      title: nextInactive ? `${card.name} 사용을 중지할까요?` : `${card.name} 카드를 다시 사용할까요?`,
      description: nextInactive ? '새 지출에서 선택할 수 없지만 기존 거래·예정 지출·실적 기록은 그대로 남아요.' : '지출·고정 지출의 결제 수단 목록에서 다시 선택할 수 있어요.',
      confirmText: nextInactive ? '사용 중지' : '다시 사용',
      variant: nextInactive ? 'destructive' : 'default'
    });
    if (!confirmed) {
      if (closeOnCancel) onClose();
      return;
    }
    toggleInactive.mutate(nextInactive);
  };
  const handleDelete = async (closeOnCancel = false) => {
    const blockers = collectCardBlockers('delete');
    if (blockers) {
      setDeactivationBlock(blockers);
      return;
    }
    const confirmed = await dialog.confirm({
      title: `${card.name} 카드를 삭제할까요?`,
      description: '카드 관리 목록에서 삭제되며 다시 복구할 수 없어요. 기존 거래와 연결된 고정 지출 기록은 유지돼요.',
      confirmText: '삭제',
      variant: 'destructive'
    });
    if (!confirmed) {
      if (closeOnCancel) onClose();
      return;
    }
    remove.mutate();
  };
  const requestedStatus = proposal?.field === 'status' && proposal.value === (isInactive ? 'active' : 'inactive');
  useAssistantConfirmation(confirmDeleteOnOpen ? () => void handleDelete(true) : requestedStatus ? () => void handleToggleInactive(true) : undefined);
  const busy = save.isPending || toggleInactive.isPending || remove.isPending;

  return (
    <>
      <SettingsEditDialog
        title={`${form.name.trim() || card.name} 카드 정보`}
        description={isInactive ? '카드 정보 수정과 재사용·삭제를 관리해요.' : '수정할 카드 정보를 입력해요.'}
        size="lg"
        saving={busy}
        saveDisabled={!hasChanges}
        secondaryAction={
          isInactive ? (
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
          const day = Number(form.paymentDay);
          const fields = [
            ...(!form.name.trim() ? ['name'] : []),
            ...(!/^(?:\d{4})?$/.test(form.lastFour) ? ['lastFour'] : []),
            ...(!paymentAccountOptions.some((account) => account.value === form.paymentAssetId) ? ['paymentAssetId'] : []),
            ...(!isDebit && form.paymentDay !== '' && (!Number.isInteger(day) || day < 1 || day > 31) ? ['paymentDay'] : [])
          ];
          if (fields.length) {
            setInvalid(fields);
            const messages: Record<string, string> = {
              name: '카드 표시명을 입력해 주세요.',
              lastFour: '카드 번호 마지막 4자리는 숫자 4자리로 입력하거나 비워 주세요.',
              paymentAssetId: '카드 소유자가 가진 계좌를 선택해 주세요.',
              paymentDay: '결제일은 1일부터 31일 사이로 입력해 주세요.'
            };
            void showValidationAlert(fields.map((field) => messages[field]).filter((message): message is string => Boolean(message)));
            return;
          }
          save.mutate();
        }}
      >
        <div className="flex flex-col gap-3">
          {card.issuer ? (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-muted/35 px-3 py-2">
              <span className="inline-flex min-w-0 items-center gap-2">
                <InstitutionLogo name={card.issuer} size="sm" />
                <span className="truncate text-sm font-semibold text-foreground">{card.issuer}</span>
              </span>
              <Badge variant="neutral" className="shrink-0">
                {isDebit ? '체크카드' : '신용카드'}
              </Badge>
            </div>
          ) : null}
          {isInactive ? (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-muted/35 px-3 py-2.5">
              <div className="min-w-0">
                <Badge variant="neutral">사용 중지</Badge>
                <p className="mt-1 text-xs text-muted-foreground break-keep">새 지출 선택에서 제외돼요.</p>
              </div>
              <Button type="button" size="sm" variant={requestedStatus ? 'primary' : 'outline'} className="shrink-0" disabled={busy} onClick={() => void handleToggleInactive()}>
                다시 사용
              </Button>
            </div>
          ) : null}
          <CardDetailsFields
            ledgerId={ledgerId}
            value={form}
            cardType={card.cardType}
            ownerOptions={ownerOptions}
            ownerDisabled
            accountOptions={accountOptions}
            paymentDayOptions={getCardPaymentDayOptions(card.issuer, settings.cardPaymentDaysByIssuer, settings.cardBillingPeriodsByIssuer, card.paymentDay)}
            showAnnualFeeMonth={Boolean(card.performanceRules.some((rule) => rule.anchorType === 'annual_fee_month'))}
            invalid={invalid}
            onChange={change}
          />
          <CardPlateStylePicker
            issuer={card.issuer}
            last4={form.lastFour}
            cardType={isDebit ? 'debit' : 'credit'}
            color={plateColor}
            orientation={plateOrientation}
            label={plateLabel}
            onColorChange={setPlateColor}
            onOrientationChange={setPlateOrientation}
            onLabelChange={setPlateLabel}
          />
        </div>
      </SettingsEditDialog>
      <AssetDeactivationBlockDialog info={deactivationBlock} onClose={() => setDeactivationBlock(null)} />
    </>
  );
};
