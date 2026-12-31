export const INCOME_KIND_COLORS: Record<string, string> = {
  근로소득: 'hsl(var(--income))',
  사업소득: 'hsl(var(--positive))',
  이자소득: 'hsl(var(--chart-3))',
  배당소득: 'hsl(var(--chart-4))',
  연금소득: 'hsl(var(--chart-1))',
  기타소득: 'hsl(var(--chart-5))',
  퇴직소득: 'hsl(var(--brand-secondary))',
  '자산 처분': '#64748B',
  '기타 입금': '#94A3B8'
};

export const getIncomeKindColor = (kind: string) => INCOME_KIND_COLORS[kind] ?? 'hsl(var(--income))';
