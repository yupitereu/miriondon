import { utils, write } from '@e965/xlsx';
import { BadRequestException } from '@nestjs/common';

import { applyStatementAmounts, parseAiAttachments, type UploadedAiFile } from './ai-attachments';
import { aiModelDraftItemSchema } from './ai.dto';

const makeFile = (originalname: string, buffer: Buffer, mimetype = 'application/octet-stream'): UploadedAiFile => ({
  originalname,
  mimetype,
  size: buffer.length,
  buffer
});

describe('parseAiAttachments', () => {
  it.each(['2026-12-25', '25일'])('수입 엑셀은 지급처와 입금 계좌, 금액을 1,000행 모두 보존한다 (%s)', async (day) => {
    const book = utils.book_new();
    const rows = Array.from({ length: 1000 }, (_, i) => [day, '회사' + i, '급여', '근로소득', '통장', i + 1]);
    utils.book_append_sheet(book, utils.aoa_to_sheet([['지급일', '지급처', '수입명', '소득 유형', '입금 계좌', '금액(원)'], ...rows]), '수입');
    const [file] = await parseAiAttachments([makeFile('income.xlsx', write(book, { type: 'buffer', bookType: 'xlsx' }))], true);
    if (file?.kind !== 'xls') throw Error();
    expect(file.statementRows).toHaveLength(1000);
    expect(file.statementRows?.[999]).toMatchObject({
      title: '급여',
      amount: 1000,
      income: { payer: '회사999', account: '통장', type: '근로소득' },
      ...(day === '25일' ? { recurringDay: 25 } : { date: day })
    });
  });
  it('지급과 공제가 있는 급여명세서는 단순 입금으로 변환하지 않는다', async () => {
    const [file] = await parseAiAttachments([makeFile('pay.csv', Buffer.from('지급일,지급처,지급액,공제액,실수령액\n2026-12-25,회사,100,10,90'))], true);
    expect(file).not.toHaveProperty('completeTable');
  });
  it('detects PNG images by magic bytes and returns data URL', async () => {
    const pngBuf = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
    const result = await parseAiAttachments([makeFile('receipt.png', pngBuf, 'image/png')]);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      kind: 'image',
      name: 'receipt.png',
      mimeType: 'image/png'
    });
    if (result[0]?.kind === 'image') {
      expect(result[0].dataUrl.startsWith('data:image/png;base64,')).toBe(true);
    }
  });

  it('extracts HTML table rows from .xls card statement exports', async () => {
    const html = '<html><body><table><tr><th>일자</th><th>가맹점</th><th>금액</th></tr><tr><td>2026.12.15</td><td>스타벅스</td><td>5,500</td></tr></table></body></html>';
    const result = await parseAiAttachments([makeFile('hyundai.xls', Buffer.from(html, 'utf8'))]);
    expect(result).toEqual([
      {
        kind: 'html_table',
        name: 'hyundai.xls',
        expenseRows: [expect.objectContaining({ title: '스타벅스', amount: 5500 })],
        bytes: Buffer.byteLength(html),
        text: '일자 | 가맹점 | 금액\n2026.12.15 | 스타벅스 | 5,500'
      }
    ]);
  });

  it('preserves the empty installment column and reconciles principal and points without treating installments as discounts', async () => {
    const row = (values: string[]) => '<tr>' + values.map((value) => '<td>' + value + '</td>').join('') + '</tr>';
    const html =
      '<table>' +
      [
        ['이용일', '이용가맹점', '이용금액', '할부/회차', '예상적립/할인율(%)', '예상적립/할인', '결제원금', '결제후잔액', '수수료(이자)'],
        ['2026년 12월 13일', '카페', '7,000', '', '1.5%', '105', '5,600', '0', '0'],
        ['2026년 12월 01일', '해외 결제', '14,910', '', '', '1,488', '14,910', '0', '0'],
        ['2026년 12월 01일', '할부', '90,000', '3/3', '1.5%', '450', '30,000', '0', '0'],
        ['2026년 12월 01일', '이자', '90,000', '', '1.5%', '450', '30,000', '0', '100'],
        ['-', '합계', '', '', '', '', '80,510', '0', '0']
      ]
        .map((cells, index) => row([...cells, ['카드번호', '1234-****-****-0012', '1234-****-****-****'][index] ?? '']))
        .join('') +
      '</table>';
    const files = await parseAiAttachments([makeFile('statement.xls', Buffer.from(html))]);
    expect(files[0]).toMatchObject({
      statementRows: [
        { date: '2026-12-13', title: '카페', amount: 7000, cardDiscount: 1400, cardPoints: 105, cardLastFour: '0012' },
        { date: '2026-12-01', title: '해외 결제', amount: 14910, cardDiscount: 0, cardPoints: 1488 }
      ]
    });
    const raw = aiModelDraftItemSchema.parse({
      kind: 'expense',
      title: '카페',
      date: '2026-12-13',
      amount: 5600,
      categoryName: null,
      paymentMethodName: null,
      memberName: null,
      memo: null,
      status: null,
      incomeType: null,
      payer: null,
      installmentMonths: null,
      suspectedDuplicateIds: null
    });
    expect(applyStatementAmounts([raw], files)[0]).toMatchObject({ cardLastFour: '0012', amount: 7000, cardDiscount: 1400, cardPoints: 105 });
    const masked = html.replace('1234-****-****-0012', '1234-****-****-0**2');
    const maskedFiles = await parseAiAttachments([makeFile('hyundaicard_test.xls', Buffer.from(masked))]);
    expect(applyStatementAmounts([{ ...raw, paymentMethodName: '현대카드 MM' }], maskedFiles)[0]).toMatchObject({ cardIssuer: '현대카드', paymentMethodName: '현대카드 MM', cardLastFour: '0**2' });
    expect(applyStatementAmounts([raw, raw], files)).toEqual([raw, raw]);
    expect(applyStatementAmounts([raw], [...files, ...files])).toEqual([raw]);
  });

  it('reads binary KB exports without turning cancellations into expenses or losing leading zeros', async () => {
    const parse = async (values: (string | number)[][]) => {
      const book = utils.book_new();
      utils.book_append_sheet(book, utils.aoa_to_sheet(values), 'sheet 1');
      return (await parseAiAttachments([makeFile('kb.xls', write(book, { bookType: 'biff8', type: 'buffer' }) as Buffer)]))[0];
    };
    expect(
      await parse([
        ['이용일', '이용카드', '이용하신곳', '결제방법', '이용금액', '할인금액', '청구원금', '적립예정포인트리'],
        ['2026.11.23', '1234-****-****-0109', '마트', '일시불', 20000, 1000, 19000, 200],
        ['2026.11.24', '1234-****-****-01X9', '카페', '일시불', 3000, 0, 3000, 0]
      ])
    ).toMatchObject({ statementRows: [{ cardLastFour: '0109', amount: 20000, cardDiscount: 1000, cardPoints: 200 }, { cardLastFour: '01*9' }] });
    const activity = await parse([
      ['이용일', '이용시간', '이용카드명', '이용하신곳', '결제방법', '국내이용금액(원)', '할인금액', '적립(예상)포인트리', '상태'],
      ['2026-11-23', '11:00', '카드', '마트', '일시불', 20000, 0, 200, '전표매입'],
      ['2026-11-24', '12:00', '카드', '마트', '일시불', 20000, 0, 200, '취소전표매입'],
      ['2026-11-24', '12:30', '카드', '보험', '할부5', 30000, 0, 0, '승인취소'],
      ['2026-11-24', '12:32', '카드', '보험', '무이자5', 30000, 0, 0, '전표매입']
    ]);
    expect(activity).toMatchObject({
      statementRows: [
        { title: '마트', reviewNote: expect.stringContaining('취소전표') },
        { title: '보험', installmentMonths: 5 }
      ]
    });
  });

  it('extracts real-time activity after a long script, omitting totals, cancellations and approval numbers', async () => {
    const html =
      '<script>' +
      ' '.repeat(2500) +
      '</script><table>' +
      [
        ['승인일', '승인시각', '카드종류', '가맹점명', '승인금액', '승인번호', '취소일', '승인구분'],
        ['2026년 12월 13일', '18:38', '4***-****-****-870*', '카페', '7,000', '99999999', '-', '전표접수'],
        ['2026년 12월 13일', '18:39', '4***-****-****-870*', '취소매장', '900', '12345678', '2026년 12월 13일', '취소'],
        ['-', '', '', '합계', '7,000', '', '', '']
      ]
        .map((row) => '<tr><td>' + row.join('</td><td>') + '</td></tr>')
        .join('') +
      '</table>';
    const [file] = await parseAiAttachments([makeFile('hyundaicard_test.xls', Buffer.from(html))]);
    expect(file).toMatchObject({ statementRows: [{ title: '카페', cardLastFour: '870*', amount: 7000, cardDiscount: null, cardPoints: null }] });
    expect(file?.kind === 'html_table' && file.statementRows?.[0]?.reviewNote).toBeUndefined();
    expect(JSON.stringify(file)).not.toMatch(/99999999|취소매장|12345678/);
  });

  it('parses UTF-8 CSV files cleanly', async () => {
    const csv = '거래일,사용처,금액\n2026-12-15,김밥천국,8000\n';
    const result = await parseAiAttachments([makeFile('kb.csv', Buffer.from(csv, 'utf8'))]);
    expect(result[0]).toMatchObject({ kind: 'csv', name: 'kb.csv', text: '거래일,사용처,금액\n2026-12-15,김밥천국,8000' });
  });

  it('parses general binary .xlsx and non-KB .xls spreadsheets into table text', async () => {
    const book = utils.book_new();
    utils.book_append_sheet(
      book,
      utils.aoa_to_sheet([
        ['구분', '거래일', '사용자', '거래처', '상세내역', '결제수단', '결제금액'],
        ['보험/대출', 5, '민구', '메리츠화재', '올인원라이프보장보험', 'Easy Shopping카드', 11830],
        ['주거/통신', 11, '민구', 'KT', '휴대폰 통신비', '현대카드MM', 38740]
      ]),
      'Sheet1'
    );
    const xlsxBuf = write(book, { bookType: 'xlsx', type: 'buffer' }) as Buffer;
    const xlsBuf = write(book, { bookType: 'biff8', type: 'buffer' }) as Buffer;

    const [xlsxResult] = await parseAiAttachments([makeFile('fixed-expenses.xlsx', xlsxBuf)]);
    expect(xlsxResult).toMatchObject({
      kind: 'xls',
      name: 'fixed-expenses.xlsx'
    });
    if (xlsxResult?.kind === 'xls') {
      expect(xlsxResult.text).toContain('구분 | 거래일 | 사용자 | 거래처 | 상세내역 | 결제수단 | 결제금액');
      expect(xlsxResult.text).toContain('보험/대출 | 5 | 민구 | 메리츠화재 | 올인원라이프보장보험 | Easy Shopping카드 | 11830');
    }

    const [xlsResult] = await parseAiAttachments([makeFile('fixed-expenses.xls', xlsBuf)]);
    expect(xlsResult).toMatchObject({
      kind: 'xls',
      name: 'fixed-expenses.xls'
    });
    if (xlsResult?.kind === 'xls') {
      expect(xlsResult.text).toContain('주거/통신 | 11 | 민구 | KT | 휴대폰 통신비 | 현대카드MM | 38740');
    }
  });

  it('rejects corrupted xlsx/zip files and unsupported extensions', async () => {
    const zipBuf = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]);
    await expect(parseAiAttachments([makeFile('sheet.xlsx', zipBuf)])).rejects.toThrow(BadRequestException);
    await expect(parseAiAttachments([makeFile('doc.docx', zipBuf)])).rejects.toThrow(BadRequestException);
    await expect(parseAiAttachments([makeFile('evil.exe', Buffer.from('MZ000000000000'))])).rejects.toThrow(BadRequestException);
  });
});

