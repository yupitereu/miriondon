import type { PaymentStatus } from '@/shared/expense-form/expense-form-model';

export const CARD_IMPORT_SAMPLES = [
  { id: 'kb-usage', issuer: 'KB국민카드', kind: 'usage', label: '카드 이용내역', filename: 'KB국민카드_카드이용내역.xls' },
  { id: 'kb-bill', issuer: 'KB국민카드', kind: 'bill', label: '결제예정내역', filename: 'KB국민카드_결제예정내역.xls' },
  { id: 'hyundai-usage', issuer: '현대카드', kind: 'usage', label: '카드 이용내역', filename: 'hyundaicard_이용내역.xls' },
  { id: 'hyundai-bill', issuer: '현대카드', kind: 'bill', label: '이용대금명세서', filename: 'hyundaicard_명세서.xls' }
] as const;

export type CardImportSample = (typeof CARD_IMPORT_SAMPLES)[number];
export const findImportSample = (filename: string) => CARD_IMPORT_SAMPLES.find((sample) => sample.filename === filename.normalize('NFC'));
export type ImportAction = 'review' | 'create' | 'link' | 'matched' | 'skip';
export type SourceCardId = 'first' | 'second';

export type InstallmentCharge = { round: number; months: number; principal: number; fee: number };

export type ImportRow = {
  id: string;
  sourceCardId: SourceCardId;
  date: string;
  merchant: string;
  amount: number;
  category: string;
  action: ImportAction;
  issue?: string;
  sourceDetails?: { label: string; value: string }[];
  sourceNote?: string;
  installmentMonths?: number;
  installmentCharge?: InstallmentCharge;
  cancellation?: boolean;
  canRegisterFromBill?: boolean;
  sourceExcluded?: boolean;
  includeInCardPerformance?: boolean;
  existing?: {
    amount: number;
    category: string;
    date: string;
    transactionDate?: string;
    merchant?: string;
    approvedAmount?: number;
    paymentStatus?: PaymentStatus;
    installmentCharge?: InstallmentCharge;
    installmentType?: 'interest-free' | 'interest';
  };
};

export const IMPORT_CARDS = {
  KB국민카드: [
    { id: 'kb-1', name: 'KB국민 Easy shopping 티타늄', last4: '1234', owner: '영수', paymentAccount: 'KB 국민ONE 통장' },
    { id: 'kb-2', name: '국민카드 탄탄대로', last4: '5678', owner: '영숙', paymentAccount: '신한 주거래 통장' }
  ],
  현대카드: [
    { id: 'hyundai-1', name: '신한카드 Deep Dream', last4: '8842', owner: '영수', paymentAccount: 'KB 국민ONE 통장' },
    { id: 'hyundai-2', name: '현대카드 ZERO', last4: '9012', owner: '영숙', paymentAccount: '신한 주거래 통장' },
    { id: 'hyundai-3', name: '신한 데일리 체크', last4: '0412', owner: '정숙', paymentAccount: '우리 생활비 통장' }
  ]
} as const;

export const getImportCards = (sample: CardImportSample) => IMPORT_CARDS[sample.issuer].map((card) => ({ ...card, label: `${card.name} · ${card.last4} · ${card.owner}` }));

export const getSourceCard = (sample: CardImportSample, id: SourceCardId) => {
  const card = IMPORT_CARDS[sample.issuer][id === 'first' ? 0 : 1];
  const name = sample.id === 'kb-usage' && id === 'second' ? undefined : card.name;
  const last4 = sample.id === 'kb-usage' ? card.last4 : undefined;
  const label = [name, last4 ? `끝 4자리 ${last4}` : undefined].filter(Boolean).join(' · ');
  return { label, name, last4, fixtureCardId: card.id };
};

const normalizeCardName = (name: string) => name.normalize('NFKC').replace(/\s+/g, '').toLowerCase();

