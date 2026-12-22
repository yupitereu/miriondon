import { read, utils } from '@e965/xlsx';
import { BadRequestException } from '@nestjs/common';

export const MAX_IMPORT_ROWS = 1000;
export const IMPORT_BATCH_SIZE = 50;

export type StatementRow = {
  sourceRowId?: string;
  net?: number;
  installmentFee?: number;
  installmentRound?: number;
  installmentPrincipal?: number;
  approvedAmount?: number;
  excludedFromStats?: boolean;
  paymentFlag?: string;
  paymentOwnerName?: string;
  income?: { payer: string; type: string; account: string };
  memberName?: string;
  categoryName?: string;
  recurringDay?: number;
  details?: string;
  performance?: boolean;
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

const MAX_GENERIC_SHEET_ROWS = MAX_IMPORT_ROWS + 32;
const MAX_GENERIC_SHEET_COLS = 64;
const MAX_GENERIC_SHEETS = 5;

export function parseSpreadsheet(buffer: Buffer, fileName: string) {
  let book: ReturnType<typeof read>;
  try {
    book = read(buffer, { type: 'buffer', cellFormula: false, cellHTML: false, cellStyles: false, dateNF: 'yyyy-mm-dd', sheetRows: MAX_GENERIC_SHEET_ROWS });
  } catch {
    throw new BadRequestException(`엑셀 파일(${fileName})을 읽지 못했어요. 비밀번호가 걸려 있거나 손상된 파일인지 확인해 주세요.`);
  }

  if (book.SheetNames.length > MAX_GENERIC_SHEETS) throw new BadRequestException('시트를 5개 이하로 나눠 주세요.');
  const sheetNames = book.SheetNames;
  const sections: string[] = [];
  const tables: string[][][] = [];

  for (const sheetName of sheetNames) {
    const sheet = book.Sheets[sheetName];
    if (!sheet || !sheet['!ref']) continue;
    const range = utils.decode_range(sheet['!fullref'] || sheet['!ref']);
    if (range.e.r >= MAX_GENERIC_SHEET_ROWS || range.e.c >= MAX_GENERIC_SHEET_COLS) {
      throw new BadRequestException('표가 너무 길어요. 기간을 나누어 다시 첨부해 주세요.');
    }

    const rawRows = utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: false, defval: '' });
    const lines: string[][] = [];
    for (const rawRow of rawRows) {
      const cells = rawRow.map((value) =>
        String(value ?? '')
          .replace(/[\r\n\t]+/g, ' ')
          .trim()
      );
      while (cells.length > 0 && cells[cells.length - 1] === '') {
        cells.pop();
      }
      if (!cells.some(Boolean)) continue;
      lines.push(cells);
    }

    if (lines.length === 0) continue;
    if (sheetNames.length === 1 && lines.some((row) => row.includes('이용일') && row.includes('이용하신곳'))) {
      const kbCells = utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: true, defval: '' }).map((row) => row.map((value) => String(value).trim()));
      return { kbCells };
    }
    tables.push(lines);
    const section = lines.map((cells) => cells.join(' | ')).join('\n');
    sections.push(sheetNames.length > 1 ? `[시트: ${sheetName}]\n${section}` : section);
  }

  const text = sections.join('\n\n').trim();
  if (!text) {
    throw new BadRequestException(`엑셀 파일(${fileName})에서 읽을 수 있는 표 내용을 찾지 못했어요.`);
  }
  return { text, tables };
}

