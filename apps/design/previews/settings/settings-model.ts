import { ASSET_GROUP_ORDER, type AssetGroupKey, type AssetMarketQuote } from '@/previews/assets/assets-model';
import { createIncomeLines, type IncomeDetails, type IncomeKind, type IncomeLine } from '@/previews/income/income-model';
import type { CardBenefitGuideItem } from '@/shared/CardBenefitGuide';
import type { CategoryIconKey } from '@/shared/CategoryIcon';
import { KB_EASY_SHOPPING_GUIDE, KB_EASY_SHOPPING_URL } from '@/shared/card-benefit-examples';
import { CASH_CURRENCY_OPTIONS, FX_CURRENCY_OPTIONS } from '@/shared/currency-options';
import type { ExpenseTaxInfo } from '@/shared/expense-form/expense-form-model';

export { CASH_CURRENCY_OPTIONS, FX_CURRENCY_OPTIONS };

export type SettingTabKey = 'assets' | 'fixed' | 'budget' | 'ledger';

export const SETTING_MENUS: ReadonlyArray<{ value: SettingTabKey; label: string; href: `/preview/settings/${SettingTabKey}` }> = [
  { value: 'assets', label: '자산 · 카드', href: '/preview/settings/assets' },
  { value: 'fixed', label: '고정 수입 · 지출', href: '/preview/settings/fixed' },
  { value: 'budget', label: '분류 · 예산', href: '/preview/settings/budget' },
  { value: 'ledger', label: '가계부 관리', href: '/preview/settings/ledger' }
];

export const extractPreviewQuery = (resolved: { embed?: string; standalone?: string; vp?: string }): string => {
  const params = new URLSearchParams();
  if (resolved.embed === '1') params.set('embed', '1');
  if (resolved.standalone === '1') params.set('standalone', '1');
  if (resolved.vp) params.set('vp', resolved.vp);
  return params.toString();
};

export const buildPreviewHref = (path: string, previewQuery?: string, extraParams?: Record<string, string>): string => {
  const params = new URLSearchParams(previewQuery || '');
  if (extraParams) {
    for (const [key, value] of Object.entries(extraParams)) {
      params.set(key, value);
    }
  }
  const qs = params.toString();
  return qs ? `${path}?${qs}` : path;
};

export type LedgerAssetRecord = {
  id: string;
  name: string;
  institution: string;
  group: AssetGroupKey;
  typeLabel: string;
  currency?: string;
  owner: string;
  includeInLivingBudget: boolean;
  currentBalance: number;
  counterparty?: string;
  memo?: string;
  marketQuote?: AssetMarketQuote;
  inactive: boolean;
  deletedAt?: string;
  updatedAt: string;
};

export const GOLD_UNIT_OPTIONS: ReadonlyArray<{ unit: string; label: string; ratePerUnit: number }> = [
  { unit: '돈', label: '돈 (3.75g)', ratePerUnit: 465000 },
  { unit: 'g', label: 'g (그램)', ratePerUnit: 124000 }
];

export const getReferenceRateForUnit = (kind: 'fx' | 'gold', unitLabel: string): number => {
  if (kind === 'fx') {
    if (unitLabel === 'KRW') return 1;
    return FX_CURRENCY_OPTIONS.find((item) => item.code === unitLabel)?.ratePerUnit ?? 1385;
  }
  return GOLD_UNIT_OPTIONS.find((item) => item.unit === unitLabel)?.ratePerUnit ?? 465000;
};

export const ASSET_SUBTYPE_OPTIONS: Record<AssetGroupKey, readonly string[]> = {
  'cash-liquid': ['일반계좌', '현금'],
  'savings-invest': ['예·적금', '투자상품', '연금', '외화 계좌', '금 통장', '금 실물', '부동산'],
  'loan-deposit': ['임차 보증금', '대여금'],
  debt: ['대출', '차입금', '임대 보증금', '기타 부채']
};

/** 소프트 삭제된 항목을 제외한 자산을 구분 순서대로 묶고 각 구분 내 사용 중지 항목을 하단으로 정렬한다. */
export const groupSettingsAssets = (assets: readonly LedgerAssetRecord[]) =>
  ASSET_GROUP_ORDER.map((meta) => ({
    meta,
    items: assets.filter((item) => !item.deletedAt && item.group === meta.key).sort((a, b) => Number(a.inactive) - Number(b.inactive))
  })).filter(({ items }) => items.length > 0);

export type CardKind = 'credit' | 'debit';

