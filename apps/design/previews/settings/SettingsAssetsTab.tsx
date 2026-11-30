'use client';

import {
  FilterMultiSelect,
  ResponsiveOverlay,
  ResponsiveOverlayBody,
  ResponsiveOverlayContent,
  ResponsiveOverlayDescription,
  ResponsiveOverlayFooter,
  ResponsiveOverlayHeader,
  ResponsiveOverlayTitle,
  dialog
} from '@repo/ui-composition';
import { Badge, Button, Checkbox, Input, Popover, PopoverContent, PopoverTrigger, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, cn } from '@repo/ui-core';
import { ChevronRight, CircleHelp, CreditCard, Landmark, Plus } from 'lucide-react';
import { Fragment, useState } from 'react';

import { AssetDeactivationBlockDialog, type AssetDeactivationBlockInfo } from '@/previews/settings/AssetDeactivationBlockDialog';
import { CardPerformanceRulesEditor, normalizePerformanceRules, toDraftPerformanceRules, validatePerformanceRules, type DraftPerformanceRule } from '@/previews/settings/CardPerformanceRulesEditor';
import { PaymentAccountLabel } from '@/previews/settings/PaymentAccountLabel';
import { SettingsAssetFormOverlay, type SettingsAssetSavePayload } from '@/previews/settings/SettingsAssetFormOverlay';
import { SettingsAssetsDesktopList } from '@/previews/settings/SettingsAssetsDesktopList';
import { SettingsAssetsMobileList } from '@/previews/settings/SettingsAssetsMobileList';
import { SettingsCardRegistrationOverlay } from '@/previews/settings/SettingsCardRegistrationOverlay';
import { TransferAccountLabel } from '@/previews/settings/TransferAccountLabel';
import {
  CARD_EXCLUSION_GROUPS,
  expandCardExclusions,
  formatPerformancePeriodLabel,
  formatTierThresholdsSummary,
  getRollingAverageMonths,
  hasUnconfirmedCardCondition,
  needsCardIssuedAt,
  suggestCardBillingPeriod,
  type CardRuleDiscount,
  type CardRuleInstallment,
  type FixedExpenseRuleRecord,
  type FixedIncomeRuleRecord,
  type LedgerAssetRecord,
  type LedgerCardRecord
} from '@/previews/settings/settings-model';
import { CardBenefitGuide } from '@/shared/CardBenefitGuide';
import { MemberAvatar } from '@/shared/MemberAvatar';
import { formatWon } from '@/shared/design-format';
import { showValidationAlert } from '@/shared/design-validation';

const sectionClass = 'rounded-xl border border-border bg-card p-4 sm:p-5';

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
  billingPeriod: string;
};

type CardConditionFormState = {
  id: string;
  discountRule: CardRuleDiscount;
  installmentRule: CardRuleInstallment;
  exclusions: string[];
  performanceRules: DraftPerformanceRule[];
  issuedAt: string;
  exclusionInput: string;
};

