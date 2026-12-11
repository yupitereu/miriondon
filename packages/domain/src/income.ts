export const INCOME_KINDS = ['근로소득', '사업소득', '이자소득', '배당소득', '연금소득', '기타소득', '퇴직소득', '자산 처분', '기타 입금'] as const;

export type IncomeKind = (typeof INCOME_KINDS)[number];

export const INCOME_TYPE_CODES = ['employment', 'business', 'interest', 'dividend', 'pension', 'other_income', 'retirement', 'asset_disposal', 'other_receipt'] as const;

export type IncomeTypeCode = (typeof INCOME_TYPE_CODES)[number];

export const INCOME_TYPE_LABELS: Record<IncomeTypeCode, IncomeKind> = {
  employment: '근로소득',
  business: '사업소득',
  interest: '이자소득',
  dividend: '배당소득',
  pension: '연금소득',
  other_income: '기타소득',
  retirement: '퇴직소득',
  asset_disposal: '자산 처분',
  other_receipt: '기타 입금'
};

export const INCOME_KIND_DESCRIPTIONS: Record<IncomeKind, string> = {
  근로소득: '고용되어 일하고 받은 급여·상여금·일용임금.',
  사업소득: '개인사업이나 계속해서 하는 프리랜서 일로 번 돈.',
  이자소득: '예금·적금·채권 등에서 받은 이자.',
  배당소득: '주식 배당금이나 배당으로 분류된 펀드·ETF 분배금.',
  연금소득: '국민연금이나 연금저축 등에서 연금으로 받은 돈.',
  기타소득: '일회성 강연료·원고료·공모전 상금 등.',
  퇴직소득: '퇴직할 때 받는 퇴직금 등.',
  '자산 처분': '주식·부동산·금 등을 판 대금.',
  '기타 입금': '실업급여·정부 지원금·세금 환급금·증여·상속 등.'
};

type IncomeItemTaxFields = { itemType: 'payment' | 'deduction'; taxClass?: 'taxable' | 'non_taxable' | null };

/** 기타 입금은 지급액을 비과세로 분류하고 공제에는 과세 구분을 저장하지 않는다. */
export const normalizeIncomeItemTaxClasses = <T extends IncomeItemTaxFields>(incomeType: string | null, items: T[]): Array<Omit<T, 'taxClass'> & Pick<IncomeItemTaxFields, 'taxClass'>> => {
  if (incomeType !== 'other_receipt' && incomeType !== INCOME_TYPE_LABELS.other_receipt && incomeType !== '그 밖의 입금') return items;

  return items.map((item) => ({ ...item, taxClass: item.itemType === 'payment' ? 'non_taxable' : null }));
};
