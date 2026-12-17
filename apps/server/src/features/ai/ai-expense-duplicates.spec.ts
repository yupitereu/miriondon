import { matchExpenseDuplicates, type ExistingExpenseCandidate } from './ai-expense-duplicates';
import { compactReceiptMemo, matchDraftCard } from './ai-tools.service';
import { aiModelDraftItemSchema, aiModelOutputSchema } from './ai.dto';

const raw = aiModelDraftItemSchema.parse({
  kind: 'expense',
  title: '카페',
  date: '2026-12-01',
  amount: 7000,
  cardDiscount: null,
  categoryName: null,
  paymentMethodName: '카드',
  memberName: null,
  memo: null,
  status: null,
  incomeType: null,
  payer: null,
  installmentMonths: null,
  suspectedDuplicateIds: null
});
const draft = { raw, cardId: 'card', assetId: null, date: '2026-12-01', uniqueCard: true };
const row: ExistingExpenseCandidate = {
  id: 'occ',
  title: '카페',
  date: draft.date,
  amount: 7000,
  approvedAmount: 7000,
  payableAmount: 7000,
  cardDiscount: 0,
  cardId: 'card',
  assetId: null,
  paymentMethodName: '카드',
  categoryName: '식비',
  budgetMonth: '2026-12',
  installmentNo: null
};

describe('카드 파일 중복 대조', () => {
  it('100건에서 각각 한 번만 일치한 승인 건을 제외하고 분류 누락과 무관하게 후보를 보존한다', () => {
    const rows = Array.from({ length: 100 }, (_, idx) => ({ ...row, id: String(idx), title: `거래${idx}` }));
    const drafts = rows.map(({ title }) => ({ ...draft, raw: { ...raw, title } }));
    expect(aiModelOutputSchema.safeParse({ reply: '완료', navigation: null, drafts: drafts.map((d) => d.raw) }).success).toBe(true);
    const result = matchExpenseDuplicates(drafts, rows, true);
    expect(result.every((r, i) => r.autoExcluded && r.duplicateCandidates[0]?.id === String(i))).toBe(true);
  });
  it('반복 결제의 양쪽 일대다 매칭과 조회가 잘린 경우는 자동 제외하지 않는다', () => {
    expect(matchExpenseDuplicates([draft, draft], [row], true).map((r) => r.autoExcluded)).toEqual([false, false]);
    expect(matchExpenseDuplicates([draft], [row, { ...row, id: 'second' }], true)[0]?.autoExcluded).toBe(false);
    expect(matchExpenseDuplicates([draft], [row], false)[0]?.autoExcluded).toBe(false);
    expect(matchExpenseDuplicates([{ ...draft, uniqueCard: false }], [row], true)[0]?.autoExcluded).toBe(false);
  });
  it('할인 미기재, 할인 차이, 실결제액 일치는 확인 대상으로 둔다', () => {
    const discounted = { ...row, cardDiscount: 500, payableAmount: 6500 };
    for (const patch of [{}, { cardDiscount: 0 }, { cardDiscount: 300 }, { amount: 6500 }, { amount: 6900 }]) {
      const [result] = matchExpenseDuplicates([{ ...draft, raw: { ...raw, ...patch } }], [discounted], true);
      expect(result).toMatchObject({ autoExcluded: false, duplicateCandidates: [{ id: 'occ', amount: 7000, cardDiscount: 500, budgetMonth: '2026-12' }] });
    }
    expect(matchExpenseDuplicates([{ ...draft, raw: { ...raw, cardDiscount: 500 } }], [discounted], true)[0]?.autoExcluded).toBe(true);
  });
  it('기존 지출에 누락된 예상 적립은 비교 대상으로 남긴다', () => {
    const withPoints = { ...draft, raw: { ...raw, cardPoints: 105 } };
    expect(matchExpenseDuplicates([withPoints], [row], true)[0]?.autoExcluded).toBe(false);
    expect(matchExpenseDuplicates([withPoints], [{ ...row, cardPoints: 105 }], true)[0]?.autoExcluded).toBe(true);
  });
  it('날짜·카드·가맹점 차이, 할부, AI 추정은 자동 제외하지 않는다', () => {
    for (const patch of [{ date: '2026-12-02' }, { cardId: 'other' }, { title: '카페 본점' }, { installmentNo: 1 }]) {
      expect(matchExpenseDuplicates([draft], [{ ...row, ...patch }], true)[0]).toMatchObject({ autoExcluded: false, duplicateCandidates: [{ id: 'occ' }] });
    }
    const other = { ...row, amount: 8000, approvedAmount: 8000, payableAmount: 8000, title: '가게' };
    expect(matchExpenseDuplicates([draft], [other], true)[0]?.duplicateCandidates).toHaveLength(0);
    expect(matchExpenseDuplicates([{ ...draft, raw: { ...raw, suspectedDuplicateIds: ['occ'] } }], [other], true)[0]).toMatchObject({ autoExcluded: false, duplicateCandidates: [{ id: 'occ' }] });
  });
});