export const getImportCardCandidates = (sample: CardImportSample, sourceId: SourceCardId) => {
  const { name, last4 } = getSourceCard(sample, sourceId);
  if (!name && !last4) return [];

  return getImportCards(sample).filter((card) => (!name || normalizeCardName(card.name) === normalizeCardName(name)) && (!last4 || card.last4 === last4));
};

export const suggestImportCardLinks = (sample: CardImportSample, sourceIds: readonly SourceCardId[]) => {
  const uniqueMatches = sourceIds.flatMap((sourceId) => {
    const candidates = getImportCardCandidates(sample, sourceId);
    const candidate = candidates.length === 1 ? candidates[0] : undefined;
    return candidate ? [{ sourceId, cardId: candidate.id }] : [];
  });
  const links: Partial<Record<SourceCardId, string>> = {};

  for (const match of uniqueMatches) {
    if (uniqueMatches.some((other) => other.sourceId !== match.sourceId && other.cardId === match.cardId)) continue;
    links[match.sourceId] = match.cardId;
  }

  return links;
};

// Synthetic examples. Original card files and transaction data are not used in the preview.
const usageRows: ImportRow[] = [
  { id: '1', sourceCardId: 'first', date: '2026.11.21', merchant: '동네 베이커리', amount: 12800, category: '식비', action: 'create' },
  { id: '2', sourceCardId: 'second', date: '2026.11.19', merchant: '우리동네 마트', amount: 68300, category: '', action: 'create', issue: '여러 분류에 해당할 수 있어요.' },
  {
    id: '3',
    sourceCardId: 'first',
    date: '2026.11.17',
    merchant: '북문 서점',
    amount: 24000,
    category: '기타',
    action: 'link',
    issue: '가맹점 표기는 다르지만 카드·이용일·금액이 일치해요.',
    existing: { merchant: '북문북스', amount: 24000, category: '기타', date: '2026.11.17' }
  },
  {
    id: '4',
    sourceCardId: 'first',
    date: '2026.11.15',
    merchant: '한빛 가전',
    amount: 360000,
    category: '생활',
    action: 'create',
    installmentMonths: 3,
    sourceDetails: [{ label: '할부 기간', value: '3개월' }],
    sourceNote: '회차별 청구액은 명세서에서 확인할 수 있어요.'
  },
  {
    id: '5',
    sourceCardId: 'second',
    date: '2026.11.13',
    merchant: '산책 의류점',
    amount: 31000,
    category: '쇼핑',
    action: 'link',
    issue: '부분 취소 · 원거래를 확인해 주세요.',
    cancellation: true,
    sourceDetails: [
      { label: '취소 금액', value: '18,000원' },
      { label: '취소일', value: '2026.11.20' }
    ],
    existing: { amount: 49000, category: '쇼핑', date: '2026.11.13', paymentStatus: '납부 대기' }
  },
  { id: '6', sourceCardId: 'second', date: '2026.11.12', merchant: '시내 버스', amount: 2600, category: '교통', action: 'create', includeInCardPerformance: false }
];