export type CardConditionSource = 'public-verified' | 'official-pending' | 'ai-pending' | 'personal';
export type CardRulePeriod =
  | '전월 1일~말일'
  | '실적 조건 없음'
  | '직전 3개월 합산'
  | '직전 6개월 합산'
  | '직전 12개월 합산'
  | '직전 3개월 월평균'
  | '직전 6개월 월평균'
  | '1월~12월 기준 연간'
  | '기준월 기준 연간'
  | '카드 발급일 기준 연간';

export const CARD_RULE_PERIOD_OPTIONS: readonly CardRulePeriod[] = [
  '전월 1일~말일',
  '실적 조건 없음',
  '직전 3개월 합산',
  '직전 6개월 합산',
  '직전 12개월 합산',
  '직전 3개월 월평균',
  '직전 6개월 월평균',
  '1월~12월 기준 연간',
  '기준월 기준 연간',
  '카드 발급일 기준 연간'
] as const;

export type CardRuleDiscount = '거래 전체 제외' | '할인액만 제외' | '전액 인정' | '확인 필요';
export type CardRuleInstallment = '첫 달 전체 승인금액' | '매월 납부금액' | '확인 필요';

export type CardTierConfig = {
  id: string;
  threshold: number;
  benefit: string;
  limit: number;
  limitUnit?: '원' | '점';
};

export type CardPerformanceRule = {
  id: string;
  period: CardRulePeriod;
  /** `기준월 기준 연간`일 때 사용하는 기준월 (1~12, 예: 발급 확정월 · 연회비 청구월) */
  anchorMonth?: number;
  tiers: CardTierConfig[];
};

export type CardProductTemplate = {
  id: string;
  name: string;
  issuer: string;
  kind: CardKind;
  edition: string;
  source: 'public-verified' | 'official-pending' | 'ai-pending';
  officialUrl?: string;
  verifiedAt: string;
  discountRule: CardRuleDiscount;
  installmentRule?: CardRuleInstallment;
  exclusions: string[];
  exclusionDetails?: Record<string, string>;
  performanceRules: Array<{
    period: CardRulePeriod;
    anchorMonth?: number;
    tiers: Omit<CardTierConfig, 'id'>[];
  }>;
  benefitGuide?: CardBenefitGuideItem[];
};

export type LedgerCardRecord = {
  id: string;
  productId: string;
  productName: string;
  issuer: string;
  kind: CardKind;
  edition: string;
  label: string;
  last4: string;
  owner: string;
  paymentAccountId: string;
  transferSourceAccountId: string;
  dueDay: string;
  billingPeriod?: string;
  issuedAt?: string;
  officialUrl?: string;
  inactive: boolean;
  deletedAt?: string;
  conditionSource: CardConditionSource;
  verifiedAt: string;
  discountRule: CardRuleDiscount;
  installmentRule?: CardRuleInstallment;
  exclusions: string[];
  exclusionDetails?: Record<string, string>;
  customExclusions: string[];
  performanceRules: CardPerformanceRule[];
  benefitGuide?: CardBenefitGuideItem[];
};

export const CARD_ISSUER_OPTIONS = ['KB국민카드', '신한카드', '삼성카드', '현대카드', '롯데카드', '하나카드', '우리카드', 'NH농협카드', 'BC카드', '예시 카드사', '기타'] as const;

export const CARD_EXCLUSION_GROUPS: ReadonlyArray<{ group: string; items: readonly string[] }> = [
  { group: '주거 · 공과금', items: ['아파트 관리비', '전기요금', '수도요금', '도시가스 요금'] },
  { group: '세금 · 사회보험', items: ['국세', '지방세', '건강보험료', '국민연금', '고용보험료', '산재보험료'] },
  { group: '상품권 · 충전', items: ['상품권 구매', '선불카드 구매', '선불카드 충전', '선불전자지급수단 구매', '선불전자지급수단 충전', '기프트카드 구매', '기프트카드 충전'] },
  { group: '금융 · 카드 비용', items: ['단기카드대출', '장기카드대출', '연회비', '할부 수수료', '기타 수수료', '이자', '연체료'] },
  { group: '할부 · 혜택', items: ['무이자 할부', '부분 무이자 할부', '포인트 사용 금액'] },
  { group: '교육 · 지원금', items: ['유치원 납입금', '초·중·고등학교 납입금', '대학·대학원 등록금', '정부지원금 이용금액'] },
  { group: '교통 · 무승인 거래', items: ['후불교통 이용금액', '자판기 이용금액', '터널 통행료', '항공기 내 이용금액'] },
  { group: '보험', items: ['보험료'] }
];

