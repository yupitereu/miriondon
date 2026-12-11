'use client';

import { CARD_TYPE_OPTIONS, type CardType } from '@repo/domain';
import {
  ResponsiveOverlay,
  ResponsiveOverlayBody,
  ResponsiveOverlayContent,
  ResponsiveOverlayDescription,
  ResponsiveOverlayFooter,
  ResponsiveOverlayHeader,
  ResponsiveOverlayTitle,
  dialog
} from '@repo/ui-composition';
import { Badge, Button, Input, Popover, PopoverContent, PopoverTrigger, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, cn } from '@repo/ui-core';
import { ArrowUpDown, ChevronRight, CreditCard, Landmark, Plus, Wallet, type LucideIcon } from 'lucide-react';
import { useState, type Dispatch, type SetStateAction } from 'react';

import { ASSET_GROUP_VISUALS } from '@/previews/assets/asset-group-visuals';
import { ASSET_GROUP_ORDER } from '@/previews/assets/assets-model';
import { AssetDeactivationBlockDialog, type AssetDeactivationBlockInfo } from '@/previews/settings/AssetDeactivationBlockDialog';
import { PaymentAccountLabel } from '@/previews/settings/PaymentAccountLabel';
import { SameGroupReorderList, type DesignReorderGroup } from '@/previews/settings/SameGroupReorderList';
import { SettingsAssetFormOverlay, type SettingsAssetSavePayload } from '@/previews/settings/SettingsAssetFormOverlay';
import { SettingsAssetsDesktopList } from '@/previews/settings/SettingsAssetsDesktopList';
import { SettingsAssetsMobileList } from '@/previews/settings/SettingsAssetsMobileList';
import { SettingsCardRegistrationOverlay } from '@/previews/settings/SettingsCardRegistrationOverlay';
import { TransferAccountLabel } from '@/previews/settings/TransferAccountLabel';
import {
  formatPerformancePeriodLabel,
  getRollingAverageMonths,
  hasUnconfirmedCardCondition,
  suggestCardBillingPeriod,
  type FixedExpenseRuleRecord,
  type FixedIncomeRuleRecord,
  type LedgerAssetRecord,
  type LedgerCardRecord
} from '@/previews/settings/settings-model';
import { CardBenefitGuide } from '@/shared/CardBenefitGuide';
import { MemberAvatar } from '@/shared/MemberAvatar';
import { MiniCardPlate } from '@/shared/MiniCardPlate';
import { formatWon } from '@/shared/design-format';
import { showValidationAlert } from '@/shared/design-validation';

const CARD_GROUP_STYLES: Record<CardType, { icon: LucideIcon; tint: string; iconColor: string }> = {
  credit: { icon: CreditCard, tint: 'bg-primary-tint/35', iconColor: 'bg-primary-tint text-primary' },
  debit: { icon: Wallet, tint: 'bg-positive-tint/35', iconColor: 'bg-positive-tint text-positive' }
};

const CARD_GROUPS = CARD_TYPE_OPTIONS.map((option) => ({
  ...option,
  ...CARD_GROUP_STYLES[option.value]
}));

type AssetModalState = {
  open: boolean;
  assetId: string | null;
  nonce: number;
};

type CardEditFormState = {
  id: string;
  label: string;
  last4: string;
  paymentAccountId: string;
  transferSourceAccountId: string;
  dueDay: string;
};