export const SettingsAssetsTab = ({
  owners,
  pendingOwners = [],
  assets,
  onAssetsChange,
  cards,
  onCardsChange,
  fixedIncomes,
  fixedExpenses
}: {
  owners: readonly string[];
  pendingOwners?: readonly string[];
  assets: readonly LedgerAssetRecord[];
  onAssetsChange: (updater: (prev: LedgerAssetRecord[]) => LedgerAssetRecord[]) => void;
  cards: readonly LedgerCardRecord[];
  onCardsChange: (updater: (prev: LedgerCardRecord[]) => LedgerCardRecord[]) => void;
  fixedIncomes: readonly FixedIncomeRuleRecord[];
  fixedExpenses: readonly FixedExpenseRuleRecord[];
}) => {
  const [assetModal, setAssetModal] = useState<AssetModalState>({ open: false, assetId: null, nonce: 0 });
  const [selectedOwners, setSelectedOwners] = useState<Set<string>>(() => new Set());
  const [deactivationBlock, setDeactivationBlock] = useState<AssetDeactivationBlockInfo | null>(null);
  const activeSelectedOwners = new Set(Array.from(selectedOwners).filter((owner) => owners.includes(owner)));
  const [cardRegOpen, setCardRegOpen] = useState(false);
  const [cardEditForm, setCardEditForm] = useState<CardEditFormState | null>(null);
  const [cardEditInvalid, setCardEditInvalid] = useState<Set<string>>(() => new Set());
  const [cardInfoEditing, setCardInfoEditing] = useState(false);
  const [conditionDraft, setConditionDraft] = useState<CardConditionFormState | null>(null);
  const [conditionInvalid, setConditionInvalid] = useState<Set<string>>(() => new Set());

  const findAssetName = (assetId: string) => assets.find((item) => item.id === assetId)?.name ?? '계좌 확인 필요';
  const visibleAssets = assets.filter((item) => !item.deletedAt);
  const visibleCards = cards.filter((card) => !card.deletedAt);
  const filteredVisibleAssets = activeSelectedOwners.size === 0 ? visibleAssets : visibleAssets.filter((item) => activeSelectedOwners.has(item.owner));
  const activeLiquidAccounts = visibleAssets.filter((item) => !item.inactive && item.group === 'cash-liquid' && item.typeLabel !== '현금');
  const hasLivingAccount = activeLiquidAccounts.some((item) => item.includeInLivingBudget);
  const editingAsset = assetModal.assetId ? (assets.find((item) => item.id === assetModal.assetId) ?? null) : null;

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
            includeInLivingBudget: payload.includeInLivingBudget,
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
          includeInLivingBudget: payload.includeInLivingBudget,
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
      dueDay: card.dueDay,
      billingPeriod: card.kind === 'credit' ? (card.billingPeriod ?? suggestCardBillingPeriod(card.issuer, card.dueDay)) : ''
    });
    setConditionDraft({
      id: card.id,
      discountRule: card.discountRule,
      installmentRule: card.installmentRule ?? '첫 달 전체 승인금액',
      exclusions: expandCardExclusions(card.exclusions),
      performanceRules: toDraftPerformanceRules(card.performanceRules),
      issuedAt: card.issuedAt ?? '',
      exclusionInput: ''
    });
    setConditionInvalid(new Set());
  };

  const openCardInfo = (card: LedgerCardRecord) => {
    initializeCardInfoDraft(card);
    setCardInfoEditing(false);
  };

  const closeCardInfo = () => {
    setCardEditForm(null);
    setConditionDraft(null);
    setCardInfoEditing(false);
    setCardEditInvalid(new Set());
    setConditionInvalid(new Set());
  };

  const cancelCardInfoEdit = () => {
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
    if (!cardEditForm || !conditionDraft) return;
    const editingCard = cards.find((item) => item.id === cardEditForm.id);
    if (!editingCard) return;

    const errors: string[] = [];
    const nextCardInvalid = new Set<string>();
    const nextConditionInvalid = new Set<string>();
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

    const rulesValidation = validatePerformanceRules(conditionDraft.performanceRules, conditionDraft.issuedAt);
    rulesValidation.invalidFields.forEach((field) => nextConditionInvalid.add(field));
    errors.push(...rulesValidation.errors);
    if (errors.length > 0) {
      setCardEditInvalid(nextCardInvalid);
      setConditionInvalid(nextConditionInvalid);
      void showValidationAlert(errors, '저장할 수 없어요');
      return;
    }

    const knownExclusions = new Set(CARD_EXCLUSION_GROUPS.flatMap((group) => group.items));
    const exclusions = [...new Set(conditionDraft.exclusions)];
    const currentExclusions = expandCardExclusions(editingCard.exclusions);
    const normalizedRules = normalizePerformanceRules(conditionDraft.performanceRules);
    const nextIssuedAt = needsCardIssuedAt(normalizedRules) ? conditionDraft.issuedAt.trim() || undefined : undefined;
    const hasConditionChanges =
      conditionDraft.discountRule !== editingCard.discountRule ||
      (editingCard.kind === 'credit' && conditionDraft.installmentRule !== (editingCard.installmentRule ?? '첫 달 전체 승인금액')) ||
      JSON.stringify(exclusions) !== JSON.stringify(currentExclusions) ||
      JSON.stringify(normalizedRules) !== JSON.stringify(editingCard.performanceRules) ||
      nextIssuedAt !== editingCard.issuedAt;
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
              billingPeriod: item.kind === 'credit' ? cardEditForm.billingPeriod.trim() || suggestCardBillingPeriod(item.issuer, cardEditForm.dueDay) : undefined,
              issuedAt: nextIssuedAt,
              discountRule: conditionDraft.discountRule,
              installmentRule: item.kind === 'credit' ? conditionDraft.installmentRule : undefined,
              exclusions,
              exclusionDetails: Object.fromEntries(Object.entries(item.exclusionDetails ?? {}).filter(([key]) => exclusions.includes(key))),
              customExclusions: exclusions.filter((exclusion) => !knownExclusions.has(exclusion)),
              performanceRules: normalizedRules,
              conditionSource: hasConditionChanges ? 'personal' : item.conditionSource
            }
          : item
      )
    );
    closeCardInfo();
  };

  const addConditionExclusion = () => {
    if (!conditionDraft) return;
    const value = conditionDraft.exclusionInput.trim();
    const knownExclusions = CARD_EXCLUSION_GROUPS.flatMap((group) => group.items);
    if (!value || knownExclusions.includes(value) || conditionDraft.exclusions.includes(value)) {
      void showValidationAlert([value ? '이미 등록된 제외 항목이에요.' : '제외 항목을 입력해 주세요.'], '추가할 수 없어요');
      return;
    }
    setConditionDraft((prev) => (prev ? { ...prev, exclusions: [...prev.exclusions, value], exclusionInput: '' } : null));
  };

  const editingCardTarget = cardEditForm ? (cards.find((item) => item.id === cardEditForm.id) ?? null) : null;

  return (
    <div className="flex flex-col gap-5">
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
          <div className="flex shrink-0 items-center gap-1.5">
            <FilterMultiSelect
              label="구성원"
              options={owners}
              selected={activeSelectedOwners}
              onChange={setSelectedOwners}
              renderOption={(option) => <MemberAvatar name={option} size="xs" />}
              align="end"
              variant="ghost"
              className="min-h-8 max-w-28 px-2 md:max-w-44 md:px-2.5"
            />
            <Button type="button" variant="primary" size="sm" onClick={openCreateAsset}>
              <Plus className="size-4" /> 자산 등록
            </Button>
          </div>
        </div>

        <SettingsAssetsMobileList assets={filteredVisibleAssets} showOwnerOnRows={activeSelectedOwners.size !== 1} isFiltered={activeSelectedOwners.size > 0} onEditAsset={openEditAsset} />
        <SettingsAssetsDesktopList
          assets={filteredVisibleAssets}
          cards={visibleCards}
          fixedIncomes={fixedIncomes}
          fixedExpenses={fixedExpenses}
          isFiltered={activeSelectedOwners.size > 0}
          onEditAsset={openEditAsset}
        />
      </section>

      {/* 카드 섹션 */}
      <section className={sectionClass} aria-label="카드 목록 관리">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <CreditCard aria-hidden="true" className="size-4 text-primary" />
            <h2 className="text-base font-bold">카드</h2>
            <Badge variant="count" className="tabular-nums">
              {visibleCards.length}
            </Badge>
            <Popover>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  aria-label="카드 관리 안내"
                  className="-my-1 inline-flex size-6 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                >
                  <CircleHelp aria-hidden="true" className="size-3.5" />
                </button>
              </PopoverTrigger>
              <PopoverContent align="start" className="w-[min(18rem,calc(100vw-2rem))] p-3 text-xs leading-relaxed text-foreground break-keep">
                여기에서는 카드 표시명, 마지막 4자리, 결제·송금 계좌와 실적 조건을 관리해요. 월별 이용 실적과 단계별 달성 현황은 결산에서 확인할 수 있어요.
              </PopoverContent>
            </Popover>
          </div>
          <Button type="button" variant="primary" size="sm" disabled={!hasLivingAccount} onClick={() => setCardRegOpen(true)}>
            <Plus className="size-4" /> 카드 등록
          </Button>
        </div>
        {!hasLivingAccount ? (
          <p className="mb-4 rounded-lg border border-border bg-muted/35 px-3 py-2 text-xs text-muted-foreground break-keep">생활비로 사용하는 계좌를 1개 이상 등록하면 카드를 등록할 수 있어요.</p>
        ) : null}

        <div className="flex flex-col">
          {owners.map((ownerName, index) => {
            const ownedCards = visibleCards.filter((card) => card.owner === ownerName).sort((left, right) => Number(left.inactive) - Number(right.inactive));
            return (
              <Fragment key={ownerName}>
                {index > 0 ? <div aria-hidden="true" className="mx-2 my-5 h-px bg-border-strong" /> : null}
                <div className="flex flex-col gap-4 rounded-xl border border-border-strong/70 bg-muted/20 p-4 sm:p-5">
                  <div className="flex items-center gap-2">
                    <MemberAvatar name={ownerName} size="sm" mode="icon-hover" />
                    <h3 className="text-sm font-bold text-foreground">{ownerName}</h3>
                    {pendingOwners.includes(ownerName) ? <Badge variant="warning">초대중</Badge> : null}
                    <Badge variant="neutral" className="tabular-nums">
                      {ownedCards.length}장
                    </Badge>
                  </div>

                  {ownedCards.length === 0 ? (
                    <p className="py-2 text-xs text-muted-foreground">등록된 카드가 없어요.</p>
                  ) : (
                    <div className="grid grid-cols-1 gap-3">
                      {ownedCards.map((card) => {
                        const needsConditionCheck = !card.inactive && hasUnconfirmedCardCondition(card);
                        const billingPeriod = card.kind === 'credit' ? card.billingPeriod || suggestCardBillingPeriod(card.issuer, card.dueDay) : '';
                        const showSeparateTransferAccount = card.kind === 'credit' && card.transferSourceAccountId !== card.paymentAccountId;
                        return (
                          <article key={card.id} className="relative flex flex-col justify-between gap-3 rounded-xl border border-border-strong bg-card p-3.5">
                            <button
                              type="button"
                              aria-label={`${card.label} 카드 정보`}
                              className="absolute inset-0 z-10 cursor-pointer rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary md:hidden"
                              onClick={() => openCardInfo(card)}
                            />
                            <div className="flex flex-col gap-2.5">
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex min-w-0 flex-col gap-1.5">
                                  {needsConditionCheck || card.inactive ? (
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      {needsConditionCheck ? <Badge variant="warning">조건 확인 필요</Badge> : null}
                                      {card.inactive ? <Badge variant="neutral">사용 중지</Badge> : null}
                                    </div>
                                  ) : null}
                                  <strong className={cn('text-sm font-bold text-foreground break-keep', card.inactive && 'text-muted-foreground line-through')}>{card.label}</strong>
                                  <p className="text-xs text-muted-foreground break-keep">
                                    {card.issuer} · {card.kind === 'credit' ? '신용카드' : '체크카드'} · <span className="tabular-nums">{card.last4}</span>
                                  </p>
                                </div>
                                <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground md:hidden" />
                                <Button type="button" size="sm" variant="outline" className="hidden shrink-0 md:inline-flex" onClick={() => openCardInfo(card)}>
                                  카드 정보
                                </Button>
                              </div>

                              <div className="text-xs">
                                <dl className="grid grid-cols-1 gap-1.5">
                                  {card.kind === 'credit' ? (
                                    <div className="flex items-baseline justify-between gap-2">
                                      <dt className="shrink-0 text-muted-foreground">결제일</dt>
                                      <dd className="flex flex-wrap items-baseline justify-end gap-x-1 text-right font-medium text-foreground tabular-nums break-keep">
                                        <span>매월 {card.dueDay}일</span>
                                        {billingPeriod ? <span className="text-[11px] font-normal text-muted-foreground">({billingPeriod})</span> : null}
                                      </dd>
                                    </div>
                                  ) : null}
                                  {showSeparateTransferAccount ? (
                                    <div className="flex items-center justify-between gap-2">
                                      <dt className="shrink-0 text-muted-foreground">송금 계좌</dt>
                                      <dd className="truncate font-medium text-foreground">{findAssetName(card.transferSourceAccountId)}</dd>
                                    </div>
                                  ) : null}
                                  <div className="flex items-center justify-between gap-2">
                                    <dt className="shrink-0 text-muted-foreground">{card.kind === 'credit' ? '결제 계좌' : '출금 계좌'}</dt>
                                    <dd className="truncate font-medium text-foreground">{findAssetName(card.paymentAccountId)}</dd>
                                  </div>
                                </dl>
                                <div className="mt-1.5 flex items-start justify-between gap-1">
                                  <h3 className="shrink-0 text-xs leading-5 font-normal text-muted-foreground">실적 기준</h3>
                                  <dl className="flex min-w-0 flex-col gap-1.5">
                                    {card.performanceRules.map((rule) => (
                                      <div key={rule.id} className="flex flex-wrap items-center justify-end gap-x-1 gap-y-1">
                                        <dt>
                                          <Badge variant="neutral" className="px-1.5 text-[10px] sm:px-2 sm:text-[11px]">
                                            {formatPerformancePeriodLabel(rule)}
                                          </Badge>
                                        </dt>
                                        {rule.period !== '실적 조건 없음' ? (
                                          <dd className="text-right text-[11px] font-medium text-foreground tabular-nums break-keep sm:text-xs">
                                            {rule.tiers.length ? formatTierThresholdsSummary(rule.tiers) : '단계 미설정'}
                                          </dd>
                                        ) : null}
                                      </div>
                                    ))}
                                  </dl>
                                </div>
                              </div>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  )}
                </div>
              </Fragment>
            );
          })}
        </div>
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
      <SettingsCardRegistrationOverlay open={cardRegOpen} onOpenChange={setCardRegOpen} owners={owners} assets={visibleAssets} onComplete={(newCard) => onCardsChange((prev) => [...prev, newCard])} />

      {/* 카드 정보 확인 · 수정 */}
      <ResponsiveOverlay
        open={Boolean(cardEditForm && editingCardTarget)}
        onOpenChange={(open) => {
          if (!open) closeCardInfo();
        }}
      >
        {cardEditForm && conditionDraft && editingCardTarget ? (
          <ResponsiveOverlayContent size="lg">
            <ResponsiveOverlayHeader>
              <ResponsiveOverlayTitle>{editingCardTarget.label} 카드 정보</ResponsiveOverlayTitle>
              <ResponsiveOverlayDescription>
                {editingCardTarget.issuer} · {editingCardTarget.kind === 'credit' ? '신용카드' : '체크카드'} · {editingCardTarget.owner}
              </ResponsiveOverlayDescription>
            </ResponsiveOverlayHeader>
            <ResponsiveOverlayBody sheetClassName="gap-4" dialogClassName="gap-4">
              {cardInfoEditing ? (
                <>
                  <section className="flex flex-col gap-3 rounded-xl border border-border p-3.5 sm:p-4">
                    <h3 className="text-sm font-bold text-foreground">카드 정보</h3>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="flex flex-col gap-1.5 sm:col-span-2">
                        <span className="text-xs font-semibold text-foreground">카드 상품명</span>
                        <p className="text-sm text-muted-foreground break-keep">{editingCardTarget.productName}</p>
                      </div>
                      <div className="flex flex-col gap-1.5">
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
                          마지막 4자리 (필수)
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
                              setCardEditForm((prev) => (prev ? { ...prev, dueDay: next, billingPeriod: suggestCardBillingPeriod(editingCardTarget.issuer, next) } : null));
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
                          <label htmlFor="edit-card-billing-period" className="text-xs font-semibold text-foreground">
                            청구 대상 기간
                          </label>
                          <Input
                            id="edit-card-billing-period"
                            placeholder="예: 전월 1일~말일"
                            value={cardEditForm.billingPeriod}
                            onChange={(event) => {
                              setCardEditForm((prev) => (prev ? { ...prev, billingPeriod: event.target.value } : null));
                            }}
                          />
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

                  <section className="flex flex-col gap-4 rounded-xl border border-border p-3.5 sm:p-4">
                    <h3 className="text-sm font-bold text-foreground">실적 조건</h3>
                    <div className={cn('grid grid-cols-1 gap-3', editingCardTarget.kind === 'credit' && 'sm:grid-cols-2')}>
                      <div className="flex flex-col gap-1.5">
                        <span className="text-xs font-semibold text-foreground">할인 거래 실적</span>
                        <Select value={conditionDraft.discountRule} onValueChange={(next) => setConditionDraft((prev) => (prev ? { ...prev, discountRule: next as CardRuleDiscount } : null))}>
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="거래 전체 제외">거래 전체 제외</SelectItem>
                            <SelectItem value="할인액만 제외">할인액만 제외</SelectItem>
                            <SelectItem value="전액 인정">전액 인정</SelectItem>
                            <SelectItem value="확인 필요">확인 필요</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      {editingCardTarget.kind === 'credit' ? (
                        <div className="flex flex-col gap-1.5">
                          <span className="text-xs font-semibold text-foreground">할부 실적 반영</span>
                          <Select
                            value={conditionDraft.installmentRule}
                            onValueChange={(next) => setConditionDraft((prev) => (prev ? { ...prev, installmentRule: next as CardRuleInstallment } : null))}
                          >
                            <SelectTrigger>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="첫 달 전체 승인금액">첫 달 전체 승인금액</SelectItem>
                              <SelectItem value="매월 납부금액">매월 납부금액</SelectItem>
                              <SelectItem value="확인 필요">확인 필요</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      ) : null}
                    </div>

                    <CardPerformanceRulesEditor
                      rules={conditionDraft.performanceRules}
                      onChange={(nextRules) => setConditionDraft((prev) => (prev ? { ...prev, performanceRules: nextRules } : null))}
                      issuedAt={conditionDraft.issuedAt}
                      onIssuedAtChange={(nextIssuedAt) => setConditionDraft((prev) => (prev ? { ...prev, issuedAt: nextIssuedAt } : null))}
                      invalidFields={conditionInvalid}
                      onClearInvalid={(key) => {
                        setConditionInvalid((prev) => {
                          if (!prev.has(key)) return prev;
                          const next = new Set(prev);
                          next.delete(key);
                          return next;
                        });
                      }}
                    />

                    <div className="flex flex-col gap-2.5">
                      <div>
                        <h4 className="text-xs font-bold text-foreground">실적 제외 항목</h4>
                        <p className="text-xs text-muted-foreground">선택한 항목은 카드 실적에서 제외해요.</p>
                      </div>
                      <div className="flex flex-col gap-3">
                        {[
                          ...CARD_EXCLUSION_GROUPS,
                          ...(conditionDraft.exclusions.some((item) => !CARD_EXCLUSION_GROUPS.some((group) => group.items.includes(item)))
                            ? [{ group: '직접 추가', items: conditionDraft.exclusions.filter((item) => !CARD_EXCLUSION_GROUPS.some((group) => group.items.includes(item))) }]
                            : [])
                        ].map((group) => (
                          <div key={group.group} className="rounded-lg border border-border p-3">
                            <p className="mb-2 text-xs font-semibold text-muted-foreground">{group.group}</p>
                            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                              {group.items.map((item) => (
                                <Checkbox
                                  key={item}
                                  label={item}
                                  checked={conditionDraft.exclusions.includes(item)}
                                  onCheckedChange={(checked) =>
                                    setConditionDraft((prev) =>
                                      prev ? { ...prev, exclusions: checked === true ? [...prev.exclusions, item] : prev.exclusions.filter((entry) => entry !== item) } : null
                                    )
                                  }
                                />
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                      <div className="flex items-center gap-2">
                        <Input
                          placeholder="목록에 없는 제외 항목 직접 입력"
                          value={conditionDraft.exclusionInput}
                          onChange={(event) => setConditionDraft((prev) => (prev ? { ...prev, exclusionInput: event.target.value } : null))}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter') {
                              event.preventDefault();
                              addConditionExclusion();
                            }
                          }}
                        />
                        <Button type="button" variant="outline" size="md" className="shrink-0" onClick={addConditionExclusion}>
                          추가
                        </Button>
                      </div>
                    </div>
                  </section>
                </>
              ) : (
                <>
                  <section className="flex flex-col gap-3 rounded-xl border border-border p-3.5 sm:p-4">
                    <h3 className="text-sm font-bold text-foreground">카드 정보</h3>
                    <dl className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
                      <div className="flex justify-between gap-3 sm:col-span-2">
                        <dt className="shrink-0 text-muted-foreground">카드 상품명</dt>
                        <dd className="text-right font-medium text-foreground break-keep">{editingCardTarget.productName}</dd>
                      </div>
                      <div className="flex justify-between gap-3">
                        <dt className="text-muted-foreground">카드 표시명</dt>
                        <dd className="text-right font-medium text-foreground">{editingCardTarget.label}</dd>
                      </div>
                      <div className="flex justify-between gap-3">
                        <dt className="text-muted-foreground">마지막 4자리</dt>
                        <dd className="tabular-nums font-medium text-foreground">{editingCardTarget.last4}</dd>
                      </div>
                      {editingCardTarget.kind === 'credit' ? (
                        <div className="flex justify-between gap-3">
                          <dt className="text-muted-foreground">결제일</dt>
                          <dd className="font-medium text-foreground tabular-nums">매월 {editingCardTarget.dueDay}일</dd>
                        </div>
                      ) : null}
                      {editingCardTarget.kind === 'credit' ? (
                        <div className="flex justify-between gap-3">
                          <dt className="text-muted-foreground">청구 대상 기간</dt>
                          <dd className="text-right font-medium text-foreground tabular-nums">
                            {editingCardTarget.billingPeriod || suggestCardBillingPeriod(editingCardTarget.issuer, editingCardTarget.dueDay)}
                          </dd>
                        </div>
                      ) : null}
                      {editingCardTarget.kind === 'credit' ? (
                        <div className="flex justify-between gap-3">
                          <dt className="text-muted-foreground">송금 계좌</dt>
                          <dd className="text-right font-medium text-foreground">{findAssetName(editingCardTarget.transferSourceAccountId)}</dd>
                        </div>
                      ) : null}
                      <div className="flex justify-between gap-3">
                        <dt className="text-muted-foreground">{editingCardTarget.kind === 'credit' ? '결제 계좌' : '출금 계좌'}</dt>
                        <dd className="text-right font-medium text-foreground">{findAssetName(editingCardTarget.paymentAccountId)}</dd>
                      </div>
                    </dl>
                  </section>
                  <section className="flex flex-col gap-3 rounded-xl border border-border p-3.5 sm:p-4">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-foreground">실적 조건</h3>
                      <span className="text-xs text-muted-foreground">확인일 {editingCardTarget.verifiedAt}</span>
                    </div>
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
                    <div className="flex flex-col gap-2">
                      <h4 className="text-xs font-bold text-foreground">실적 기준 · 단계</h4>
                      <div className="flex flex-col gap-2.5">
                        {editingCardTarget.performanceRules.map((rule, ruleIndex) => {
                          const rollingAvgMonths = getRollingAverageMonths(rule.period);
                          return (
                            <div key={rule.id} className="flex flex-col gap-2 rounded-lg border border-border bg-muted/20 p-3">
                              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                <span className="font-bold text-foreground">{editingCardTarget.performanceRules.length > 1 ? `실적 기준 ${ruleIndex + 1}` : '실적 산정 기간'}</span>
                                <Badge variant={rule.period === '실적 조건 없음' ? 'neutral' : 'wine'}>{formatPerformancePeriodLabel(rule)}</Badge>
                              </div>
                              {rule.period === '실적 조건 없음' ? (
                                <p className="text-xs text-muted-foreground">전월·연간 실적 조건 없이 혜택을 받는 카드예요.</p>
                              ) : rule.tiers.length > 0 ? (
                                <div className="flex flex-col gap-1.5">
                                  {rule.tiers.map((tier, index) => (
                                    <div key={tier.id} className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 rounded-md bg-card px-2.5 py-1.5 text-xs tabular-nums">
                                      <span className="font-semibold text-foreground">{index + 1}단계</span>
                                      <span className="text-right font-medium text-foreground">
                                        {rollingAvgMonths ? `월평균 ${formatWon(tier.threshold)}` : formatWon(tier.threshold)} 이상
                                        {rollingAvgMonths ? (
                                          <span className="ml-1 text-[11px] font-normal text-muted-foreground">
                                            ({rollingAvgMonths}개월 합산 {formatWon(tier.threshold * rollingAvgMonths)})
                                          </span>
                                        ) : null}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <p className="text-xs text-muted-foreground">등록된 실적 단계가 없어요.</p>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <h4 className="text-xs font-bold text-foreground">실적 제외 항목</h4>
                      {conditionDraft.exclusions.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {conditionDraft.exclusions.map((item) => (
                            <Badge key={item} variant="neutral">
                              {item}
                            </Badge>
                          ))}
                        </div>
                      ) : (
                        <p className="text-sm text-muted-foreground">제외 항목 없음</p>
                      )}
                    </div>
                  </section>
                </>
              )}
              {!cardInfoEditing && <CardBenefitGuide key={editingCardTarget.id} guide={editingCardTarget.benefitGuide} officialUrl={editingCardTarget.officialUrl} />}
            </ResponsiveOverlayBody>
            <ResponsiveOverlayFooter sheetClassName="flex-wrap gap-2">
              {cardInfoEditing ? (
                <>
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