const LEGACY_CARD_EXCLUSIONS: Record<string, string[]> = {
  '도시가스 · 전기요금': ['도시가스 요금', '전기요금'],
  '국세 · 지방세 · 4대보험': ['국세', '지방세', '건강보험료', '국민연금', '고용보험료', '산재보험료'],
  '상품권 · 선불충전': ['상품권 구매', '선불카드 충전', '선불전자지급수단 충전'],
  '단기카드대출 · 금융비용': ['단기카드대출', '기타 수수료', '이자'],
  '등록금 · 교육비': ['초·중·고등학교 납입금', '대학·대학원 등록금']
};

export const expandCardExclusions = (items: readonly string[]) => [...new Set(items.flatMap((item) => LEGACY_CARD_EXCLUSIONS[item] ?? [item]))];

export const CARD_CATALOG_PRODUCTS: readonly CardProductTemplate[] = [
  {
    id: 'kb-easy-shopping',
    name: 'KB국민 Easy shopping 티타늄카드',
    issuer: 'KB국민카드',
    kind: 'credit',
    edition: '티타늄',
    source: 'official-pending',
    officialUrl: KB_EASY_SHOPPING_URL,
    benefitGuide: KB_EASY_SHOPPING_GUIDE,
    verifiedAt: '2026.11.28',
    discountRule: '확인 필요',
    installmentRule: '확인 필요',
    exclusions: ['아파트 관리비', '국세 · 지방세 · 4대보험', '상품권 · 선불충전'],
    performanceRules: [
      {
        period: '전월 1일~말일',
        tiers: [
          { threshold: 500000, benefit: 'Shopping 서비스 10% 적립', limit: 15000, limitUnit: '점' },
          { threshold: 1000000, benefit: 'Shopping 서비스 10% 적립', limit: 25000, limitUnit: '점' },
          { threshold: 1500000, benefit: 'Shopping 서비스 10% 적립', limit: 35000, limitUnit: '점' }
        ]
      },
      {
        period: '카드 발급일 기준 연간',
        tiers: [{ threshold: 6000000, benefit: '연간 보너스 혜택', limit: 0, limitUnit: '원' }]
      }
    ]
  },
  {
    id: 'shinhan-deep-dream',
    name: '신한카드 Deep Dream',
    issuer: '신한카드',
    kind: 'credit',
    edition: '',
    source: 'public-verified',
    verifiedAt: '2026.11.04',
    discountRule: '할인액만 제외',
    installmentRule: '첫 달 전체 승인금액',
    exclusions: ['아파트 관리비', '상품권 · 선불충전'],
    performanceRules: [
      {
        period: '전월 1일~말일',
        tiers: [
          { threshold: 300000, benefit: '생활 영역 할인', limit: 10000, limitUnit: '원' },
          { threshold: 600000, benefit: '생활 영역 할인', limit: 20000, limitUnit: '원' },
          { threshold: 1000000, benefit: '생활 영역 할인', limit: 30000, limitUnit: '원' }
        ]
      }
    ]
  },
  {
    id: 'kb-tantan',
    name: '국민카드 탄탄대로',
    issuer: 'KB국민카드',
    kind: 'credit',
    edition: '',
    source: 'public-verified',
    verifiedAt: '2026.11.04',
    discountRule: '전액 인정',
    installmentRule: '첫 달 전체 승인금액',
    exclusions: ['아파트 관리비'],
    performanceRules: [
      {
        period: '직전 3개월 월평균',
        tiers: [
          { threshold: 300000, benefit: '생활 영역 할인', limit: 10000, limitUnit: '원' },
          { threshold: 600000, benefit: '생활 영역 할인', limit: 20000, limitUnit: '원' }
        ]
      }
    ]
  },
  {
    id: 'example-daily-debit',
    name: '데일리 체크카드',
    issuer: '신한카드',
    kind: 'debit',
    edition: '',
    source: 'public-verified',
    verifiedAt: '2026.11.04',
    discountRule: '거래 전체 제외',
    exclusions: ['국세 · 지방세 · 4대보험', '상품권 · 선불충전'],
    performanceRules: [{ period: '실적 조건 없음', tiers: [] }]
  }
];

