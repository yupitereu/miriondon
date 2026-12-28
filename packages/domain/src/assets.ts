export const ASSET_KIND_VALUES = ['cash_account', 'savings_deposit', 'investment', 'real_estate', 'other_asset', 'receivable_deposit', 'liability'] as const;

export type AssetKind = (typeof ASSET_KIND_VALUES)[number];

export type AssetKindOption = {
  value: AssetKind;
  label: string;
  counterpartyColumn: string;
};

export const ASSET_KIND_OPTIONS: readonly AssetKindOption[] = [
  { value: 'cash_account', label: '생활 자금', counterpartyColumn: '연결 항목' },
  { value: 'savings_deposit', label: '저축·예비 자금', counterpartyColumn: '금융기관' },
  { value: 'investment', label: '투자·연금·보험', counterpartyColumn: '금융기관' },
  { value: 'real_estate', label: '부동산', counterpartyColumn: '소재지/메모' },
  { value: 'other_asset', label: '실물·기타 자산', counterpartyColumn: '보관/메모' },
  { value: 'receivable_deposit', label: '대여·임차보증금', counterpartyColumn: '채무자' },
  { value: 'liability', label: '부채·임대보증금', counterpartyColumn: '채권자' }
] as const;

export const ASSET_SUBTYPE_VALUES = [
  'cash',
  'bank_account',
  'savings',
  'digital_asset',
  'stock_bond_fund',
  'pension',
  'insurance',
  'foreign_currency_account',
  'foreign_cash',
  'gold_account',
  'physical_gold',
  'silver_account',
  'physical_silver',
  'real_estate',
  'luxury_goods',
  'vehicle',
  'collectible',
  'membership',
  'gift_card',
  'other_asset',
  'loan_receivable',
  'rental_deposit_asset',
  'loan_payable',
  'borrowed_money',
  'rental_deposit_liability',
  'other_liability'
] as const;

export type AssetSubtype = (typeof ASSET_SUBTYPE_VALUES)[number];

export type AssetSubtypeOption = {
  value: AssetSubtype;
  label: string;
};

export const ASSET_SUBTYPES_BY_KIND: Record<AssetKind, readonly AssetSubtypeOption[]> = {
  cash_account: [
    { value: 'bank_account', label: '입출금 계좌' },
    { value: 'cash', label: '현금' }
  ],
  savings_deposit: [
    { value: 'bank_account', label: '입출금 계좌' },
    { value: 'cash', label: '현금' },
    { value: 'savings', label: '예·적금' }
  ],
  investment: [
    { value: 'stock_bond_fund', label: '주식·채권·펀드' },
    { value: 'pension', label: '연금' },
    { value: 'insurance', label: '보험' },
    { value: 'foreign_currency_account', label: '외화 계좌' },
    { value: 'gold_account', label: '금 통장' },
    { value: 'silver_account', label: '은 통장' },
    { value: 'digital_asset', label: '디지털 자산(코인)' }
  ],
  real_estate: [{ value: 'real_estate', label: '부동산' }],
  other_asset: [
    { value: 'foreign_cash', label: '외화 현금' },
    { value: 'physical_gold', label: '금 현물' },
    { value: 'physical_silver', label: '은 현물' },
    { value: 'luxury_goods', label: '명품·시계' },
    { value: 'vehicle', label: '자동차' },
    { value: 'collectible', label: '미술품·수집품' },
    { value: 'membership', label: '회원권' },
    { value: 'gift_card', label: '상품권·포인트' },
    { value: 'other_asset', label: '기타 자산' }
  ],
  receivable_deposit: [
    { value: 'rental_deposit_asset', label: '임차 보증금' },
    { value: 'loan_receivable', label: '대여금' }
  ],
  liability: [
    { value: 'loan_payable', label: '대출' },
    { value: 'borrowed_money', label: '차입금' },
    { value: 'rental_deposit_liability', label: '임대 보증금' },
    { value: 'other_liability', label: '기타 부채' }
  ]
};