/** 열 이름을 확인할 수 있는 표만 자동 매핑한다. 인식한 표의 잘못된 행은 조용히 건너뛰지 않는다. */
export function parseTransactionTable(table: string[][], prefix?: string) {
  const payers = ['지급처', '수입처', '입금처', '소득처', '지급자'];
  const merchants = ['가맹점명', '가맹점', '거래처', '이용하신곳', '사용처', '이용가맹점'];
  const dates = ['거래일', '거래일자', '일자', '날짜', '실행일', '매월'];
  const incomeDates = [...dates, '입금일', '지급일', '수입일', '입금일자', '지급일자'];
  const expenseDates = [...dates, '이용일', '이용일자', '승인일', '승인일자', '승인일시', '이용일시'];
  const incomeAmounts = ['실수령액', '입금액', '수입금액', '입금금액', '지급액', '수입액', '금액'];
  const expenseAmounts = ['승인금액', '국내이용금액', '이용금액', '결제금액', '거래금액', '금액'];
  const normalize = (cell: string) => cell.replace(/\s+|\(원\)/g, '');
  const start = table.findIndex((row) => {
    const cells = row.map(normalize);
    return (cells.some((c) => payers.includes(c)) && cells.some((c) => incomeDates.includes(c))) || (cells.some((c) => merchants.includes(c)) && cells.some((c) => expenseDates.includes(c)));
  });
  const header = table[start]?.map(normalize);
  if (!header) return;
  if (!prefix && header.includes('지불상태') && table.slice(start + 1).some((row) => /^\d{1,2}$/.test(row[header.indexOf('거래일')] ?? ''))) return;
  const income = header.some((c) => payers.includes(c));
  if (prefix && income) return;
  const amounts = income ? incomeAmounts : [...expenseAmounts, '실거래액'];
  if (!header.some((c) => amounts.includes(c))) return;
  // 급여명세서·혼합 거래는 지급과 공제를 한 줄로 축약하지 않는다.
  if (
    income &&
    (header.some((c) => /공제|세금|소득세|보험료|기본급|수당|과세|지출|출금|사용처|가맹점|총지급|지급총|예산반영|시작월/.test(c)) || header.filter((c) => amounts.includes(c)).length !== 1)
  )
    return;
  const rows: StatementRow[] = [];
  let cancelled = 0;
  for (const [index, cells] of table.slice(start + 1).entries()) {
    if (!cells.some((cell) => cell.trim())) continue;
    const read = (...labels: string[]) => {
      for (const label of labels) {
        const value = cells[header.indexOf(label)]?.trim();
        if (value) return value;
      }
      return '';
    };
    const invalid = () =>
      new BadRequestException(
        income ? `표의 ${start + index + 2}번째 행에서 입금일, 지급처, 수입 금액을 확인해 주세요.` : `표의 ${start + index + 2}번째 행에서 거래일, 가맹점, 금액 또는 할부 정보를 확인해 주세요.`
      );
    const dateText = read(...(income ? incomeDates : expenseDates)).replace(/^매월\s*(\d{1,2})일?$|^(\d{1,2})일$/, '$1$2');
    const title = read(...(income ? payers : merchants));
    if (['합계', '소계', '총계'].includes(title) && ['', '-'].includes(dateText)) continue;
    const dayOnly = !!prefix && /^\d{1,2}$/.test(dateText);
    const fixed = !prefix && (income || header.includes('상세내역') || header.includes('실행일') || header.includes('매월')) && /^\d{1,2}$/.test(dateText);
    const match = /^(\d{4})[.\-/년]?\s*(\d{1,2})[.\-/월]?\s*(\d{1,2})일?\.?(?:[ T](\d{2}:\d{2}(?::\d{2})?))?$/.exec(dateText);
    const date = dayOnly ? dateText : match ? [match[1], match[2]?.padStart(2, '0'), match[3]?.padStart(2, '0')].join('-') : '';

    if (!title || (fixed || dayOnly ? Number(dateText) < 1 || Number(dateText) > 31 : !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date)) throw invalid();
    const status = read('승인구분', '상태', '이용구분', '승인상태');
    if (/취소|거절/.test(status) || !['', '-'].includes(read('취소일'))) {
      cancelled++;
      continue;
    }
    const amountText = read(...(!income && read('회차', '할부회차') ? ['결제금액', ...amounts] : amounts));
    const negative = !!prefix && amountText.startsWith('-');
    const amount = statementNumber(negative ? amountText.slice(1) : amountText);
    const common = { date, title, recurringDay: fixed ? Number(dateText) : undefined, memberName: read('사용자', '실사용자', '구성원', '소유자', '수입자') || undefined };
    if (income) {
      if (!amount) throw invalid();
      rows.push({
        ...common,
        amount,
        title: read('수입명', '제목', '항목', '상세내역', '내용', '적요') || title,
        income: { payer: title, type: read('수입유형', '수입구분', '소득유형', '소득구분', '유형', '분류', '구분'), account: read('입금계좌', '입금통장', '계좌명', '계좌', '통장', '입금수단') },
        cardDiscount: null,
        cardPoints: null
      });
      continue;
    }
    const number = (...labels: string[]) => {
      const value = read(...labels);
      if (!value || value === '-') return null;
      const n = statementNumber(value);
      if (n === null) throw invalid();
      return n;
    };
    const discount = number('할인금액', '할인액', '할인');
    const round = number('회차', '할부회차');
    const fee = round ? number('할부수수료', '수수료', '이자') : null;
    const method = read('할부개월', '할부개월수', '할부기간', ...(round ? ['기간'] : []), '결제방법', '할부');
    const months = /^(?:무이자|할부)?\s*(\d+)(?:개월)?$/.exec(method)?.[1];
    if (amount === null || (!fixed && !amount) || (discount ?? 0) > amount || Number(months) > 120 || (!months && !['', '-', '일시불', '신용', '체크'].includes(method))) throw invalid();
    rows.push({
      ...common,
      amount: negative ? -amount : amount,
      ...(prefix ? { sourceRowId: prefix + '-' + (index + 1), net: negative ? undefined : (number('실거래액') ?? amount - (discount ?? 0)) } : {}),
      cardDiscount: discount,
      cardPoints: number('포인트적립', '적립포인트', '포인트', '적립예정포인트리', '적립(예상)포인트리'),
      time: read('승인시간', '승인시각', '이용시간', '거래시간') || match?.[4],
      cardName: read('카드명', '이용카드명', '결제수단', '카드상품명') || undefined,
      issuer: read('카드사') || undefined,
      cardLastFour: statementCardSuffix(read('카드번호', '이용카드')),
      ...(round
        ? {
            installmentRound: round,
            installmentFee: fee ?? undefined,
            installmentPrincipal: number('납부원금', '할부원금') ?? amount - (fee ?? 0),
            approvedAmount: number('승인금액', '총승인금액') ?? undefined
          }
        : {}),
      excludedFromStats: read('통계제외') === 'Y' || undefined,
      paymentFlag: read('지불상태') || undefined,
      paymentOwnerName: read('결제수단소유자', '카드소유자') || undefined,
      installmentMonths: Number(months) >= 2 ? Number(months) : undefined,
      categoryName: read('분류', '카테고리', '구분') || undefined,
      details: read('상세내역') || undefined,
      performance: read('실적산정') === 'Y' ? true : read('실적산정') === 'N' ? false : undefined
    });
  }
  if (!rows.length && !cancelled) return;
  if (rows.length + cancelled > MAX_IMPORT_ROWS) throw new BadRequestException('거래는 취소 포함 1,000건까지 처리할 수 있어요.');
  return { statementRows: rows, cancelled };
}