export const INITIAL_LEDGER_ASSETS: LedgerAssetRecord[] = [
  {
    id: 'asset-minji-living',
    name: '신한 쏠편한 입출금',
    institution: '신한은행',
    group: 'cash-liquid',
    typeLabel: '일반계좌',
    owner: '영수',
    includeInLivingBudget: true,
    currentBalance: 1920000,
    memo: '급여 입금 · 생활비 지출 주 계좌',
    inactive: false,
    updatedAt: '11.04 09:00'
  },
  {
    id: 'asset-minji-kb-card',
    name: 'KB 국민ONE 통장',
    institution: '국민은행',
    group: 'cash-liquid',
    typeLabel: '일반계좌',
    owner: '영수',
    includeInLivingBudget: false,
    currentBalance: 1100000,
    memo: '신한·국민카드 대금 출금용',
    inactive: false,
    updatedAt: '11.04 09:00'
  },
  {
    id: 'asset-minji-cash',
    name: '영수 현금',
    institution: '',
    group: 'cash-liquid',
    typeLabel: '현금',
    currency: 'KRW',
    owner: '영수',
    includeInLivingBudget: true,
    currentBalance: 180000,
    memo: '지갑 현금',
    inactive: false,
    updatedAt: '11.03 21:10'
  },
  {
    id: 'asset-minji-usd',
    name: '토스뱅크 외화통장 (USD)',
    institution: '토스뱅크',
    group: 'savings-invest',
    typeLabel: '외화 계좌',
    owner: '영수',
    includeInLivingBudget: false,
    currentBalance: 1662000,
    marketQuote: {
      assetKind: 'fx',
      unitLabel: 'USD',
      quantity: 1200,
      ratePerUnit: 1385,
      rateSource: '공통 환율 참고 시세',
      rateUpdatedAt: '11.04 09:00',
      valuationMode: 'reference-rate'
    },
    inactive: false,
    updatedAt: '11.04 09:00'
  },
  {
    id: 'asset-minji-etf',
    name: 'S&P500 ETF',
    institution: '미래에셋증권',
    group: 'savings-invest',
    typeLabel: '투자상품',
    owner: '영수',
    includeInLivingBudget: false,
    currentBalance: 19000000,
    inactive: false,
    updatedAt: '10.31 18:00'
  },
  {
    id: 'asset-minji-deposit',
    name: '신혼집 전세 보증금',
    institution: '',
    group: 'loan-deposit',
    typeLabel: '임차 보증금',
    owner: '영수',
    includeInLivingBudget: false,
    currentBalance: 180000000,
    counterparty: '임대인 김OO',
    memo: '만기 2027.10 · 전세대출 연계',
    inactive: false,
    updatedAt: '10.01 09:00'
  },
  {
    id: 'asset-minji-jeonse-loan',
    name: '전세자금 대출',
    institution: '',
    group: 'debt',
    typeLabel: '대출',
    owner: '영수',
    includeInLivingBudget: false,
    currentBalance: 120000000,
    counterparty: '카카오뱅크',
    memo: '매월 1일 이자 출금',
    inactive: false,
    updatedAt: '11.01 09:00'
  },
  {
    id: 'asset-junho-shinhan-card',
    name: '신한 주거래 통장',
    institution: '신한은행',
    group: 'cash-liquid',
    typeLabel: '일반계좌',
    owner: '영숙',
    includeInLivingBudget: false,
    currentBalance: 620000,
    memo: '체크카드 연결 출금용',
    inactive: false,
    updatedAt: '11.04 09:00'
  },
  {
    id: 'asset-junho-cash',
    name: '영숙 현금',
    institution: '',
    group: 'cash-liquid',
    typeLabel: '현금',
    currency: 'KRW',
    owner: '영숙',
    includeInLivingBudget: true,
    currentBalance: 0,
    inactive: false,
    updatedAt: '11.01 09:00'
  },
  {
    id: 'asset-junho-savings',
    name: '우리 자유적금',
    institution: '우리은행',
    group: 'savings-invest',
    typeLabel: '예·적금',
    owner: '영숙',
    includeInLivingBudget: false,
    currentBalance: 12650000,
    inactive: false,
    updatedAt: '11.01 10:00'
  },
  {
    id: 'asset-minji-closed-savings',
    name: '카카오뱅크 만기 적금',
    institution: '카카오뱅크',
    group: 'savings-invest',
    typeLabel: '예·적금',
    owner: '영수',
    includeInLivingBudget: false,
    currentBalance: 0,
    memo: '2026.08 만기 해지',
    inactive: true,
    updatedAt: '08.20 10:00'
  },
  {
    id: 'asset-seoyeon-cash',
    name: '정숙 현금',
    institution: '',
    group: 'cash-liquid',
    typeLabel: '현금',
    currency: 'KRW',
    owner: '정숙',
    includeInLivingBudget: true,
    currentBalance: 0,
    inactive: false,
    updatedAt: '11.01 09:00'
  }
];

