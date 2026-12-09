export const INCOME_KINDS = ['근로소득', '사업소득', '이자소득', '배당소득', '연금소득', '기타소득', '퇴직소득', '자산 처분', '기타 입금'] as const;
export type IncomeKind = (typeof INCOME_KINDS)[number];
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
export const EMPLOYMENT_OPTIONS = ['상용근로', '일용근로'] as const;

export type IncomeDetailKey =
  | 'employment'
  | 'vatStatus'
  | 'vatAmount'
  | 'financialProduct'
  | 'financialSource'
  | 'domesticWithholding'
  | 'pensionWithdrawal'
  | 'paymentReason'
  | 'necessaryExpenses'
  | 'serviceStart'
  | 'serviceEnd'
  | 'retirementAccountTransfer'
  | 'taxDeferral'
  | 'disposedAsset'
  | 'disposalDate'
  | 'acquisitionCost'
  | 'disposalExpenses';

export type IncomeDetails = Partial<Record<IncomeDetailKey, string>> & {
  businessId?: string;
  attributionMonthRule?: 'current' | 'previous';
};

export type IncomeDetailField = { key: IncomeDetailKey; label: string } & ({ type: 'choice'; options: readonly string[] } | { type: 'text' | 'amount' | 'date' });

const financialIncomeFields: readonly IncomeDetailField[] = [
  { key: 'financialSource', label: '소득 발생지', type: 'choice', options: ['국내', '국외'] },
  { key: 'domesticWithholding', label: '국내 원천징수 여부', type: 'choice', options: ['원천징수함', '원천징수 없음'] },
  { key: 'financialProduct', label: '관련 자산 · 금융상품', type: 'text' }
];

export const INCOME_DETAIL_FIELDS: Record<IncomeKind, readonly IncomeDetailField[]> = {
  근로소득: [],
  사업소득: [
    { key: 'vatStatus', label: '지급액에 부가세 포함 여부', type: 'choice', options: ['포함', '별도', '해당 없음'] },
    { key: 'vatAmount', label: '부가세 금액 (원)', type: 'amount' }
  ],
  이자소득: financialIncomeFields,
  배당소득: financialIncomeFields,
  연금소득: [{ key: 'pensionWithdrawal', label: '연금 수령 구분', type: 'choice', options: ['연금수령', '연금외수령'] }],
  기타소득: [
    { key: 'paymentReason', label: '지급 사유', type: 'text' },
    { key: 'necessaryExpenses', label: '확인된 필요경비 (원)', type: 'amount' }
  ],
  퇴직소득: [
    { key: 'serviceStart', label: '근속 시작일', type: 'date' },
    { key: 'serviceEnd', label: '근속 종료일', type: 'date' },
    { key: 'retirementAccountTransfer', label: '연금계좌 이체 여부', type: 'choice', options: ['이체함', '이체하지 않음'] },
    { key: 'taxDeferral', label: '과세이연 여부', type: 'choice', options: ['과세이연 적용', '과세이연 미적용'] }
  ],
  '자산 처분': [
    { key: 'disposedAsset', label: '처분한 자산', type: 'text' },
    { key: 'disposalDate', label: '처분일', type: 'date' },
    { key: 'acquisitionCost', label: '취득가액 (원)', type: 'amount' },
    { key: 'disposalExpenses', label: '처분 부대비용 (원)', type: 'amount' }
  ],
  '기타 입금': []
};

export type IncomeTaxClass = 'taxable' | 'non_taxable';

export type IncomeLineDraft = {
  id: string;
  itemType: 'payment' | 'deduction';
  templateCode: string | null;
  label: string;
  amount: number | null;
  taxClass: IncomeTaxClass | null;
};

type TemplateItem = {
  code: string;
  label: string;
  taxClass?: IncomeTaxClass;
};