const billRows: ImportRow[] = [
  {
    id: '1',
    sourceCardId: 'first',
    date: '2026.10.20',
    merchant: '한빛 가전',
    amount: 122400,
    category: '생활',
    action: 'link',
    issue: '이번 회차에 이자·수수료가 추가됐어요.',
    installmentCharge: { round: 2, months: 3, principal: 120000, fee: 2400 },
    existing: {
      amount: 120000,
      category: '생활',
      date: '2026.11.14',
      transactionDate: '2026.10.20',
      approvedAmount: 360000,
      paymentStatus: '납부 대기',
      installmentType: 'interest',
      installmentCharge: { round: 2, months: 3, principal: 120000, fee: 0 }
    }
  },
  {
    id: '2',
    sourceCardId: 'second',
    date: '2026.11.02',
    merchant: '해외 서점',
    amount: 42500,
    category: '기타',
    action: 'link',
    issue: '원화 청구액이 달라요.',
    canRegisterFromBill: true,
    sourceDetails: [
      { label: '납부 방식', value: '일시불' },
      { label: '이용 금액', value: '41,000원' }
    ],
    existing: { amount: 41000, category: '기타', date: '2026.11.02', paymentStatus: '납부 대기' }
  },
  {
    id: '3',
    sourceCardId: 'first',
    date: '2026.11.01',
    merchant: '동네 베이커리',
    amount: 12800,
    category: '식비',
    action: 'matched',
    issue: '이미 연결된 거래이고 청구 금액이 같아요.',
    canRegisterFromBill: true,
    sourceDetails: [{ label: '납부 방식', value: '일시불' }],
    existing: { amount: 12800, category: '식비', date: '2026.11.01' }
  },
  {
    id: '4',
    sourceCardId: 'first',
    date: '2026.10.29',
    merchant: '푸른 정기구독',
    amount: 9900,
    category: '통신',
    action: 'create',
    canRegisterFromBill: true,
    sourceDetails: [{ label: '납부 방식', value: '일시불' }]
  },
  {
    id: '5',
    sourceCardId: 'second',
    date: '2026.10.27',
    merchant: '시장 반찬가게',
    amount: 18500,
    category: '식비',
    action: 'create',
    canRegisterFromBill: true
  },
  {
    id: '6',
    sourceCardId: 'second',
    date: '2026.09.24',
    merchant: '단풍 가구점',
    amount: 64000,
    category: '',
    action: 'skip',
    issue: '연결할 거래와 최초 할부 정보를 확인할 수 없어요.',
    sourceDetails: [{ label: '할부 회차', value: '4/6회차' }],
    sourceNote: '카드 이용내역에서 최초 할부 거래를 확인해 주세요.'
  }
];

export const makeImportRows = (sample: CardImportSample) =>
  (sample.kind === 'usage' ? usageRows : billRows).map((row) =>
    sample.id === 'hyundai-bill' && row.id === '3'
      ? {
          ...row,
          sourceDetails: [...(row.sourceDetails ?? []), { label: '예상 적립·할인율', value: '1%' }, { label: '예상 적립·할인', value: '128' }],
          sourceNote: '적립과 할인 중 어느 쪽인지 확인되지 않았어요. 청구 금액은 명세서에 나온 값이에요.'
        }
      : { ...row }
  );

export const canCreateImportRow = (sample: CardImportSample, row: ImportRow) => !row.cancellation && (sample.kind === 'usage' || row.canRegisterFromBill === true);
export const getFeeOnlyAdjustment = (row: ImportRow, charge = row.installmentCharge, amount = row.amount) => {
  const existing = row.existing;
  const previous = existing?.installmentCharge;
  if (!charge || !existing || !previous) return undefined;
  if (charge.round !== previous.round || charge.months !== previous.months || charge.principal !== previous.principal || charge.fee === previous.fee) return undefined;
  if (charge.principal + charge.fee !== amount || previous.principal + previous.fee !== existing.amount) return undefined;

  return { round: charge.round, months: charge.months, previousFee: previous.fee, nextFee: charge.fee };
};

export const reconcileImportCard = (sample: CardImportSample, sourceCardId: SourceCardId, targetId: string) => {
  const sourceCard = getSourceCard(sample, sourceCardId);
  return makeImportRows(sample)
    .filter((row) => row.sourceCardId === sourceCardId)
    .map((row): ImportRow => {
      if (targetId === 'excluded') return { ...row, action: 'skip', sourceExcluded: true, existing: undefined, issue: undefined };
      if (!row.existing || targetId === sourceCard.fixtureCardId) return row;

      if (canCreateImportRow(sample, row)) {
        return { ...row, existing: undefined, action: 'create', issue: '이 카드에 일치하는 기존 거래가 없어요.' };
      }

      return {
        ...row,
        existing: undefined,
        action: 'skip',
        issue: row.cancellation ? '취소를 반영할 원거래가 없어요.' : row.installmentCharge ? '최초 할부 정보가 없어 이 회차만으로는 등록할 수 없어요.' : '신규 등록에 필요한 거래 정보가 부족해요.'
      };
    });
};
