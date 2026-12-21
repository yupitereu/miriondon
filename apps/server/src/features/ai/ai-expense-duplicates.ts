import type { AiDuplicateCandidateDto, AiModelDraftItem } from './ai.dto';

export type ExistingExpenseCandidate = AiDuplicateCandidateDto & {
  prepaidAmount?: string | null;
  prepaidReceiptType?: string | null;
  prepaidReceiptAmount?: string | null;
  cardPoints?: number | null;
  approvedAmount: number;
  payableAmount: number;
  cardId: string | null;
  assetId: string | null;
  installmentNo: number | null;
};

const normalize = (value: string) => value.toLowerCase().replace(/[\s\-_()[\].,/]+/g, '');

export const matchExpenseDuplicates = (
  drafts: { raw: AiModelDraftItem; cardId: string | null; assetId: string | null; date: string; uniqueCard: boolean }[],
  existing: ExistingExpenseCandidate[],
  allowAutoExclude: boolean
) => {
  const foreignName = (value: string) => normalize(value.replace(/\(\s*(?:USD|EUR|JPY|CNY|GBP)\s*[:：][^)]+\)\s*$/i, ''));
  const billingName = (value: string) =>
    normalize(
      (value.split(/\s+-\s+/).at(-1) ?? value)
        .replace(/^#/, '')
        .replace(/\s*\d{1,2}월.*$/, '')
        .replace(/유한회사|주식회사|\(주\)/g, '')
    );
  // 동일한 원본 행의 정규화와 날짜 변환을 파일 행마다 반복하지 않는다.
  const indexed = existing.map((row) => ({ row, time: Date.parse(row.date), merchant: normalize(row.title), foreign: foreignName(row.title), billingMerchant: billingName(row.title) }));
  const matches = drafts.map(({ raw, cardId, assetId, date, uniqueCard }) => {
    const title = normalize(raw.title);
    const billingTitle = billingName(raw.title);
    const candidates = [];
    const timestamp = Date.parse(date);
    const foreignTitle = foreignName(raw.title);
    for (const { row, time, merchant, foreign, billingMerchant } of indexed) {
      const days = Math.abs(time - timestamp) / 86_400_000;
      const suggested = raw.suspectedDuplicateIds?.includes(row.id);
      if (days > 2 && !suggested) continue;
      const sameCard = Boolean(cardId && cardId === row.cardId);
      const sameMethod = sameCard || Boolean(assetId && assetId === row.assetId);

      const sameMerchant = Boolean(title && title === merchant);
      const similar = title && merchant && (title.includes(merchant) || merchant.includes(title));
      const sameAmount = raw.amount === row.approvedAmount || raw.amount === row.payableAmount;
      const samePurchase = sameCard && sameMerchant && days === 0;
      const similarPayment = sameAmount && days <= 2 && (similar || (days <= 1 && sameMethod));
      const foreignPayment = days <= 2 && row.cardId && (!cardId || sameCard) && foreignTitle === foreign && (foreignTitle !== title || foreign !== merchant);

      const billingVariant =
        days <= 1 &&
        row.cardId &&
        (!cardId || sameCard) &&
        sameAmount &&
        Math.min(billingTitle.length, billingMerchant.length) >= 3 &&
        (billingTitle.startsWith(billingMerchant) || billingMerchant.startsWith(billingTitle));
      if (!samePurchase && !similarPayment && !suggested && !foreignPayment && !billingVariant) continue;

      const sameApproval = samePurchase && raw.amount === row.approvedAmount;
      const exact =
        allowAutoExclude &&
        uniqueCard &&
        sameApproval &&
        raw.date === row.date &&
        raw.title.trim().toLowerCase() === row.title.trim().toLowerCase() &&
        !raw.installmentMonths &&
        row.installmentNo == null &&
        (raw.cardDiscount ?? 0) === row.cardDiscount &&
        (!raw.prepaidAmount || raw.prepaidAmount === Number(row.prepaidAmount)) &&
        (!raw.prepaidReceiptType || raw.prepaidReceiptType === row.prepaidReceiptType) &&
        (!raw.prepaidReceiptAmount || raw.prepaidReceiptAmount === Number(row.prepaidReceiptAmount)) &&
        (raw.cardPoints == null || raw.cardPoints === row.cardPoints);
      candidates.push({ row, exact, sameApproval, samePurchase, sameMethod, sameAmount, days });
    }
    return candidates.sort(
      (a, b) =>
        Number(b.exact) - Number(a.exact) ||
        Number(b.sameApproval) - Number(a.sameApproval) ||
        Number(b.samePurchase) - Number(a.samePurchase) ||
        Number(b.sameMethod) - Number(a.sameMethod) ||
        Number(b.sameAmount) - Number(a.sameAmount) ||
        a.days - b.days
    );
  });

  // 한 원거래에 여러 파일 행이 일치하면 어느 행도 자동으로 제외하지 않는다.
  const counts = new Map<string, number>();
  for (const candidates of matches) {
    for (const { row, sameApproval } of candidates) {
      if (sameApproval) counts.set(row.id, (counts.get(row.id) ?? 0) + 1);
    }
  }
  return matches.map((candidates) => {
    const first = candidates[0];
    const autoExcluded = Boolean(first?.exact && !candidates[1]?.sameApproval && counts.get(first.row.id) === 1);
    const duplicateCandidates = candidates.slice(0, 3).map(({ row: { id, date, title, amount, paymentMethodName, categoryName, budgetMonth, cardDiscount } }) => ({
      id,
      date,
      title,
      amount,
      paymentMethodName,
      categoryName,
      budgetMonth,
      cardDiscount
    }));
    return { autoExcluded, duplicateCandidates };
  });
};
