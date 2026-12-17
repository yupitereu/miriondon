import { INCOME_KINDS, INCOME_KIND_DESCRIPTIONS, INCOME_TYPE_CODES, INCOME_TYPE_LABELS, type IncomeKind } from '@repo/domain';

export { INCOME_KINDS, INCOME_KIND_DESCRIPTIONS, type IncomeKind };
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
  relatedAssetId?: string | null;
  attributionMonthRule?: 'current' | 'previous';
};

export type IncomeDetailField = { key: IncomeDetailKey; label: string } & ({ type: 'choice'; options: readonly string[] } | { type: 'text' | 'amount' | 'date' });

const financialIncomeFields: readonly IncomeDetailField[] = [
  { key: 'financialSource', label: '소득 발생지', type: 'choice', options: ['국내', '국외'] },
  { key: 'financialProduct', label: '관련 자산 · 금융상품', type: 'text' },
  { key: 'domesticWithholding', label: '국내 원천징수 여부', type: 'choice', options: ['원천징수함', '원천징수 없음'] }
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
      { code: 'overtime-pay', label: '연장근로수당', taxClass: 'taxable' },
      { code: 'night-work-pay', label: '야간근로수당', taxClass: 'taxable' },
      { code: 'holiday-work-pay', label: '휴일근로수당', taxClass: 'taxable' },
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
    payments: [{ code: 'misc-deposit', label: '입금액', taxClass: 'non_taxable' }],
    deductions: []
  }
};

export const resolveIncomeKind = (value: string | null | undefined): IncomeKind => {
  if (value === '그 밖의 입금') return INCOME_TYPE_LABELS.other_receipt;

  const code = INCOME_TYPE_CODES.find((item) => item === value);
  if (code) return INCOME_TYPE_LABELS[code];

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

// 야간·휴일이 섞인 복합 수당은 어느 한쪽에 임의로 합산하지 않는다.
export const workAllowanceLabel = (label: string) => {
  const key = label.replace(/\s+/g, '');
  if (/^(차량유지비|자가운전보조금)$/.test(key)) return '자가운전보조금';
  if (/^(연장|시간외|초과)((근로|근무)(수당)?|수당)$/.test(key)) return '연장근로수당';
  if (/^(야간|심야)((근로|근무)(수당)?|수당)$/.test(key)) return '야간근로수당';
  if (/^휴일((근로|근무|특근)(수당)?|수당)$/.test(key)) return '휴일근로수당';
  return undefined;
};

// 이전에 직접 추가한 수당도 편집할 때 기본 칸에 복원한다. 비과세로 기록한 수당은 별도로 유지한다.
export const restoreEmploymentPayments = (rows: readonly IncomeLineDraft[]) => {
  const { payments } = createDefaultIncomeLines('근로소득');
  for (const row of rows) {
    const allowance = workAllowanceLabel(row.label);
    const template = payments.find((line) => line.templateCode && (row.templateCode ? row.templateCode === line.templateCode : line.label === (allowance ?? row.label)));
    if (!template || (allowance && allowance !== '자가운전보조금' && row.taxClass === 'non_taxable' && !row.templateCode)) {
      payments.push(row);
      continue;
    }
    if (template.amount === null) template.id = row.id;
    if (row.amount !== null) template.amount = (template.amount ?? 0) + row.amount;
    if (row.taxClass && allowance !== '자가운전보조금') template.taxClass = row.taxClass;
  }
  return payments;
};

export const sumIncomeLines = (rows: readonly IncomeLineDraft[]) => rows.reduce((sum, row) => sum + (row.amount ?? 0), 0);
