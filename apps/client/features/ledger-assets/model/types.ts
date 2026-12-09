export type CardDetailsFormValue = {
  name: string;
  ownerMemberId: string;
  lastFour: string;
  paymentAssetId: string;
  fundingAssetId: string;
  paymentDay: string;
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
  assetName: string;
  currentBalance: number;
  connectedCards: string[];
  connectedFixedIncomes: string[];
  connectedFixedExpenses: string[];
};

export const CARD_RULE_PERIOD_OPTIONS = [
  '실적 조건 없음',
  '전월 1일~말일',
  '당월 1일~말일',
  '최근 3개월 월평균',
  '직전 3개월 월평균',
  '달력 분기 누적',
  '직전 분기 실적',
  '달력 연간 누적',
  '카드 발급일 기준 연간',
  '기준월 기준 연간'
] as const;

export type CardRulePeriod = (typeof CARD_RULE_PERIOD_OPTIONS)[number];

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
  rules: DraftPerformanceRule[];
  exclusionText: string;
  benefitDescription: string;
};