const INCOME_TEMPLATES: Record<IncomeKind, { payments: TemplateItem[]; deductions: TemplateItem[] }> = {
  근로소득: {
    payments: [
      { code: 'base-pay', label: '기본급', taxClass: 'taxable' },
      { code: 'bonus', label: '상여금', taxClass: 'taxable' },
      { code: 'performance-pay', label: '성과급', taxClass: 'taxable' },
      { code: 'meal-nontaxable', label: '식대', taxClass: 'non_taxable' },
      { code: 'driving-allowance-nontaxable', label: '자가운전보조금', taxClass: 'non_taxable' }
    ],
    deductions: [
      { code: 'income-tax', label: '소득세' },
      { code: 'local-income-tax', label: '지방소득세' },
      { code: 'national-pension', label: '국민연금' },
      { code: 'health-insurance', label: '건강보험료' },
      { code: 'long-term-care', label: '장기요양보험료' },
      { code: 'employment-insurance', label: '고용보험료' }
    ]
  },
  사업소득: {
    payments: [{ code: 'business-income', label: '사업소득 지급액', taxClass: 'taxable' }],
    deductions: [
      { code: 'income-tax', label: '소득세' },
      { code: 'local-income-tax', label: '지방소득세' }
    ]
  },
  이자소득: {
    payments: [
      { code: 'interest-income', label: '이자 지급액', taxClass: 'taxable' },
      { code: 'tax-exempt-interest', label: '비과세 이자', taxClass: 'non_taxable' }
    ],
    deductions: [
      { code: 'income-tax', label: '소득세' },
      { code: 'local-income-tax', label: '지방소득세' }
    ]
  },
  배당소득: {
    payments: [
      { code: 'dividend-income', label: '배당금', taxClass: 'taxable' },
      { code: 'tax-exempt-dividend', label: '비과세 배당금', taxClass: 'non_taxable' }
    ],
    deductions: [
      { code: 'income-tax', label: '소득세' },
      { code: 'local-income-tax', label: '지방소득세' }
    ]
  },
  연금소득: {
    payments: [
      { code: 'public-pension', label: '공적연금 지급액', taxClass: 'taxable' },
      { code: 'private-pension', label: '사적연금 지급액', taxClass: 'taxable' },
      { code: 'tax-exempt-pension', label: '비과세 연금', taxClass: 'non_taxable' }
    ],
    deductions: [
      { code: 'income-tax', label: '소득세' },
      { code: 'local-income-tax', label: '지방소득세' }
    ]
  },
  기타소득: {
    payments: [{ code: 'other-income', label: '기타소득 지급액', taxClass: 'taxable' }],
    deductions: [
      { code: 'income-tax', label: '소득세' },
      { code: 'local-income-tax', label: '지방소득세' }
    ]
  },
  퇴직소득: {
    payments: [{ code: 'retirement-pay', label: '퇴직급여', taxClass: 'taxable' }],
    deductions: [
      { code: 'income-tax', label: '퇴직소득세' },
      { code: 'local-income-tax', label: '지방소득세' }
    ]
  },
  '자산 처분': {
    payments: [{ code: 'disposal-proceeds', label: '매도·처분 입금액' }],
    deductions: []
  },
  '기타 입금': {
    payments: [{ code: 'misc-deposit', label: '입금액' }],
    deductions: []
  }
};

export const resolveIncomeKind = (value: string | null | undefined): IncomeKind => {
  if (value === '그 밖의 입금') return '기타 입금';
  return INCOME_KINDS.find((item) => item === value) ?? '근로소득';
};

export const createDefaultIncomeLines = (kind: IncomeKind): { payments: IncomeLineDraft[]; deductions: IncomeLineDraft[] } => {
  const tpl = INCOME_TEMPLATES[kind];
  return {
    payments: tpl.payments.map((item, idx) => ({
      id: `tpl-pay-${item.code}-${idx}`,
      itemType: 'payment',
      templateCode: item.code,
      label: item.label,
      amount: null,
      taxClass: item.taxClass ?? null
    })),
    deductions: tpl.deductions.map((item, idx) => ({
      id: `tpl-ded-${item.code}-${idx}`,
      itemType: 'deduction',
      templateCode: item.code,
      label: item.label,
      amount: null,
      taxClass: null
    }))
  };
};

export const sumIncomeLines = (rows: readonly IncomeLineDraft[]) => rows.reduce((sum, row) => sum + (row.amount ?? 0), 0);
