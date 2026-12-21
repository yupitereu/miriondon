import { read, utils } from '@e965/xlsx';
import { BadRequestException } from '@nestjs/common';

export type StatementRow = {
  date: string;
  title: string;
  amount: number;
  cardDiscount: number | null;
  cardPoints: number | null;
  cardLastFour?: string;
  cardName?: string;
  issuer?: string;
  time?: string;
  installmentMonths?: number;
  reviewNote?: string;
};

// 마스킹 위치와 앞자리 0을 보존하고 카드번호 열의 끝 네 자리만 추출한다.
export const statementCardSuffix = (text: string) => /(?:^|[*-]\s*|\()([0-9*]{4})\)?$/.exec(text.trim().replace(/[xX•＊]/g, '*'))?.[1];

export const statementNumber = (text: string) => {
  const value = text.replace(/(?:원|P)$/i, '').trim();
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(value)) return null;
  const n = Number(value.replace(/,/g, ''));
  return Number.isSafeInteger(n) && n <= 999_999_999_999 ? n : null;
};

export const statementText = (rows: StatementRow[], cancelled: number) =>
  ['원본 거래 목록. 취소 상태 ' + cancelled + '건은 신규 등록 대상에서 제외됨. 같은 날짜·금액도 행별로 유지.', ...rows.map((row) => JSON.stringify(row))].join('\n');

export function isKbStatementBuffer(buffer: Buffer): boolean {
  try {
    const book = read(buffer, { type: 'buffer', cellFormula: false, cellHTML: false, cellStyles: false, sheetRows: 30 });
    const sheet = book.Sheets[book.SheetNames[0]!];
    if (!sheet || book.SheetNames.length !== 1 || !sheet['!ref']) return false;
    const cells = utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: true, defval: '' }).map((row) => row.map((value) => String(value).trim()));
    return cells.some((row) => row.includes('이용일') && row.includes('이용하신곳'));
  } catch {
    return false;
  }
}

const MAX_GENERIC_SHEET_ROWS = 200;
const MAX_GENERIC_SHEET_COLS = 64;
const MAX_GENERIC_SHEETS = 5;

export function parseGenericSpreadsheet(buffer: Buffer, fileName: string): { text: string } {
  let book: ReturnType<typeof read>;
  try {
    book = read(buffer, { type: 'buffer', cellFormula: false, cellHTML: false, cellStyles: false, sheetRows: MAX_GENERIC_SHEET_ROWS });
  } catch {
    throw new BadRequestException(`엑셀 파일(${fileName})을 읽지 못했어요. 비밀번호가 걸려 있거나 손상된 파일인지 확인해 주세요.`);
  }

  const sheetNames = book.SheetNames.slice(0, MAX_GENERIC_SHEETS);
  const sections: string[] = [];

  for (const sheetName of sheetNames) {
    const sheet = book.Sheets[sheetName];
    if (!sheet || !sheet['!ref']) continue;
    const range = utils.decode_range(sheet['!fullref'] || sheet['!ref']);
    if (range.e.r >= MAX_GENERIC_SHEET_ROWS || range.e.c >= MAX_GENERIC_SHEET_COLS) {
      throw new BadRequestException('표가 너무 길어요. 기간을 나누어 다시 첨부해 주세요.');
    }

    const rawRows = utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: false, defval: '' });
    const lines: string[] = [];
    for (const rawRow of rawRows) {
      const cells = rawRow.map((value) => String(value ?? '').replace(/[\r\n\t]+/g, ' ').trim());
      while (cells.length > 0 && cells[cells.length - 1] === '') {
        cells.pop();
      }
      if (!cells.some(Boolean)) continue;
      lines.push(cells.join(' | '));
    }

    if (lines.length === 0) continue;
    sections.push(sheetNames.length > 1 ? `[시트: ${sheetName}]\n${lines.join('\n')}` : lines.join('\n'));
  }

  const text = sections.join('\n\n').trim();
  if (!text) {
    throw new BadRequestException(`엑셀 파일(${fileName})에서 읽을 수 있는 표 내용을 찾지 못했어요.`);
  }
  return { text };
}

