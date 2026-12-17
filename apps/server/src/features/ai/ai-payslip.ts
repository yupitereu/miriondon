import type { ParsedAiAttachment } from './ai-attachments';
import type { AiModelDraftItem } from './ai.dto';

type Line = NonNullable<AiModelDraftItem['incomeItems']>[number];
type Totals = NonNullable<AiModelDraftItem['incomeTotals']>;
const parseAmount = (value: string) => Number(value.replaceAll(',', ''));
const sums = (items: Line[]) => {
  const gross = items.reduce((sum, line) => (line.itemType === 'payment' ? sum + line.amount : sum), 0);
  const deduction = items.reduce((sum, line) => (line.itemType === 'deduction' ? sum + line.amount : sum), 0);
  return { gross, deduction, net: gross - deduction };
};
const matches = (items: Line[], totals: Totals) => {
  const calculated = sums(items);
  return (['gross', 'deduction', 'net'] as const).every((k) => totals[k] == null || totals[k] === calculated[k]);
};

// 좌우로 지급·공제가 나란히 있는 표만 직접 읽는다. 단독 열의 소속은 추측하지 않는다.
function readPayslip(file: ParsedAiAttachment) {
  if (file.kind === 'image') return null;
  const text = file.text.replace(/[−–]/g, '-');
  const compact = text.replace(/[ \t\r]/g, '');
  if (!/급여명세서|임금명세서|지급내역지급액공제내역공제액/.test(compact)) return null;
  const read = (pattern: RegExp) => {
    const value = compact.match(pattern)?.[1];
    return value ? parseAmount(value) : null;
  };
  const totals = {
    gross: read(/(?:지급액계|지급합계|총지급액)([\d,]+)/),
    deduction: read(/(?:공제액계|공제합계|총공제액)([\d,]+)/),
    net: read(/(?:차인지급액|실수령액|실지급액)([\d,]+)/),
    incomplete: false
  };
  const lines: Line[] = [];
  if (compact.includes('지급내역지급액공제내역공제액')) {
    for (const row of text.split('\n')) {
      const pair = row.trim().match(/^([^\d,]{1,30}?)\s+(-?[\d,]+)\s+([^\d,]{1,30}?)\s+([\d,]+)$/);
      if (!pair || /지급액계|공제액계|차인지급액|합계|실수령액/.test(row.replace(/\s/g, ''))) continue;
      const [, payment, amount, deduction, withheld] = pair;
      if (!payment || !amount || !deduction || !withheld) continue;
      lines.push(
        { itemType: 'payment', label: payment.trim(), amount: parseAmount(amount), taxClass: null },
        { itemType: 'deduction', label: deduction.trim(), amount: parseAmount(withheld), taxClass: null }
      );
    }
  }
  return { totals, lines };
}

export function reconcilePayslips(drafts: AiModelDraftItem[], files: ParsedAiAttachment[]): AiModelDraftItem[] {
  const slips = files.map(readPayslip).filter((s) => s !== null);
  const incomes = drafts.filter((d) => d.kind === 'income' && !d.sourceIncomeId);
  return drafts.map((draft) => {
    if (draft.kind !== 'income' || draft.sourceIncomeId) return draft;
    const candidates = slips.filter((s) => s.totals.net != null && s.totals.net === draft.amount);
    const slip = slips.length === 1 && incomes.length === 1 ? slips[0] : candidates.length === 1 && incomes.filter((d) => d.amount === draft.amount).length === 1 ? candidates[0] : undefined;
    const expected = draft.incomeTotals;
    const isStatement = !!slip || !!expected || (draft.incomeType === 'employment' && files.length > 0);
    if (!isStatement) return draft;
    const totals = {
      gross: slip?.totals.gross ?? expected?.gross ?? null,
      deduction: slip?.totals.deduction ?? expected?.deduction ?? null,
      net: slip?.totals.net ?? expected?.net ?? draft.amount,
      incomplete: expected?.incomplete ?? false
    };
    const complete = totals.gross !== null && totals.deduction !== null && totals.net !== null;
    const original = slip?.lines ?? [];
    const verified = complete && original.length > 0 && original.length <= 40 && matches(original, totals);
    const items = (draft.incomeItems ?? []).filter((line) => line.amount !== 0);
    const only = items.length === 1 ? items[0] : undefined;
    if (only?.itemType === 'payment' && only.label.replace(/\s/g, '') === '기본급' && only.amount === totals.net && (totals.incomplete || !complete || !matches(items, totals))) items.length = 0;
    if (verified) {
      const lines = original
        .filter((line) => line.amount !== 0)
        .map((line) => ({ ...line, taxClass: items.find((i) => i.itemType === line.itemType && i.label === line.label && i.amount === line.amount)?.taxClass ?? null }));
      return { ...draft, incomeType: 'employment', amount: totals.net, incomeItems: lines };
    }
    // 불완전한 명세는 확인 가능한 행을 살리고, 실수령액을 기본급으로 대체하지 않는다.
    const lines = [...items];
    if (!items.length || !matches(items, totals) || totals.incomplete) {
      for (const line of original) {
        if (lines.length < 40 && line.amount !== 0 && Number.isSafeInteger(line.amount) && !lines.some((i) => i.label === line.label && i.itemType === line.itemType)) lines.push(line);
      }
    }
    const needsReview = !lines.length || !complete || totals.incomplete || !matches(lines, totals);
    return {
      ...draft,
      incomeItems: lines,
      reviewNote: needsReview ? '명세서의 지급·공제 항목과 합계를 확인해 주세요.' + (totals.net != null ? ' 원본 실수령액 ' + totals.net.toLocaleString('ko-KR') + '원' : '') : draft.reviewNote
    };
  });
}