export const INITIAL_LEDGER_CARDS: LedgerCardRecord[] = [
  {
    id: 'card-deep-dream',
    productId: 'shinhan-deep-dream',
    productName: '신한카드 Deep Dream',
    issuer: '신한카드',
    kind: 'credit',
    edition: '',
    label: '신한카드 Deep Dream',
    last4: '1234',
    owner: '영수',
    paymentAccountId: 'asset-minji-kb-card',
    transferSourceAccountId: 'asset-minji-living',
    dueDay: '14',
    billingPeriod: '전월 1일~말일',
    inactive: false,
    conditionSource: 'public-verified',
    verifiedAt: '11.04',
    discountRule: '할인액만 제외',
    installmentRule: '첫 달 전체 승인금액',
    exclusions: ['아파트 관리비', '상품권 · 선불충전'],
    customExclusions: [],
    performanceRules: [
      {
        id: 'rule-deep-dream-1',
        period: '전월 1일~말일',
        tiers: [
          { id: 't1', threshold: 300000, benefit: '생활 영역 할인', limit: 10000, limitUnit: '원' },
          { id: 't2', threshold: 600000, benefit: '생활 영역 할인', limit: 20000, limitUnit: '원' },
          { id: 't3', threshold: 1000000, benefit: '생활 영역 할인', limit: 30000, limitUnit: '원' }
        ]
      }
    ]
  },
  {
    id: 'card-kb-easy-shopping',
    productId: 'kb-easy-shopping',
    productName: 'KB국민 Easy shopping 티타늄카드',
    issuer: 'KB국민카드',
    kind: 'credit',
    edition: '티타늄',
    label: 'KB Easy shopping 티타늄',
    last4: '8842',
    owner: '영수',
    paymentAccountId: 'asset-minji-kb-card',
    transferSourceAccountId: 'asset-minji-living',
    dueDay: '14',
    billingPeriod: '전월 1일~말일',
    issuedAt: '2024-03-15',
    officialUrl: KB_EASY_SHOPPING_URL,
    inactive: false,
    conditionSource: 'official-pending',
    verifiedAt: '11.28',
    discountRule: '확인 필요',
    installmentRule: '확인 필요',
    exclusions: ['아파트 관리비', '국세 · 지방세 · 4대보험', '상품권 · 선불충전'],
    customExclusions: [],
    performanceRules: [
      {
        id: 'rule-kb-easy-1',
        period: '전월 1일~말일',
        tiers: [
          { id: 'kb-easy-t1', threshold: 500000, benefit: 'Shopping 서비스 10% 포인트리 적립', limit: 15000, limitUnit: '점' },
          { id: 'kb-easy-t2', threshold: 1000000, benefit: 'Shopping 서비스 10% 포인트리 적립', limit: 25000, limitUnit: '점' },
          { id: 'kb-easy-t3', threshold: 1500000, benefit: 'Shopping 서비스 10% 포인트리 적립', limit: 35000, limitUnit: '점' }
        ]
      },
      {
        id: 'rule-kb-easy-2',
        period: '카드 발급일 기준 연간',
        tiers: [{ id: 'kb-easy-t4', threshold: 6000000, benefit: '연간 보너스 혜택', limit: 0, limitUnit: '원' }]
      }
    ],
    benefitGuide: KB_EASY_SHOPPING_GUIDE
  },
  {
    id: 'card-tantan',
    productId: 'kb-tantan',
    productName: '국민카드 탄탄대로',
    issuer: 'KB국민카드',
    kind: 'credit',
    edition: '',
    label: '국민카드 탄탄대로',
    last4: '5678',
    owner: '영수',
    paymentAccountId: 'asset-minji-kb-card',
    transferSourceAccountId: 'asset-minji-living',
    dueDay: '25',
    billingPeriod: '전월 12일~당월 11일',
    inactive: false,
    conditionSource: 'personal',
    verifiedAt: '11.04',
    discountRule: '확인 필요',
    installmentRule: '첫 달 전체 승인금액',
    exclusions: ['아파트 관리비'],
    customExclusions: [],
    performanceRules: [
      {
        id: 'rule-tantan-1',
        period: '직전 3개월 월평균',
        tiers: [
          { id: 't4', threshold: 300000, benefit: '생활 영역 할인', limit: 10000, limitUnit: '원' },
          { id: 't5', threshold: 600000, benefit: '생활 영역 할인', limit: 20000, limitUnit: '원' }
        ]
      }
    ]
  },
  {
    id: 'card-junho-debit',
    productId: 'example-daily-debit',
    productName: '데일리 체크카드',
    issuer: '신한카드',
    kind: 'debit',
    edition: '',
    label: '신한 데일리 체크',
    last4: '0412',
    owner: '영숙',
    paymentAccountId: 'asset-junho-shinhan-card',
    transferSourceAccountId: 'asset-junho-shinhan-card',
    dueDay: '',
    inactive: false,
    conditionSource: 'public-verified',
    verifiedAt: '11.04',
    discountRule: '거래 전체 제외',
    exclusions: ['국세 · 지방세 · 4대보험', '상품권 · 선불충전'],
    customExclusions: [],
    performanceRules: [{ id: 'rule-junho-debit-1', period: '실적 조건 없음', tiers: [] }]
  }
];