it.each(['csv', 'xlsx', 'xls', 'html'])('긴 %s 거래 표의 1,000번째 행까지 보존하고 1,001번째 행은 거부한다', async (ext) => {
  const rows = [
    ['거래일', '가맹점명', '승인금액', '카드명', '할인금액', '적립포인트'],
    ...Array.from({ length: 1001 }, (_, i) => ['2026-12-01', '가맹점 ' + i, String(1000 + i), '테스트카드', '100', '20'])
  ];
  const parse = (count: number) => {
    const data = rows.slice(0, count + 1);
    const book = utils.book_new();
    utils.book_append_sheet(book, utils.aoa_to_sheet(data), '거래');
    const buffer =
      ext === 'html'
        ? Buffer.from('<table>' + data.map((row) => '<tr><td>' + row.join('</td><td>') + '</td></tr>').join('') + '</table>')
        : ext === 'csv'
          ? Buffer.from(data.map((r) => r.join(',')).join('\n'))
          : write(book, { type: 'buffer', bookType: ext === 'xls' ? 'biff8' : 'xlsx' });
    return parseAiAttachments([makeFile('거래.' + ext, buffer)]);
  };
  const [file] = await parse(1000);
  if (!file || file.kind === 'image') throw Error('표 인식 실패');
  expect(file.statementRows).toHaveLength(1000);
  expect(file.statementRows?.at(-1)).toMatchObject({ title: '가맹점 999', amount: 1999, cardDiscount: 100, cardPoints: 20 });
  await expect(parse(1001)).rejects.toThrow('1,000건');
});