export function parseKbStatement(buffer: Buffer) {
  const invalid = () => new BadRequestException('국민카드 결제예정내역 또는 카드이용내역 원본 XLS를 확인해 주세요. 다른 양식이나 암호 파일은 CSV로 변환해 주세요.');
  let cells: string[][];
  try {
    const book = read(buffer, { type: 'buffer', cellFormula: false, cellHTML: false, cellStyles: false, sheetRows: 130 });
    const sheet = book.Sheets[book.SheetNames[0]!];
    if (!sheet || book.SheetNames.length !== 1 || !sheet['!ref']) throw invalid();
    const range = utils.decode_range(sheet['!fullref'] || sheet['!ref']);
    if (range.e.r >= 130 || range.e.c >= 64) throw new BadRequestException('표가 너무 길어요. 기간을 나누어 다시 첨부해 주세요.');
    cells = utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: true, defval: '' }).map((row) => row.map((value) => String(value).trim()));
  } catch (error) {
    if (error instanceof BadRequestException) throw error;
    throw invalid();
  }
  const start = cells.findIndex((row) => row.includes('이용일') && row.includes('이용하신곳'));
  const header = cells[start]?.map((value) => value.replace(/\s+/g, ''));
  if (!header) throw invalid();
  const billed = header.includes('청구원금');
  const required = billed ? ['이용카드', '이용금액', '적립예정포인트리'] : ['이용카드명', '국내이용금액(원)', '적립(예상)포인트리', '상태'];
  if (![...required, '결제방법', '할인금액'].every((name) => header.includes(name))) throw invalid();
  const rows: StatementRow[] = [];
  const reversals: { title: string; cardName: string; amount: number; date: string }[] = [];
  let cancelled = 0;
  for (const row of cells.slice(start + 1)) {
    const get = (name: string) => row[header.indexOf(name)] ?? '';
    const date = get('이용일').replaceAll('.', '-');
    if (!date && !get('이용하신곳')) continue;
    const title = get('이용하신곳');
    const amount = statementNumber(get(billed ? '이용금액' : '국내이용금액(원)'));
    const status = get('상태');
    const cardName = get('이용카드명');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !title || !amount || Number(get('해외이용금액($)'))) throw invalid();
    if (status.includes('취소')) {
      cancelled++;
      if (status === '취소전표매입') reversals.push({ title, cardName, amount, date });
      continue;
    }
    const method = get('결제방법');
    const months = /^(?:무이자|할부)\s*(\d+)(?:개월)?$/.exec(method)?.[1];
    if (method !== '일시불' && (!months || billed)) throw invalid();
    const discount = statementNumber(get('할인금액'));
    const points = statementNumber(get(billed ? '적립예정포인트리' : '적립(예상)포인트리'));
    const lastFour = statementCardSuffix(get('카드번호') || get('이용카드'));
    const uncertain = billed
      ? discount === null || statementNumber(get('청구원금')) !== amount - discount || ['수수료', '연체료', '할인서비스'].some((k) => Number(get(k)) !== 0)
      : !['전표매입', '승인'].includes(status);
    rows.push({
      date,
      title,
      amount,
      issuer: 'KB국민카드',
      cardDiscount: discount,
      cardPoints: points,
      ...(lastFour ? { cardLastFour: lastFour } : {}),
      ...(cardName ? { cardName } : {}),
      ...(!billed ? { time: get('이용시간') } : {}),
      ...(months ? { installmentMonths: Number(months) } : {}),
      ...(uncertain ? { reviewNote: '청구 금액 또는 거래 상태 확인 필요' } : {})
    });
  }
  // 취소전표에 원승인 연결 정보가 없어 금액만으로 상계하지 않는다.
  for (const row of rows) {
    const related = reversals.filter((r) => r.cardName === row.cardName && r.date >= row.date && (r.title === row.title || r.title.startsWith(row.title + '-')));
    if (!related.length) continue;
    const total = related.reduce((sum, r) => sum + r.amount, 0);
    if (row.amount !== total && rows.some((other) => other.cardName === row.cardName && other.title === row.title && other.amount === total && related.every((r) => r.date >= other.date))) continue;
    row.reviewNote = '같은 가맹점에 취소전표 ' + related.length + '건(' + total.toLocaleString('ko-KR') + '원)이 있어요. 원거래를 확인해 주세요.';
  }
  if (rows.length + cancelled > 100) throw new BadRequestException('100건 이하로 기간을 나누어 다시 첨부해 주세요.');
  if (!rows.length && !cancelled) throw invalid();
  const summary = cells.slice(0, start);
  const total = rows.reduce((sum, row) => sum + row.amount, 0);
  if (billed) {
    const counts = summary.find((row) => row[0] === '총건수');
    if (counts && statementNumber(counts[2] ?? '') !== rows.length) throw invalid();
  } else {
    const counts = summary.find((row) => row[0]?.replace(/\s/g, '') === '정상/취소(건)' && row[1] === '국내');
    if (counts) {
      const [normal, reversed] = (counts[2] ?? '').split('/').map(statementNumber);
      const [approved] = (counts[9] ?? '').split('/').map(statementNumber);
      if (normal !== rows.length || reversed !== cancelled || total !== approved) throw invalid();
    }
  }
  return { text: statementText(rows, cancelled), statementRows: rows };
}