describe('영수증 초안', () => {
  it('짧은 품목과 요약은 유지하고 긴 품목 나열은 줄인다', () => {
    expect(compactReceiptMemo('우유, 식빵')).toBe('우유, 식빵');
    expect(compactReceiptMemo('주류 및 식료품')).toBe('주류 및 식료품');
    expect(compactReceiptMemo('산미구엘 캔·별빛청하·가리비관자살·비비고 왕교자·쫄깃찰순대')).toBe('산미구엘 캔 외 4종');
    expect(compactReceiptMemo('우유 1,000원, 식빵 2,000원')).toBe('우유 1,000원, 식빵 2,000원');
  });
  it('일시불은 근거 없는 할부 숫자를 무시하고 카드사 약칭과 가려진 번호를 대조한다', () => {
    const parsed = aiModelDraftItemSchema.parse({ ...raw, paymentPlanText: '일시불', installmentMonths: 107, cardIssuer: '현대카드', paymentMethodName: '현대', cardLastFour: '870*' });
    expect(parsed.installmentMonths).toBeNull();
    expect(parsed.reviewNote).toBeUndefined();
    const card = { name: '현대카드 MM', issuer: '현대카드', lastFour: '8706' };
    const cards = [card, { ...card, name: '현대카드 Z', lastFour: '0070' }];
    expect(matchDraftCard(cards, parsed).card).toBe(card);
    expect(matchDraftCard(cards, { ...parsed, cardIssuer: '0014 현대', paymentMethodName: '0014 현대' }).card).toBe(card);
    expect(matchDraftCard(cards, { ...parsed, paymentMethodName: '현대카드 Z' }).card).toBeNull();
    expect(matchDraftCard([...cards, { ...card, lastFour: '8709' }], parsed).card).toBeNull();
  });
  it.each([
    ['무이자 3개월', 3],
    ['할부 06', 6],
    ['12개월 할부', 12],
    ['일시불 / 37,220', null],
    [null, null]
  ])('납부 방식 %s에서 명시된 개월 수만 추출한다', (paymentPlanText, expected) => {
    expect(aiModelDraftItemSchema.parse({ ...raw, paymentPlanText }).installmentMonths).toBe(expected);
  });
  it.each(['107', '할부', '할부 121개월', '승인번호 12345678'])('납부 방식이 불명확하면 확인을 요청한다 (%s)', (paymentPlanText) => {
    const parsed = aiModelDraftItemSchema.parse({ ...raw, paymentPlanText });
    expect(parsed.installmentMonths).toBeNull();
    expect(parsed.reviewNote).toBeTruthy();
  });
});

