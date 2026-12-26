import { CARD_RULE_PERIOD_OPTIONS, type CardInstallmentRule, type CardRulePeriod } from '@repo/domain';

export { CARD_RULE_PERIOD_OPTIONS, type CardInstallmentRule, type CardRulePeriod };

export type CardDetailsFormValue = {
  name: string;
  ownerMemberId: string;
  lastFour: string;
  paymentAssetId: string;
  fundingAssetId: string;
  paymentDay: string;
  annualFeeMonth: string;
};

export type AssetDetailsFormValue = {
  kind: string;
  subtype: string;
  ownerMemberId: string;
  name: string;
  institution: string;
  memo: string;
};

export type AssetDeactivationBlockInfo = {
  action: 'deactivate' | 'delete';
  assetName: string;
  currentBalance: number;
  connectedCards: string[];
  connectedFixedIncomes: string[];
  connectedFixedExpenses: string[];
  futureInstallmentCount?: number;
};

export type DraftPerformanceTier = {
  id: string;
  threshold: number | null;
  benefit: string;
};

export type DraftPerformanceRule = {
  id: string;
  period: CardRulePeriod;
  anchorMonth: number | null;
  tiers: DraftPerformanceTier[];
};

export type ManualDraftState = {
  stage: 'files' | 'review';
  files: File[];
  sourceText: string;
  isDragging: boolean;
  name: string;
  issuer: string;
  customIssuer: string;
  cardType: '' | 'credit' | 'debit';
  installmentRule: CardInstallmentRule;
  rules: DraftPerformanceRule[];
  exclusionText: string;
  benefitDescription: string;
};