export const ASSET_SUBTYPE_CODES_BY_KIND: Record<AssetKind, readonly AssetSubtype[]> = {
  cash_account: ASSET_SUBTYPES_BY_KIND.cash_account.map(({ value }) => value),
  savings_deposit: ASSET_SUBTYPES_BY_KIND.savings_deposit.map(({ value }) => value),
  investment: ASSET_SUBTYPES_BY_KIND.investment.map(({ value }) => value),
  real_estate: ASSET_SUBTYPES_BY_KIND.real_estate.map(({ value }) => value),
  other_asset: ASSET_SUBTYPES_BY_KIND.other_asset.map(({ value }) => value),
  receivable_deposit: ASSET_SUBTYPES_BY_KIND.receivable_deposit.map(({ value }) => value),
  liability: ASSET_SUBTYPES_BY_KIND.liability.map(({ value }) => value)
};

/** 저축·예비 자금(입출금 계좌·현금 제외), 투자·연금·보험, 부동산, 실물·기타 자산에만 선택적으로 투자·매입 원금을 입력할 수 있다. */
export const supportsAssetPrincipal = (kind: string, subtype: string): boolean =>
  (kind === 'savings_deposit' && subtype !== 'bank_account' && subtype !== 'cash') || kind === 'investment' || kind === 'real_estate' || kind === 'other_asset';

export const CARD_TYPE_VALUES = ['credit', 'debit'] as const;

export type CardType = (typeof CARD_TYPE_VALUES)[number];

export type CardTypeOption = {
  value: CardType;
  label: string;
};

export const CARD_TYPE_OPTIONS: readonly CardTypeOption[] = [
  { value: 'credit', label: '신용카드' },
  { value: 'debit', label: '체크카드' }
] as const;

export const CARD_TYPE_LABELS: Record<CardType, string> = {
  credit: '신용카드',
  debit: '체크카드'
};

export const CARD_DISCOUNT_PERFORMANCE_RULES = {
  APPROVED_AMOUNT: 'approved_amount',
  ACTUAL_PAID: 'actual_paid',
  EXCLUDED: 'excluded'
} as const;

export const CARD_DISCOUNT_PERFORMANCE_RULE_OPTIONS = [
  { value: CARD_DISCOUNT_PERFORMANCE_RULES.APPROVED_AMOUNT, label: '승인액 전체 반영' },
  { value: CARD_DISCOUNT_PERFORMANCE_RULES.ACTUAL_PAID, label: '할인 후 결제액 반영' },
  { value: CARD_DISCOUNT_PERFORMANCE_RULES.EXCLUDED, label: '실적 제외' }
] as const;

export const CARD_DISCOUNT_PERFORMANCE_RULE_VALUES = CARD_DISCOUNT_PERFORMANCE_RULE_OPTIONS.map(({ value }) => value);

export type CardDiscountPerformanceRule = (typeof CARD_DISCOUNT_PERFORMANCE_RULE_OPTIONS)[number]['value'];

export const getCardTypeLabel = (cardType: string): string => (cardType === 'debit' ? CARD_TYPE_LABELS.debit : CARD_TYPE_LABELS.credit);

export const CARD_RULE_PERIODS = {
  NONE: '실적 조건 없음',
  PREV_MONTH: '전월 1일~말일',
  CURRENT_MONTH: '당월 1일~말일',
  ROLLING_3M_AVG: '최근 3개월 월평균',
  PREV_3M_AVG: '직전 3개월 월평균',
  CALENDAR_QUARTER: '달력 분기 누적',
  PREV_QUARTER: '직전 분기 실적',
  CALENDAR_YEAR: '달력 연간 누적',
  ISSUED_YEAR: '카드 발급일 기준 연간',
  ANCHOR_YEAR: '기준월 기준 연간'
} as const;

export const CARD_NO_PERFORMANCE_PERIOD = CARD_RULE_PERIODS.NONE;