export type CategoryFutureTransactionItem = {
  id: string;
  month: string;
  title: string;
  amount: number;
};

export type CategoryNature = 'consumption' | 'saving';

export type LedgerCategoryRecord = {
  id: string;
  name: string;
  nature?: CategoryNature;
  color?: number;
  iconKey?: CategoryIconKey;
  defaultBudget: number;
  disabled: boolean;
  hasTransactions: boolean;
  hasFutureTransactions: boolean;
  hasActiveInstallments: boolean;
  futureTransactionItems?: CategoryFutureTransactionItem[];
  /** 올해 완료된 월(당월 제외) 기준 분류별 월평균 지출액 (없으면 null) */
  yearlyMonthlyAverageSpend: number | null;
  /** 당월(2026.11) 기준 배정 예산 */
  currentMonthBudget: number;
  /** 당월(2026.11) 기준 실지출 */
  currentMonthSpent: number;
  /** 당월(2026.11) 기준 최종 잔여액 (전월 이월금 + 당월 예산 - 당월 지출). 0이 아니면 비활성화 시 상계 정산 필요 */
  currentMonthRemaining: number;
};

export const getCategoryNature = (category: Pick<LedgerCategoryRecord, 'name' | 'nature'>): CategoryNature =>
  category.nature ?? (category.name.includes('저축') || category.name.includes('적금') || category.name.includes('투자') ? 'saving' : 'consumption');

export const RECOMMENDED_CATEGORY_NAMES = ['카페', '구독', '여가', '미용', '보험', '경조사', '반려동물', '교육', '육아', '여행', '용돈'] as const;

export const INITIAL_LEDGER_CATEGORIES: LedgerCategoryRecord[] = [
  {
    id: 'cat-food',
    name: '식비',
    defaultBudget: 700000,
    disabled: false,
    hasTransactions: true,
    hasFutureTransactions: false,
    hasActiveInstallments: false,
    yearlyMonthlyAverageSpend: 668000,
    currentMonthBudget: 700000,
    currentMonthSpent: 580000,
    currentMonthRemaining: 120000
  },
  {
    id: 'cat-living',
    name: '생활',
    defaultBudget: 400000,
    disabled: false,
    hasTransactions: true,
    hasFutureTransactions: false,
    hasActiveInstallments: false,
    yearlyMonthlyAverageSpend: 425000,
    currentMonthBudget: 400000,
    currentMonthSpent: 445000,
    currentMonthRemaining: -45000
  },
  {
    id: 'cat-housing',
    name: '주거',
    defaultBudget: 550000,
    disabled: false,
    hasTransactions: true,
    hasFutureTransactions: false,
    hasActiveInstallments: false,
    yearlyMonthlyAverageSpend: 550000,
    currentMonthBudget: 550000,
    currentMonthSpent: 550000,
    currentMonthRemaining: 0
  },
  {
    id: 'cat-telecom',
    name: '통신',
    defaultBudget: 100000,
    disabled: false,
    hasTransactions: true,
    hasFutureTransactions: false,
    hasActiveInstallments: false,
    yearlyMonthlyAverageSpend: 92000,
    currentMonthBudget: 100000,
    currentMonthSpent: 89900,
    currentMonthRemaining: 10100
  },
  {
    id: 'cat-transport',
    name: '교통',
    defaultBudget: 300000,
    disabled: false,
    hasTransactions: true,
    hasFutureTransactions: true,
    hasActiveInstallments: false,
    futureTransactionItems: [{ id: 'fut-ktx-1', month: '2026.12', title: 'KTX 예매 (서울→부산)', amount: 59800 }],
    yearlyMonthlyAverageSpend: 274000,
    currentMonthBudget: 300000,
    currentMonthSpent: 270000,
    currentMonthRemaining: 30000
  },
  {
    id: 'cat-shopping',
    name: '쇼핑',
    defaultBudget: 200000,
    disabled: false,
    hasTransactions: true,
    hasFutureTransactions: false,
    hasActiveInstallments: true,
    yearlyMonthlyAverageSpend: 165000,
    currentMonthBudget: 200000,
    currentMonthSpent: 120000,
    currentMonthRemaining: 80000
  },
  {
    id: 'cat-medical',
    name: '의료',
    defaultBudget: 150000,
    disabled: false,
    hasTransactions: true,
    hasFutureTransactions: false,
    hasActiveInstallments: false,
    yearlyMonthlyAverageSpend: 112000,
    currentMonthBudget: 150000,
    currentMonthSpent: 64000,
    currentMonthRemaining: 86000
  },
  {
    id: 'cat-savings',
    name: '저축',
    nature: 'saving',
    defaultBudget: 1000000,
    disabled: false,
    hasTransactions: true,
    hasFutureTransactions: false,
    hasActiveInstallments: false,
    yearlyMonthlyAverageSpend: 1000000,
    currentMonthBudget: 1000000,
    currentMonthSpent: 1000000,
    currentMonthRemaining: 0
  },
  {
    id: 'cat-other',
    name: '기타',
    defaultBudget: 100000,
    disabled: false,
    hasTransactions: false,
    hasFutureTransactions: false,
    hasActiveInstallments: false,
    yearlyMonthlyAverageSpend: null,
    currentMonthBudget: 0,
    currentMonthSpent: 0,
    currentMonthRemaining: 0
  },
  {
    id: 'cat-event',
    name: '경조사',
    defaultBudget: 0,
    disabled: true,
    hasTransactions: true,
    hasFutureTransactions: false,
    hasActiveInstallments: false,
    yearlyMonthlyAverageSpend: 95000,
    currentMonthBudget: 0,
    currentMonthSpent: 0,
    currentMonthRemaining: 0
  }
];