export const SettingsAssetsTab = ({
  owners,
  pendingOwners: _pendingOwners = [],
  selectedOwners = new Set(),
  assets,
  onAssetsChange,
  cards,
  onCardsChange,
  fixedIncomes,
  fixedExpenses,
  reviewCard
}: {
  owners: readonly string[];
  pendingOwners?: readonly string[];
  selectedOwners?: Set<string>;
  assets: readonly LedgerAssetRecord[];
  onAssetsChange: (updater: (prev: LedgerAssetRecord[]) => LedgerAssetRecord[]) => void;
  cards: readonly LedgerCardRecord[];
  onCardsChange: (updater: (prev: LedgerCardRecord[]) => LedgerCardRecord[]) => void;
  fixedIncomes: readonly FixedIncomeRuleRecord[];
  fixedExpenses: readonly FixedExpenseRuleRecord[];
  reviewCard?: { card: LedgerCardRecord; onClose: () => void };
}) => {
  const [assetModal, setAssetModal] = useState<AssetModalState>({ open: false, assetId: null, nonce: 0 });
  const [deactivationBlock, setDeactivationBlock] = useState<AssetDeactivationBlockInfo | null>(null);
  const activeSelectedOwners = new Set(Array.from(selectedOwners).filter((owner) => owners.includes(owner)));
  const [cardRegOpen, setCardRegOpen] = useState(false);
  const [isReorderingAssets, setIsReorderingAssets] = useState(false);
  const [assetOrderDraftByGroup, setAssetOrderDraftByGroup] = useState<Record<string, string[]>>({});
  const [isReorderingCards, setIsReorderingCards] = useState(false);
  const [cardOrderDraftByGroup, setCardOrderDraftByGroup] = useState<Record<string, string[]>>({});
  const [cardEditForm, setCardEditForm] = useState<CardEditFormState | null>(() =>
    reviewCard
      ? {
          id: reviewCard.card.id,
          label: reviewCard.card.label,
          last4: reviewCard.card.last4,
          paymentAccountId: reviewCard.card.paymentAccountId,
          transferSourceAccountId: reviewCard.card.transferSourceAccountId,
          dueDay: reviewCard.card.dueDay
        }
      : null
  );
  const [cardEditInvalid, setCardEditInvalid] = useState<Set<string>>(() => new Set(reviewCard && !/^[0-9]{4}$/.test(reviewCard.card.last4) ? ['last4'] : []));
  const [cardInfoEditing, setCardInfoEditing] = useState(Boolean(reviewCard));

  const findAssetName = (assetId: string) => assets.find((item) => item.id === assetId)?.name ?? '계좌 확인 필요';
  const visibleAssets = assets.filter((item) => !item.deletedAt);
  const visibleCards = cards.filter((card) => !card.deletedAt);
  const filteredVisibleAssets = activeSelectedOwners.size === 0 ? visibleAssets : visibleAssets.filter((item) => activeSelectedOwners.has(item.owner));
  const filteredVisibleCards = (activeSelectedOwners.size === 0 ? visibleCards : visibleCards.filter((card) => activeSelectedOwners.has(card.owner))).sort(
    (left, right) => Number(left.inactive) - Number(right.inactive)
  );
  const activeLiquidAccounts = visibleAssets.filter((item) => !item.inactive && item.group === 'cash-liquid' && item.typeLabel !== '현금');
  const hasLivingAccount = activeLiquidAccounts.length > 0;
  const editingAsset = assetModal.assetId ? (assets.find((item) => item.id === assetModal.assetId) ?? null) : null;

  const assetReorderGroups: DesignReorderGroup[] = ASSET_GROUP_ORDER.map((group) => {
    const visual = ASSET_GROUP_VISUALS[group.key];
    const groupAssets = filteredVisibleAssets.filter((item) => item.group === group.key).sort((left, right) => Number(left.inactive) - Number(right.inactive));
    return {
      key: group.key,
      label: group.label,
      icon: visual.icon,
      tint: visual.headerBgClass,
      iconColor: visual.iconBoxClass,
      unitLabel: '건',
      items: groupAssets.map((item) => ({
        id: item.id,
        name: item.name,
        subLabel: `${item.typeLabel}${item.institution ? ` · ${item.institution}` : ''}`,
        inactive: item.inactive
      }))
    };
  }).filter((group) => group.items.length > 0);

  const canReorderAssets = assetReorderGroups.some((group) => group.items.length > 1);

  const cardReorderGroups: DesignReorderGroup[] = CARD_GROUPS.map((group) => {
    const groupCards = filteredVisibleCards.filter((card) => card.kind === group.value);
    return {
      key: group.value,
      label: group.label,
      icon: group.icon,
      tint: group.tint,
      iconColor: group.iconColor,
      unitLabel: '장',
      items: groupCards.map((card) => ({
        id: card.id,
        name: card.label,
        subLabel: `${card.issuer} · ${card.last4}`,
        inactive: card.inactive
      }))
    };
  }).filter((group) => group.items.length > 0);

  const canReorderCards = cardReorderGroups.some((group) => group.items.length > 1);

  const moveDraftItem = (setter: Dispatch<SetStateAction<Record<string, string[]>>>, groupKey: string, fromIndex: number, toIndex: number) => {
    setter((prev) => {
      const current = prev[groupKey];
      if (!current || toIndex < 0 || toIndex >= current.length || fromIndex === toIndex) return prev;
      const next = [...current];
      const [moved] = next.splice(fromIndex, 1);
      if (!moved) return prev;
      next.splice(toIndex, 0, moved);
      return { ...prev, [groupKey]: next };
    });
  };

  const applyOrderedIds = <T extends { id: string }>(prev: T[], orderedIds: string[]): T[] => {
    const byId = new Map(prev.map((item) => [item.id, item]));
    const seen = new Set<string>();
    const result: T[] = [];
    for (const id of orderedIds) {
      const found = byId.get(id);
      if (found && !seen.has(id)) {
        result.push(found);
        seen.add(id);
      }
    }
    for (const item of prev) {
      if (!seen.has(item.id)) result.push(item);
    }
    return result;
  };

  const clearCardEditInvalid = (key: string) => {
    setCardEditInvalid((prev) => {
      if (!prev.has(key)) return prev;
      const next = new Set(prev);
      next.delete(key);
      return next;
    });
  };

  const closeAssetModal = () => setAssetModal((prev) => ({ ...prev, open: false, assetId: null }));

  const openCreateAsset = () => {
    setAssetModal((prev) => ({ open: true, assetId: null, nonce: prev.nonce + 1 }));
  };

  const openEditAsset = (asset: LedgerAssetRecord) => {
    setAssetModal((prev) => ({ open: true, assetId: asset.id, nonce: prev.nonce + 1 }));
  };

  const handleSaveAsset = (payload: SettingsAssetSavePayload) => {
    if (payload.id) {
      onAssetsChange((prev) =>
        prev.map((item) => {
          if (item.id !== payload.id) return item;
          return {
            ...item,
            name: payload.name,
            institution: payload.institution,
            group: payload.group,
            typeLabel: payload.typeLabel,
            currency: payload.currency,
            counterparty: payload.counterparty,
            memo: payload.memo,
            currentBalance: payload.currentBalance,
            marketQuote: payload.marketQuote
          };
        })
      );
    } else {
      onAssetsChange((prev) => [
        ...prev,
        {
          id: `asset-${Date.now()}`,
          name: payload.name,
          institution: payload.institution,
          group: payload.group,
          typeLabel: payload.typeLabel,
          currency: payload.currency,
          owner: payload.owner,
          currentBalance: payload.currentBalance,
          counterparty: payload.counterparty,
          memo: payload.memo,
          marketQuote: payload.marketQuote,
          inactive: false,
          updatedAt: '11.24 13:20'
        }
      ]);
    }
    closeAssetModal();
  };

  const collectAssetConnections = (assetId: string) => {
    const connectedCards = visibleCards.filter((card) => card.paymentAccountId === assetId || card.transferSourceAccountId === assetId).map((card) => card.label);
    const connectedFixedIncomes = fixedIncomes.filter((rule) => rule.accountId === assetId).map((rule) => rule.title);
    const connectedFixedExpenses = fixedExpenses
      .filter((rule) => (rule.paymentMethodType === 'account' || rule.paymentMethodType === 'cash') && rule.paymentTargetId === assetId)
      .map((rule) => rule.title);

    return { connectedCards, connectedFixedIncomes, connectedFixedExpenses };
  };

  const collectAssetBlockers = (target: LedgerAssetRecord): AssetDeactivationBlockInfo | null => {
    const { connectedCards, connectedFixedIncomes, connectedFixedExpenses } = collectAssetConnections(target.id);

    if (target.currentBalance === 0 && connectedCards.length === 0 && connectedFixedIncomes.length === 0 && connectedFixedExpenses.length === 0) {
      return null;
    }

    return {
      assetName: target.name,
      currentBalance: target.currentBalance,
      connectedCards,
      connectedFixedIncomes,
      connectedFixedExpenses
    };
  };

  const editingAssetHasConnections = editingAsset
    ? (() => {
        const { connectedCards, connectedFixedIncomes, connectedFixedExpenses } = collectAssetConnections(editingAsset.id);
        return connectedCards.length > 0 || connectedFixedIncomes.length > 0 || connectedFixedExpenses.length > 0;
      })()
    : false;

  const handleToggleAssetStatus = async () => {
    if (!editingAsset) return;

    if (editingAsset.inactive) {
      const ok = await dialog.confirm({
        title: `${editingAsset.name}을 다시 사용할까요?`,
        description: '새 거래·고정 거래 계좌 목록에서 다시 선택할 수 있어요.',
        confirmText: '재사용'
      });
      if (!ok) return;
      onAssetsChange((prev) => prev.map((item) => (item.id === editingAsset.id ? { ...item, inactive: false } : item)));
      closeAssetModal();
      return;
    }

    const blockers = collectAssetBlockers(editingAsset);
    if (blockers) {
      setDeactivationBlock(blockers);
      return;
    }

    const confirmed = await dialog.confirm({
      title: `${editingAsset.name} 사용을 중지할까요?`,
      description: '새 거래 선택에서는 제외되지만 과거 거래와 자산 기록은 그대로 유지돼요. 중지 상태에서는 다시 사용하거나 목록에서 삭제할 수 있어요.',
      confirmText: '사용 중지',
      variant: 'destructive'
    });
    if (!confirmed) return;

    onAssetsChange((prev) => prev.map((item) => (item.id === editingAsset.id ? { ...item, inactive: true } : item)));
    closeAssetModal();
  };

  const handleDeleteAsset = async () => {
    if (!editingAsset || !editingAsset.inactive) return;

    const blockers = collectAssetBlockers(editingAsset);
    if (blockers) {
      setDeactivationBlock(blockers);
      return;
    }

    const confirmed = await dialog.confirm({
      title: `${editingAsset.name} 자산을 삭제할까요?`,
      description: '목록에서 영구적으로 숨겨지며 다시 복구할 수 없어요. 과거 거래와 자산 기록은 그대로 유지돼요.',
      confirmText: '삭제',
      variant: 'destructive'
    });
    if (!confirmed) return;

    onAssetsChange((prev) => prev.map((item) => (item.id === editingAsset.id ? { ...item, inactive: true, deletedAt: '2026-11-26' } : item)));
    closeAssetModal();
  };

  const initializeCardInfoDraft = (card: LedgerCardRecord) => {
    setCardEditInvalid(new Set());
    setCardEditForm({
      id: card.id,
      label: card.label,
      last4: card.last4,
      paymentAccountId: card.paymentAccountId,
      transferSourceAccountId: card.transferSourceAccountId,
      dueDay: card.dueDay
    });
  };

  const openCardInfo = (card: LedgerCardRecord) => {
    initializeCardInfoDraft(card);
    setCardInfoEditing(false);
  };

  const closeCardInfo = () => {
    setCardEditForm(null);
    setCardInfoEditing(false);
    setCardEditInvalid(new Set());
    reviewCard?.onClose();
  };

  const cancelCardInfoEdit = () => {
    if (reviewCard) {
      closeCardInfo();
      return;
    }
    const currentCard = cardEditForm ? cards.find((item) => item.id === cardEditForm.id) : null;
    if (currentCard) initializeCardInfoDraft(currentCard);
    setCardInfoEditing(false);
  };

  const handleToggleCardStatus = async (card: LedgerCardRecord) => {
    const confirmed = await dialog.confirm({
      title: card.inactive ? `${card.label} 카드를 다시 사용할까요?` : `${card.label} 사용을 중지할까요?`,
      description: card.inactive ? '지출·고정 지출의 결제 수단 목록에서 다시 선택할 수 있어요.' : '새 지출에서 선택할 수 없지만 기존 거래·예정 지출·실적 기록은 그대로 남아요.',
      confirmText: card.inactive ? '재사용' : '중지',
      variant: card.inactive ? 'default' : 'destructive'
    });
    if (!confirmed) return;
    onCardsChange((prev) => prev.map((item) => (item.id === card.id ? { ...item, inactive: !item.inactive } : item)));
    closeCardInfo();
  };

  const handleDeleteCard = async (card: LedgerCardRecord) => {
    if (!card.inactive || card.deletedAt) return;
    const confirmed = await dialog.confirm({
      title: `${card.label} 카드를 삭제할까요?`,
      description: '카드 관리 목록에서 삭제되며 다시 복구할 수 없어요. 기존 거래와 연결된 고정 지출 기록은 유지돼요.',
      confirmText: '삭제',
      variant: 'destructive'
    });
    if (!confirmed) return;
    onCardsChange((prev) => prev.map((item) => (item.id === card.id ? { ...item, inactive: true, deletedAt: '2026-11-30' } : item)));
    closeCardInfo();
  };

  const handleSaveCardInfo = () => {
    if (!cardEditForm) return;
    const editingCard = cards.find((item) => item.id === cardEditForm.id);
    if (!editingCard) return;

    const errors: string[] = [];
    const nextCardInvalid = new Set<string>();
    const trimmedLabel = cardEditForm.label.trim();
    const trimmedLast4 = cardEditForm.last4.trim();

    if (!trimmedLabel) {
      nextCardInvalid.add('label');
      errors.push('카드 표시명을 입력해 주세요.');
    }
    if (!/^[0-9]{4}$/.test(trimmedLast4)) {
      nextCardInvalid.add('last4');
      errors.push('카드번호 마지막 4자리를 숫자 4자리로 입력해 주세요.');
    }
    if (!cardEditForm.paymentAccountId) {
      nextCardInvalid.add('paymentAccountId');
      errors.push(editingCard.kind === 'credit' ? '결제 계좌를 선택해 주세요.' : '출금 계좌를 선택해 주세요.');
    }
    if (editingCard.kind === 'credit') {
      if (!cardEditForm.transferSourceAccountId) {
        nextCardInvalid.add('transferSourceAccountId');
        errors.push('송금 계좌를 선택해 주세요.');
      }
      if (!cardEditForm.dueDay) {
        nextCardInvalid.add('dueDay');
        errors.push('결제일을 선택해 주세요.');
      }
    }

    if (errors.length > 0) {
      setCardEditInvalid(nextCardInvalid);
      void showValidationAlert(errors, '저장할 수 없어요');
      return;
    }

    onCardsChange((prev) =>
      prev.map((item) =>
        item.id === cardEditForm.id
          ? {
              ...item,
              label: trimmedLabel,
              last4: trimmedLast4,
              paymentAccountId: cardEditForm.paymentAccountId,
              transferSourceAccountId: item.kind === 'credit' ? cardEditForm.transferSourceAccountId : cardEditForm.paymentAccountId,
              dueDay: item.kind === 'credit' ? cardEditForm.dueDay : '',
              billingPeriod: item.kind === 'credit' && item.dueDay === cardEditForm.dueDay ? item.billingPeriod : undefined
            }
          : item
      )
    );
    closeCardInfo();
  };

  const editingCardTarget = cardEditForm ? (cards.find((item) => item.id === cardEditForm.id) ?? null) : null;

  return (
    <div className="flex flex-col gap-5">
      {!reviewCard ? (
        <>
          {/* 자산 섹션 */}
          <section className="md:rounded-xl md:border md:border-border md:bg-card md:p-5" aria-label="자산 목록 관리">
            <div className="mb-3 flex items-center justify-between gap-2 md:mb-4">
              <div className="flex min-w-0 items-center gap-1.5">
                <Landmark aria-hidden="true" className="size-4 shrink-0 text-primary" />
                <h2 className="text-base font-bold whitespace-nowrap">자산</h2>
                <Badge variant="count" className="tabular-nums">
                  {filteredVisibleAssets.length}
                </Badge>
              </div>
              {isReorderingAssets ? (
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setIsReorderingAssets(false);
                      setAssetOrderDraftByGroup({});
                    }}
                  >
                    취소
                  </Button>
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    onClick={() => {
                      const orderedIds = assetReorderGroups.flatMap((group) => assetOrderDraftByGroup[group.key] ?? group.items.map((item) => item.id));
                      onAssetsChange((prev) => applyOrderedIds(prev, orderedIds));
                      setIsReorderingAssets(false);
                      setAssetOrderDraftByGroup({});
                    }}
                  >
                    완료
                  </Button>
                </div>
              ) : (
                <div className="flex items-center gap-1.5">
                  {canReorderAssets ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      aria-label="자산 순서 변경"
                      onClick={() => {
                        setAssetOrderDraftByGroup(Object.fromEntries(assetReorderGroups.map((group) => [group.key, group.items.map((item) => item.id)])));
                        setIsReorderingAssets(true);
                      }}
                    >
                      <ArrowUpDown className="size-3.5" />
                      <span className="hidden min-[380px]:inline">순서 변경</span>
                    </Button>
                  ) : null}
                  <Button type="button" variant="primary" size="sm" onClick={openCreateAsset}>
                    <Plus className="size-4" /> 자산 등록
                  </Button>
                </div>
              )}
            </div>

            {isReorderingAssets ? (
              <SameGroupReorderList
                groups={assetReorderGroups}
                orderDraftByGroup={assetOrderDraftByGroup}
                onMove={(groupKey, fromIndex, toIndex) => moveDraftItem(setAssetOrderDraftByGroup, groupKey, fromIndex, toIndex)}
              />
            ) : (
              <>
                <SettingsAssetsMobileList assets={filteredVisibleAssets} showOwnerOnRows={activeSelectedOwners.size !== 1} isFiltered={activeSelectedOwners.size > 0} onEditAsset={openEditAsset} />
                <SettingsAssetsDesktopList
                  assets={filteredVisibleAssets}
                  cards={visibleCards}
                  fixedIncomes={fixedIncomes}
                  fixedExpenses={fixedExpenses}
                  isFiltered={activeSelectedOwners.size > 0}
                  onEditAsset={openEditAsset}
                />
              </>
            )}
          </section>

          {/* 카드 섹션 */}
          <section className="md:rounded-xl md:border md:border-border md:bg-card md:p-5" aria-label="카드 목록 관리">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 md:mb-4">
              <div className="flex items-center gap-1.5">
                <CreditCard aria-hidden="true" className="size-4 text-primary" />
                <h2 className="text-base font-bold">카드</h2>
                <Badge variant="count" className="tabular-nums">
                  {filteredVisibleCards.length}
                </Badge>
              </div>
              {isReorderingCards ? (
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setIsReorderingCards(false);
                      setCardOrderDraftByGroup({});
                    }}
                  >
                    취소
                  </Button>
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    onClick={() => {
                      const orderedIds = cardReorderGroups.flatMap((group) => cardOrderDraftByGroup[group.key] ?? group.items.map((item) => item.id));
                      onCardsChange((prev) => applyOrderedIds(prev, orderedIds));
                      setIsReorderingCards(false);
                      setCardOrderDraftByGroup({});
                    }}
                  >
                    완료
                  </Button>
                </div>
              ) : (
                <div className="flex items-center gap-1.5">
                  {canReorderCards ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      aria-label="카드 순서 변경"
                      onClick={() => {
                        setCardOrderDraftByGroup(Object.fromEntries(cardReorderGroups.map((group) => [group.key, group.items.map((item) => item.id)])));
                        setIsReorderingCards(true);
                      }}
                    >
                      <ArrowUpDown className="size-3.5" />
                      <span className="hidden min-[380px]:inline">순서 변경</span>
                    </Button>
                  ) : null}
                  <Button type="button" variant="primary" size="sm" disabled={!hasLivingAccount} onClick={() => setCardRegOpen(true)}>
                    <Plus className="size-4" /> 카드 등록
                  </Button>
                </div>
              )}
            </div>
            {!hasLivingAccount ? (
              <p className="mb-4 rounded-lg border border-border bg-muted/35 px-3 py-2 text-xs text-muted-foreground break-keep">생활비로 사용하는 계좌를 1개 이상 등록하면 카드를 등록할 수 있어요.</p>
            ) : null}

            {isReorderingCards ? (
              <SameGroupReorderList
                groups={cardReorderGroups}
                orderDraftByGroup={cardOrderDraftByGroup}
                onMove={(groupKey, fromIndex, toIndex) => moveDraftItem(setCardOrderDraftByGroup, groupKey, fromIndex, toIndex)}
              />
            ) : (
              <div className="flex flex-col gap-3 md:gap-4">
                {filteredVisibleCards.length === 0 ? (
                  <p className="rounded-xl border border-border bg-card px-4 py-6 text-center text-xs text-muted-foreground md:bg-muted/20 md:py-8">
                    {activeSelectedOwners.size > 0 ? '선택한 구성원의 카드가 없어요.' : '등록된 카드가 없어요.'}
                  </p>
                ) : null}
                {CARD_GROUPS.map(({ value, label, icon: Icon, tint, iconColor }) => {
                  const groupCards = filteredVisibleCards.filter((card) => card.kind === value);
                  if (groupCards.length === 0) return null;
                  return (
                    <div key={value} className="overflow-hidden rounded-xl border border-border-strong/75 bg-card">
                      <header className={cn('flex items-center justify-between gap-2 border-b border-border px-3 py-2', tint)}>
                        <div className="flex items-center gap-2">
                          <span className={cn('inline-flex size-7 items-center justify-center rounded-lg', iconColor)}>
                            <Icon aria-hidden="true" className="size-4" />
                          </span>
                          <h3 className="text-xs font-bold text-foreground">{label}</h3>
                        </div>
                        <span className="text-[11px] text-muted-foreground tabular-nums">{groupCards.length}장</span>
                      </header>
                      <ul className="divide-y divide-border/80 md:hidden">
                        {groupCards.map((card) => {
                          const needsConditionCheck = !card.inactive && hasUnconfirmedCardCondition(card);
                          const paymentAssetName = findAssetName(card.paymentAccountId);
                          const detailLabel = `${card.issuer} · ${card.kind === 'credit' ? `매월 ${card.dueDay}일 결제` : paymentAssetName}`;
                          return (
                            <li
                              key={card.id}
                              className={cn('relative flex min-w-0 items-center justify-between gap-3 px-3.5 py-3 transition-colors hover:bg-muted/25', card.inactive && 'bg-muted/25 opacity-75')}
                            >
                              <button
                                type="button"
                                aria-label={`${card.label} 카드 정보`}
                                className="absolute inset-0 z-10 cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
                                onClick={() => openCardInfo(card)}
                              />
                              <div className="flex min-w-0 flex-1 items-center gap-3">
                                <MiniCardPlate issuer={card.issuer} last4={card.last4} kind={card.kind} inactive={card.inactive} />
                                <div className="flex min-w-0 flex-col gap-0.5">
                                  {needsConditionCheck || card.inactive ? (
                                    <div className="mb-0.5 flex flex-wrap items-center gap-1">
                                      {needsConditionCheck ? <Badge variant="warning">조건 확인 필요</Badge> : null}
                                      {card.inactive ? <Badge variant="neutral">사용 중지</Badge> : null}
                                    </div>
                                  ) : null}
                                  <strong className={cn('truncate text-sm font-bold text-foreground', card.inactive && 'text-muted-foreground line-through')}>{card.label}</strong>
                                  <div className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground tabular-nums">
                                    {activeSelectedOwners.size !== 1 ? (
                                      <Popover>
                                        <PopoverTrigger asChild>
                                          <button
                                            type="button"
                                            aria-label={`소유자: ${card.owner}`}
                                            onClick={(event) => event.stopPropagation()}
                                            className="relative z-20 inline-flex shrink-0 cursor-pointer items-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary"
                                          >
                                            <MemberAvatar name={card.owner} size="xs" mode="icon-hover" />
                                          </button>
                                        </PopoverTrigger>
                                        <PopoverContent side="top" align="start" className="w-auto px-2.5 py-1.5 text-xs font-semibold">
                                          {card.owner}
                                        </PopoverContent>
                                      </Popover>
                                    ) : null}
                                    <span className="truncate">{detailLabel}</span>
                                  </div>
                                </div>
                              </div>
                              <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                            </li>
                          );
                        })}
                      </ul>
                      <table className="hidden w-full table-fixed border-collapse text-sm md:table">
                        <thead className="border-b border-border bg-background text-xs text-muted-foreground">
                          <tr>
                            <th scope="col" className="py-2 pl-4 pr-2 text-left font-medium">
                              카드
                            </th>
                            <th scope="col" className="w-[88px] px-2 py-2 text-left font-medium lg:w-28">
                              소유자
                            </th>
                            <th scope="col" className="w-32 px-2 py-2 text-left font-medium lg:w-40">
                              {value === 'credit' ? '결제일 · 이용기간' : '유형'}
                            </th>
                            <th scope="col" className="w-[126px] px-2 py-2 text-left font-medium lg:w-40">
                              {value === 'credit' ? '결제 계좌' : '출금 계좌'}
                            </th>
                            <th scope="col" className="w-[92px] py-2 pl-2 pr-4 text-right font-medium lg:w-24">
                              관리
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border/80">
                          {groupCards.map((card) => {
                            const needsConditionCheck = !card.inactive && hasUnconfirmedCardCondition(card);
                            const paymentAssetName = findAssetName(card.paymentAccountId);
                            const paymentDayText = card.dueDay === '31' ? '매월 말일' : `매월 ${card.dueDay}일`;
                            const billingPeriod = value === 'credit' ? (card.billingPeriod ?? suggestCardBillingPeriod(card.issuer, card.dueDay)) : undefined;
                            return (
                              <tr key={card.id} className={cn('hover:bg-muted/25', card.inactive && 'bg-muted/25 opacity-75')}>
                                <td className="py-2.5 pl-4 pr-2">
                                  <div className="flex min-w-0 items-center gap-3">
                                    <MiniCardPlate issuer={card.issuer} last4={card.last4} kind={card.kind} inactive={card.inactive} />
                                    <div className="min-w-0 flex-1">
                                      <div className="flex min-w-0 items-center gap-1.5">
                                        <span className={cn('truncate font-semibold', card.inactive && 'text-muted-foreground line-through')} title={card.label}>
                                          {card.label}
                                        </span>
                                        {card.inactive ? (
                                          <Badge variant="neutral" className="shrink-0">
                                            사용 중지
                                          </Badge>
                                        ) : needsConditionCheck ? (
                                          <Badge variant="warning" className="shrink-0">
                                            조건 확인 필요
                                          </Badge>
                                        ) : null}
                                      </div>
                                      <p className="mt-0.5 truncate text-[11px] text-muted-foreground">{card.issuer}</p>
                                    </div>
                                  </div>
                                </td>
                                <td className="px-2 py-2.5 text-xs font-medium">
                                  <MemberAvatar name={card.owner} size="xs" />
                                </td>
                                <td className="px-2 py-2.5">
                                  {value === 'credit' ? (
                                    <>
                                      <p className="truncate text-xs font-medium tabular-nums">{paymentDayText}</p>
                                      {billingPeriod ? (
                                        <p className="mt-0.5 truncate text-[11px] text-muted-foreground tabular-nums" title={billingPeriod}>
                                          {billingPeriod}
                                        </p>
                                      ) : null}
                                    </>
                                  ) : (
                                    <p className="truncate text-xs font-medium">체크카드</p>
                                  )}
                                </td>
                                <td className="px-2 py-2.5 text-xs text-muted-foreground">
                                  <span className="block truncate" title={paymentAssetName}>
                                    {paymentAssetName}
                                  </span>
                                </td>
                                <td className="py-2.5 pl-2 pr-4 text-right">
                                  <Button type="button" size="sm" variant="outline" onClick={() => openCardInfo(card)}>
                                    카드 정보
                                  </Button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* 자산 등록 / 수정 모달 */}
          {assetModal.open ? (
            <SettingsAssetFormOverlay
              key={assetModal.nonce}
              open={assetModal.open}
              onOpenChange={(open) => {
                if (!open) closeAssetModal();
              }}
              editingAsset={editingAsset}
              owners={owners}
              hasConnections={editingAssetHasConnections}
              onSave={handleSaveAsset}
              onToggleStatus={() => void handleToggleAssetStatus()}
              onDelete={() => void handleDeleteAsset()}
            />
          ) : null}

          <AssetDeactivationBlockDialog info={deactivationBlock} onClose={() => setDeactivationBlock(null)} />

          {/* 카드 3단계 등록 모달 */}
          <SettingsCardRegistrationOverlay
            open={cardRegOpen}
            onOpenChange={setCardRegOpen}
            owners={owners}
            assets={visibleAssets}
            onComplete={(newCard) => onCardsChange((prev) => [...prev, newCard])}
          />
        </>
      ) : null}

      {/* 카드 정보 확인 · 수정 */}
      <ResponsiveOverlay
        open={Boolean(cardEditForm && editingCardTarget)}
        onOpenChange={(open) => {
          if (!open) closeCardInfo();
        }}
      >
        {cardEditForm && editingCardTarget ? (
          <ResponsiveOverlayContent size="lg" preventOutsideDismiss={cardInfoEditing}>
            <ResponsiveOverlayHeader>
              <ResponsiveOverlayTitle>{editingCardTarget.label} 카드 정보</ResponsiveOverlayTitle>
              <ResponsiveOverlayDescription>
                {cardInfoEditing ? '수정할 카드 정보를 입력해요.' : `${editingCardTarget.issuer} · ${editingCardTarget.kind === 'credit' ? '신용카드' : '체크카드'} · ${editingCardTarget.owner}`}
              </ResponsiveOverlayDescription>
            </ResponsiveOverlayHeader>
            <ResponsiveOverlayBody sheetClassName="gap-4" dialogClassName="gap-4">
              {cardInfoEditing ? (
                <>
                  <section className="flex flex-col gap-3 rounded-xl border border-border p-3.5 sm:p-4">
                    <h3 className="text-sm font-bold text-foreground">카드 정보</h3>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="flex flex-col gap-1.5 sm:col-span-2">
                        <label htmlFor="edit-card-label" className="text-xs font-semibold text-foreground">
                          카드 표시명
                        </label>
                        <Input
                          id="edit-card-label"
                          value={cardEditForm.label}
                          invalid={cardEditInvalid.has('label')}
                          onChange={(event) => {
                            setCardEditForm((prev) => (prev ? { ...prev, label: event.target.value } : null));
                            clearCardEditInvalid('label');
                          }}
                        />
                      </div>

                      <div className="flex flex-col gap-1.5">
                        <label htmlFor="edit-card-last4" className="text-xs font-semibold text-foreground">
                          마지막 4자리
                        </label>
                        <Input
                          id="edit-card-last4"
                          inputMode="numeric"
                          maxLength={4}
                          className="tabular-nums"
                          value={cardEditForm.last4}
                          invalid={cardEditInvalid.has('last4')}
                          onChange={(event) => {
                            setCardEditForm((prev) => (prev ? { ...prev, last4: event.target.value.replace(/\D/g, '').slice(0, 4) } : null));
                            clearCardEditInvalid('last4');
                          }}
                        />
                      </div>
                      {editingCardTarget.kind === 'credit' ? (
                        <div className="flex flex-col gap-1.5">
                          <span className="text-xs font-semibold text-foreground">결제일</span>
                          <Select
                            value={cardEditForm.dueDay}
                            onValueChange={(next) => {
                              setCardEditForm((prev) => (prev ? { ...prev, dueDay: next } : null));
                              clearCardEditInvalid('dueDay');
                            }}
                          >
                            <SelectTrigger invalid={cardEditInvalid.has('dueDay')}>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {Array.from({ length: 31 }, (_, index) => {
                                const value = String(index + 1);
                                return (
                                  <SelectItem key={value} value={value}>
                                    매월 {value}일
                                  </SelectItem>
                                );
                              })}
                            </SelectContent>
                          </Select>
                        </div>
                      ) : null}

                      {editingCardTarget.kind === 'credit' ? (
                        <div className="flex flex-col gap-1.5">
                          <TransferAccountLabel />
                          <Select
                            value={cardEditForm.transferSourceAccountId}
                            onValueChange={(next) => {
                              setCardEditForm((prev) => (prev ? { ...prev, transferSourceAccountId: next } : null));
                              clearCardEditInvalid('transferSourceAccountId');
                            }}
                          >
                            <SelectTrigger invalid={cardEditInvalid.has('transferSourceAccountId')}>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {activeLiquidAccounts.map((acc) => (
                                <SelectItem key={acc.id} value={acc.id}>
                                  {acc.name} ({acc.owner})
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      ) : null}
                      <div className="flex flex-col gap-1.5">
                        {editingCardTarget.kind === 'credit' ? <PaymentAccountLabel /> : <span className="text-xs font-semibold text-foreground">출금 계좌</span>}
                        <Select
                          value={cardEditForm.paymentAccountId}
                          onValueChange={(next) => {
                            setCardEditForm((prev) => (prev ? { ...prev, paymentAccountId: next } : null));
                            clearCardEditInvalid('paymentAccountId');
                          }}
                        >
                          <SelectTrigger invalid={cardEditInvalid.has('paymentAccountId')}>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {activeLiquidAccounts.map((acc) => (
                              <SelectItem key={acc.id} value={acc.id}>
                                {acc.name} ({acc.owner})
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                  </section>
                </>
              ) : (
                <>
                  <section className="flex flex-col gap-2">
                    <h3 className="text-sm font-bold text-foreground">카드 정보</h3>
                    <div className="rounded-xl border border-border p-3.5 sm:p-4">
                      <dl className="grid grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
                        <div className="flex flex-col gap-0.5 sm:col-span-2">
                          <dt className="text-xs text-muted-foreground">카드 상품명</dt>
                          <dd className="font-medium text-foreground break-keep">{editingCardTarget.productName}</dd>
                        </div>
                        <div className="flex flex-col gap-0.5">
                          <dt className="text-xs text-muted-foreground">마지막 4자리</dt>
                          <dd className="tabular-nums font-medium text-foreground">{editingCardTarget.last4}</dd>
                        </div>
                        {editingCardTarget.kind === 'credit' ? (
                          <div className="flex flex-col gap-0.5">
                            <dt className="text-xs text-muted-foreground">결제일</dt>
                            <dd className="font-medium text-foreground tabular-nums">매월 {editingCardTarget.dueDay}일</dd>
                          </div>
                        ) : null}
                        {editingCardTarget.kind === 'credit' ? (
                          <div className="flex flex-col gap-0.5">
                            <dt className="text-xs text-muted-foreground">청구 대상 기간</dt>
                            <dd className="font-medium text-foreground tabular-nums">
                              {editingCardTarget.billingPeriod || suggestCardBillingPeriod(editingCardTarget.issuer, editingCardTarget.dueDay)}
                            </dd>
                          </div>
                        ) : null}
                        {editingCardTarget.kind === 'credit' ? (
                          <div className="flex flex-col gap-0.5">
                            <dt className="text-xs text-muted-foreground">송금 계좌</dt>
                            <dd className="font-medium text-foreground">{findAssetName(editingCardTarget.transferSourceAccountId)}</dd>
                          </div>
                        ) : null}
                        <div className="flex flex-col gap-0.5">
                          <dt className="text-xs text-muted-foreground">{editingCardTarget.kind === 'credit' ? '결제 계좌' : '출금 계좌'}</dt>
                          <dd className="font-medium text-foreground">{findAssetName(editingCardTarget.paymentAccountId)}</dd>
                        </div>
                      </dl>
                    </div>
                  </section>
                  <section className="flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-foreground">실적 조건</h3>
                      <span className="text-xs text-muted-foreground">확인일 {editingCardTarget.verifiedAt}</span>
                    </div>
                    <div className="flex flex-col gap-3 rounded-xl border border-border p-3.5 sm:p-4">
                      <dl className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
                        <div className="flex justify-between gap-3">
                          <dt className="text-muted-foreground">할인 거래 실적</dt>
                          <dd className="text-right font-medium text-foreground">{editingCardTarget.discountRule}</dd>
                        </div>
                        {editingCardTarget.kind === 'credit' ? (
                          <div className="flex justify-between gap-3">
                            <dt className="text-muted-foreground">할부 실적 반영</dt>
                            <dd className="text-right font-medium text-foreground">{editingCardTarget.installmentRule ?? '확인 필요'}</dd>
                          </div>
                        ) : null}
                        {editingCardTarget.issuedAt ? (
                          <div className="flex justify-between gap-3">
                            <dt className="text-muted-foreground">카드 발급일</dt>
                            <dd className="text-right font-medium text-foreground tabular-nums">{editingCardTarget.issuedAt}</dd>
                          </div>
                        ) : null}
                      </dl>
                      <div className="flex flex-col gap-3">
                        <div className="flex flex-col gap-3">
                          {(() => {
                            const byPeriod = new Map<
                              string,
                              {
                                period: string;
                                isNoCondition: boolean;
                                rollingAvgMonths: number | null;
                                tiers: Map<number, Array<{ benefit: string; limit: number; limitUnit?: '원' | '점' }>>;
                              }
                            >();
                            for (const rule of editingCardTarget.performanceRules) {
                              const periodLabel = formatPerformancePeriodLabel(rule);
                              const existing = byPeriod.get(periodLabel) ?? {
                                period: periodLabel,
                                isNoCondition: rule.period === '실적 조건 없음',
                                rollingAvgMonths: getRollingAverageMonths(rule.period),
                                tiers: new Map()
                              };
                              for (const tier of rule.tiers) {
                                const list = existing.tiers.get(tier.threshold) ?? [];
                                list.push({ benefit: tier.benefit, limit: tier.limit, limitUnit: tier.limitUnit });
                                existing.tiers.set(tier.threshold, list);
                              }
                              byPeriod.set(periodLabel, existing);
                            }
                            return Array.from(byPeriod.values()).map((group) => {
                              const buckets = Array.from(group.tiers.entries()).sort((a, b) => a[0] - b[0]);
                              return (
                                <div key={group.period}>
                                  <h4 className="mb-1.5 text-xs font-bold text-foreground">{group.period}</h4>
                                  <div className="rounded-lg border border-border bg-muted/20 p-2.5">
                                    {group.isNoCondition ? (
                                      <p className="text-xs text-muted-foreground">전월·연간 실적 조건 없이 혜택을 받는 카드예요.</p>
                                    ) : buckets.length > 0 ? (
                                      <div className="flex flex-col gap-1.5">
                                        {buckets.map(([threshold, items]) => {
                                          const visibleItems = items.filter((item) => item.benefit.trim() || item.limit > 0);
                                          return (
                                            <div key={threshold} className="flex flex-col gap-1 rounded-md bg-card px-2.5 py-2 text-xs tabular-nums">
                                              <span className="font-bold text-foreground">
                                                {group.rollingAvgMonths ? `월평균 ${formatWon(threshold)}` : formatWon(threshold)} 이상
                                                {group.rollingAvgMonths ? (
                                                  <span className="ml-1 text-[11px] font-normal text-muted-foreground">
                                                    ({group.rollingAvgMonths}개월 합산 {formatWon(threshold * group.rollingAvgMonths)})
                                                  </span>
                                                ) : null}
                                              </span>
                                              {visibleItems.length > 0 ? (
                                                <ul className="flex flex-col gap-0.5 text-foreground">
                                                  {visibleItems.map((item, idx) => (
                                                    <li key={idx} className="min-w-0 break-keep whitespace-pre-line">
                                                      {item.benefit.trim() || '혜택 제공'}
                                                      {item.limit > 0 ? (
                                                        <span className="text-muted-foreground">
                                                          {' '}
                                                          · 한도 {item.limitUnit === '점' ? `${item.limit.toLocaleString('ko-KR')}점` : formatWon(item.limit)}
                                                        </span>
                                                      ) : null}
                                                    </li>
                                                  ))}
                                                </ul>
                                              ) : null}
                                            </div>
                                          );
                                        })}
                                      </div>
                                    ) : (
                                      <p className="text-xs text-muted-foreground">등록된 실적 단계가 없어요.</p>
                                    )}
                                  </div>
                                </div>
                              );
                            });
                          })()}
                        </div>
                      </div>
                      <div className="flex flex-col gap-1.5">
                        <h4 className="text-xs font-bold text-foreground">실적 제외 조건</h4>
                        <p className="text-sm whitespace-pre-wrap text-foreground">{editingCardTarget.exclusionText || '확인 필요'}</p>
                      </div>
                    </div>
                  </section>
                </>
              )}
              {!cardInfoEditing && <CardBenefitGuide key={editingCardTarget.id} guide={editingCardTarget.benefitGuide} officialUrl={editingCardTarget.officialUrl} />}
            </ResponsiveOverlayBody>
            <ResponsiveOverlayFooter sheetClassName="flex-wrap gap-2">
              {cardInfoEditing ? (
                <>
                  {!reviewCard ? (
                    <div className="mr-auto flex items-center gap-1.5">
                      {editingCardTarget.inactive ? (
                        <>
                          <Button type="button" size="sm" variant="outline" onClick={() => void handleToggleCardStatus(editingCardTarget)}>
                            재사용
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="text-destructive hover:bg-destructive-tint hover:text-destructive"
                            onClick={() => void handleDeleteCard(editingCardTarget)}
                          >
                            삭제
                          </Button>
                        </>
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="text-destructive hover:bg-destructive-tint hover:text-destructive"
                          onClick={() => void handleToggleCardStatus(editingCardTarget)}
                        >
                          사용 중지
                        </Button>
                      )}
                    </div>
                  ) : null}
                  <Button type="button" variant="outline" onClick={cancelCardInfoEdit}>
                    취소
                  </Button>
                  <Button type="button" variant="primary" onClick={handleSaveCardInfo}>
                    저장
                  </Button>
                </>
              ) : (
                <>
                  <Button type="button" variant="outline" onClick={() => setCardInfoEditing(true)}>
                    수정
                  </Button>
                  <Button type="button" variant="primary" onClick={closeCardInfo}>
                    닫기
                  </Button>
                </>
              )}
            </ResponsiveOverlayFooter>
          </ResponsiveOverlayContent>
        ) : null}
      </ResponsiveOverlay>
    </div>
  );
};