export const CARD_RULE_PERIOD_OPTIONS = [
  CARD_RULE_PERIODS.NONE,
  CARD_RULE_PERIODS.PREV_MONTH,
  CARD_RULE_PERIODS.CURRENT_MONTH,
  CARD_RULE_PERIODS.ROLLING_3M_AVG,
  CARD_RULE_PERIODS.PREV_3M_AVG,
  CARD_RULE_PERIODS.CALENDAR_QUARTER,
  CARD_RULE_PERIODS.PREV_QUARTER,
  CARD_RULE_PERIODS.CALENDAR_YEAR,
  CARD_RULE_PERIODS.ISSUED_YEAR,
  CARD_RULE_PERIODS.ANCHOR_YEAR
] as const;

export type CardRulePeriod = (typeof CARD_RULE_PERIOD_OPTIONS)[number];

export const CARD_INSTALLMENT_RULES = {
  FIRST_MONTH_TOTAL: 'first_month_total',
  MONTHLY_PAYMENT: 'monthly_payment'
} as const;

export const CARD_INSTALLMENT_RULE_OPTIONS = [
  { value: CARD_INSTALLMENT_RULES.FIRST_MONTH_TOTAL, label: '승인월 전액 반영' },
  { value: CARD_INSTALLMENT_RULES.MONTHLY_PAYMENT, label: '매월 청구액 반영' }
] as const;

export const CARD_INSTALLMENT_RULE_VALUES = CARD_INSTALLMENT_RULE_OPTIONS.map(({ value }) => value);

export type CardInstallmentRule = (typeof CARD_INSTALLMENT_RULES)[keyof typeof CARD_INSTALLMENT_RULES];

// 기존 금 자산의 세부 유형을 그대로 유지하고, 평가에 사용할 금속만 판별한다.
export const metalForSubtype = (subtype: string) => {
  if (subtype === 'gold_account' || subtype === 'physical_gold') return 'gold';
  if (subtype === 'silver_account' || subtype === 'physical_silver') return 'silver';
  return null;
};
export const metalCentigrams = (unit: string) => (unit === 'kg' ? 100000n : unit === '돈' ? 375n : 100n);

/** 원/g 단가와 입력 중량을 십진 문자열로 받아 최종 평가액에서만 원 단위로 반올림한다. */
export const metalValue = (gramPrice: string, unit: string, quantity = '1') => {
  const [price, decimals = ''] = gramPrice.split('.');
  const [whole, fraction = ''] = quantity.split('.');
  const numerator = BigInt(price + decimals) * BigInt(whole + fraction) * metalCentigrams(unit);
  const divisor = BigInt('100' + '0'.repeat(decimals.length + fraction.length));
  return (numerator + divisor / 2n) / divisor;
};
export const METAL_UNIT_VALUES = ['g', '돈', 'kg'] as const;

export type MetalUnit = (typeof METAL_UNIT_VALUES)[number];

export const METAL_UNIT_OPTIONS: readonly { value: MetalUnit; label: string }[] = [
  { value: '돈', label: '돈 (3.75g)' },
  { value: 'g', label: 'g (그램)' },
  { value: 'kg', label: 'kg (킬로그램)' }
] as const;

export const CURRENCY_NAMES: Record<string, string> = {
  KRW: '대한민국 원',
  JPY: '일본 엔',
  VND: '베트남 동',
  USD: '미국 달러',
  THB: '태국 바트',
  PHP: '필리핀 페소',
  TWD: '대만 달러',
  CNY: '중국 위안',
  HKD: '홍콩 달러',
  SGD: '싱가포르 달러',
  MYR: '말레이시아 링깃',
  IDR: '인도네시아 루피아',
  EUR: '유로',
  GBP: '영국 파운드',
  AUD: '호주 달러',
  CAD: '캐나다 달러',
  CHF: '스위스 프랑'
};

export const CURRENCY_OPTIONS: readonly { value: string; label: string }[] = Object.entries(CURRENCY_NAMES).map(([code, name]) => ({
  value: code,
  label: `${code} (${name})`
}));