export type BudgetAllocationRule = 'current' | 'next';
export type TaxAttributionMonthRule = 'current' | 'previous';

export type FixedIncomeRuleRecord = {
  id: string;
  kind: IncomeKind;
  title: string;
  payer: string;
  owner: string;
  accountId: string;
  day: number;
  budgetRule: BudgetAllocationRule;
  startMonth: string;
  attributionMonthRule?: TaxAttributionMonthRule;
  businessId?: string;
  details?: IncomeDetails;
  payments: IncomeLine[];
  deductions: IncomeLine[];
};

export type FixedExpenseRuleRecord = {
  id: string;
  title: string;
  categoryId: string;
  paymentMethodType: 'card' | 'account' | 'cash';
  paymentTargetId: string;
  actualUser: string;
  day: number;
  startMonth: string;
  approvedAmount: number;
  discountAmount: number;
  performanceIncluded: boolean;
  taxInfo?: ExpenseTaxInfo;
};

export const INITIAL_FIXED_INCOMES: FixedIncomeRuleRecord[] = [
  {
    id: 'fix-inc-1',
    kind: '근로소득',
    title: '정규 월 급여',
    payer: '(주)미리온테크',
    owner: '영수',
    accountId: 'asset-minji-living',
    day: 10,
    budgetRule: 'current',
    startMonth: '2026-01',
    details: { employment: '상용근로' },
    payments: [
      { id: 'base-pay', itemId: 'base-pay', amount: '3500000', taxStatus: '과세' },
      { id: 'meal-nontaxable', itemId: 'meal-nontaxable', amount: '200000', taxStatus: '비과세' }
    ],
    deductions: [
      { id: 'income-tax', itemId: 'income-tax', amount: '110000' },
      { id: 'national-pension', itemId: 'national-pension', amount: '166500' },
      { id: 'health-insurance', itemId: 'health-insurance', amount: '123500' }
    ]
  },
  {
    id: 'fix-inc-2',
    kind: '근로소득',
    title: '디자인 월급',
    payer: '디자인스튜디오',
    owner: '영숙',
    accountId: 'asset-junho-shinhan-card',
    day: 25,
    budgetRule: 'next',
    startMonth: '2026-01',
    details: { employment: '상용근로' },
    payments: [{ id: 'base-pay', itemId: 'base-pay', amount: '3200000', taxStatus: '과세' }],
    deductions: createIncomeLines('근로소득', 'deductions')
  }
];

export const INITIAL_FIXED_EXPENSES: FixedExpenseRuleRecord[] = [
  {
    id: 'fix-exp-1',
    title: '월세 · 관리비',
    categoryId: 'cat-housing',
    paymentMethodType: 'account',
    paymentTargetId: 'asset-minji-living',
    actualUser: '영수',
    day: 25,
    startMonth: '2026-01',
    approvedAmount: 550000,
    discountAmount: 0,
    performanceIncluded: false
  },
  {
    id: 'fix-exp-2',
    title: '휴대폰 · 인터넷 결합',
    categoryId: 'cat-telecom',
    paymentMethodType: 'card',
    paymentTargetId: 'card-deep-dream',
    actualUser: '영수',
    day: 14,
    startMonth: '2026-01',
    approvedAmount: 65000,
    discountAmount: 5000,
    performanceIncluded: true
  },
  {
    id: 'fix-exp-3',
    title: '클라우드 스토리지',
    categoryId: 'cat-telecom',
    paymentMethodType: 'card',
    paymentTargetId: 'card-tantan',
    actualUser: '영숙',
    day: 19,
    startMonth: '2026-03',
    approvedAmount: 14900,
    discountAmount: 0,
    performanceIncluded: true
  }
];