describe('card identification', () => {
  const mm = { name: '현대카드 MM', issuer: '현대카드', lastFour: '0012' };
  const cards = [mm, { name: '현대카드 Z', issuer: '현대카드', lastFour: '3456' }, { name: '신한카드', issuer: '신한카드', lastFour: '0012' }];
  it('matches issuer and masked suffix or a unique normalized name', () => {
    expect(matchDraftCard(cards, { paymentMethodName: null, cardIssuer: '현대', cardLastFour: '0012' }).card).toBe(mm);
    expect(matchDraftCard(cards, { paymentMethodName: '현대카드MM' }).card).toBe(mm);
    const alias = { ...mm, name: '생활비 카드', productName: mm.name };
    expect(matchDraftCard([alias], { paymentMethodName: '현대카드MM' }).card).toBe(alias);
    expect(matchDraftCard(cards, { paymentMethodName: null, cardLastFour: '3456' }).card).toBe(cards[1]);
  });
  it.each(['*012', '0*12', '00*2', '001*'])('가려진 위치를 유지하고 카드사까지 일치하는 카드 한 장만 연결한다 (%s)', (cardLastFour) => {
    const parsed = aiModelDraftItemSchema.parse({ ...raw, cardIssuer: '현대', paymentMethodName: null, cardLastFour });
    expect(matchDraftCard(cards, parsed).card).toBe(mm);
    expect(matchDraftCard(cards, { ...parsed, cardIssuer: null }).card).toBeNull();
  });

  it('세 자리 중복, 위치 불일치, 단서 부족과 카드사 충돌은 직접 선택한다', () => {
    const partial = { cardIssuer: '현대', paymentMethodName: null, cardLastFour: '870*' };
    const first = { ...mm, lastFour: '8706' };
    expect(matchDraftCard([first, { ...mm, lastFour: '0870' }], partial).card).toBe(first);
    const second = { ...mm, lastFour: '8709' };
    expect(matchDraftCard([first, { ...mm, lastFour: '0870' }, second], partial)).toEqual({ card: null, recommendations: [first, second] });
    expect(matchDraftCard([first], { ...partial, cardLastFour: '*870' }).card).toBeNull();
    expect(matchDraftCard([first], { ...partial, cardLastFour: '87**' }).card).toBe(first);
    expect(matchDraftCard([first], { paymentMethodName: null, cardLastFour: '87**' })).toEqual({ card: null, recommendations: [first] });
    expect(matchDraftCard([first], { ...partial, cardIssuer: '국민' }).card).toBeNull();
    expect(matchDraftCard([{ ...first, lastFour: null }], partial).card).toBeNull();
  });
  it.each(['0**2', '***2', '****'])('두 자리 이하라도 카드사와 카드명으로 한 장만 특정되면 연결한다 (%s)', (cardLastFour) => {
    const partial = { cardIssuer: '현대', paymentMethodName: '현대카드 MM', cardLastFour };
    const other = { ...mm, name: '현대카드 Z', lastFour: '0092' };
    expect(matchDraftCard([mm, other], partial).card).toBe(mm);
    expect(matchDraftCard([mm, other], { ...partial, paymentMethodName: null }).card).toBeNull();
    expect(matchDraftCard([mm, other], { ...partial, cardIssuer: null }).card).toBe(mm);
    expect(matchDraftCard([mm, other], { ...partial, cardIssuer: '국민' }).card).toBeNull();
    expect(matchDraftCard([mm, { ...mm, lastFour: '0092' }], partial).card).toBeNull();
  });
  it('두 자리의 위치와 카드명이 충돌하면 연결하지 않는다', () => {
    expect(matchDraftCard(cards, { cardIssuer: '현대', paymentMethodName: mm.name, cardLastFour: '01**' }).card).toBeNull();
    expect(matchDraftCard(cards, { cardIssuer: '현대', paymentMethodName: null, cardLastFour: '**12' }).card).toBe(mm);
    expect(matchDraftCard([{ ...mm, lastFour: null }], { cardIssuer: '현대', paymentMethodName: mm.name, cardLastFour: '****' }).card).toMatchObject({ name: mm.name });
  });
  it('requires selection on collisions and conflicting evidence', () => {
    expect(matchDraftCard(cards, { paymentMethodName: null, cardLastFour: '0012' }).card).toBeNull();
    expect(matchDraftCard(cards, { paymentMethodName: null, cardIssuer: '현대카드' }).card).toBeNull();
    expect(matchDraftCard(cards, { paymentMethodName: mm.name, cardLastFour: '3456' }).card).toBeNull();
    expect(matchDraftCard([...cards, mm], { paymentMethodName: mm.name, cardLastFour: '0012' }).card).toBeNull();
  });
});

it('승인액이 같아도 신규 선불금이나 일부 발급 정보가 있으면 자동 제외하지 않는다', () => {
  const incoming = { ...draft, raw: aiModelDraftItemSchema.parse({ ...raw, prepaidAmount: 3460, prepaidReceiptType: '소득공제용', prepaidReceiptAmount: 2000 }) };
  expect(matchExpenseDuplicates([incoming], [row], true)[0]?.autoExcluded).toBe(false);
  const saved = { ...row, prepaidAmount: '3460' };
  expect(matchExpenseDuplicates([incoming], [saved], true)[0]?.autoExcluded).toBe(false);
  expect(matchExpenseDuplicates([incoming], [{ ...saved, prepaidReceiptType: '소득공제용', prepaidReceiptAmount: '2000' }], true)[0]?.autoExcluded).toBe(true);
});