export const CURRENT_PREVIEW_MONTH = '2026-11';

export const getAssetGroupLabel = (group: AssetGroupKey): string => ASSET_GROUP_ORDER.find((meta) => meta.key === group)?.label ?? group;

export const getConditionSourceBadge = (source: CardConditionSource): { label: string; variant: 'positive' | 'warning' | 'neutral' } => {
  if (source === 'public-verified') return { label: '공용 검수', variant: 'positive' };
  if (source === 'official-pending') return { label: '공식 자료 · 검수 전', variant: 'warning' };
  if (source === 'ai-pending') return { label: 'AI 탐색 · 검수 전', variant: 'warning' };
  return { label: '개인 조건', variant: 'neutral' };
};

export const getRollingAverageMonths = (period: CardRulePeriod): 3 | 6 | null => {
  if (period === '직전 3개월 월평균') return 3;
  if (period === '직전 6개월 월평균') return 6;
  return null;
};

export const needsCardIssuedAt = (rules: readonly { period: CardRulePeriod }[]): boolean => rules.some((rule) => rule.period === '카드 발급일 기준 연간');

export const formatConditionSummary = (card: LedgerCardRecord): string => {
  const periodSummary = card.performanceRules.map((rule) => formatPerformancePeriodLabel(rule)).join(', ');
  const parts: string[] = [periodSummary || '실적 조건 없음', `할인 ${card.discountRule}`];
  if (card.kind === 'credit' && card.installmentRule) {
    parts.push(`할부 ${card.installmentRule}`);
  }
  return parts.join(' · ');
};

export const suggestCardBillingPeriod = (issuer: string, dueDay: string): string => {
  const day = Number(dueDay);
  if (!Number.isInteger(day) || day < 1 || day > 31) return '';
  const fullMonthDay = issuer.includes('현대') ? 12 : 14;
  if (day === fullMonthDay) return '전월 1일~말일';
  if (day > fullMonthDay) {
    const start = day - fullMonthDay + 1;
    const end = day - fullMonthDay;
    return `전월 ${start}일~당월 ${end}일`;
  }
  const offset = fullMonthDay - day;
  const start = Math.max(1, 31 - offset);
  const end = Math.max(1, start - 1);
  return `전전월 ${start}일~전월 ${end}일`;
};

export const formatPerformancePeriodLabel = (rule: Pick<CardPerformanceRule, 'period' | 'anchorMonth'>): string => {
  if (rule.period === '1월~12월 기준 연간') return '연간 (1월~12월)';
  if (rule.period === '기준월 기준 연간') return rule.anchorMonth ? `연간 (${rule.anchorMonth}월 기준)` : '연간 (기준월)';
  if (rule.period === '카드 발급일 기준 연간') return '연간 (카드 발급일 기준)';
  return rule.period;
};

export const hasUnconfirmedCardCondition = (card: LedgerCardRecord): boolean =>
  card.conditionSource === 'official-pending' ||
  card.conditionSource === 'ai-pending' ||
  card.performanceRules.some((rule) => rule.period === '기준월 기준 연간' && !rule.anchorMonth) ||
  (needsCardIssuedAt(card.performanceRules) && !card.issuedAt) ||
  card.discountRule === '확인 필요' ||
  (card.kind === 'credit' && card.installmentRule === '확인 필요');

export const formatTierThresholdsSummary = (tiers: readonly CardTierConfig[]): string => {
  if (tiers.length === 0) return '실적 조건 없음';
  const allManWon = tiers.every((tier) => tier.threshold >= 10000 && tier.threshold % 10000 === 0);
  if (allManWon) {
    return `${tiers.map((tier) => tier.threshold / 10000).join(' / ')}만 원`;
  }
  return tiers.map((tier) => `${tier.threshold.toLocaleString('ko-KR')}원`).join(' / ');
};

export const formatPerformanceRuleSummary = (rule: Pick<CardPerformanceRule, 'period' | 'anchorMonth' | 'tiers'>): string => {
  if (rule.period === '실적 조건 없음') return '실적 조건 없음';
  const tiersSummary = rule.tiers.length > 0 ? formatTierThresholdsSummary(rule.tiers) : '단계 미설정';
  return `${formatPerformancePeriodLabel(rule)} · ${tiersSummary}`;
};

export const addMonthsToYearMonth = (ym: string, delta: number): string => {
  const [y, m] = ym.split('-').map(Number);
  const date = new Date(y ?? 2026, (m || 1) - 1 + delta, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
};
