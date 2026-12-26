import { BadRequestException } from '@nestjs/common';

import { MAX_IMPORT_ROWS, statementCardSuffix, statementNumber, statementText, type StatementRow } from './ai-transaction-table';

export function parseKbStatement(cells: string[][]) {
  const invalid = () => new BadRequestException('국민카드 결제예정내역 또는 카드이용내역 원본 XLS를 확인해 주세요. 다른 양식이나 암호 파일은 CSV로 변환해 주세요.');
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
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date || !title || !amount || Number(get('해외이용금액($)')))
      throw invalid();
    if (/취소|거절/.test(status)) {
      cancelled++;
      if (status === '취소전표매입') reversals.push({ title, cardName, amount, date });
      continue;
    }
    const method = get('결제방법');
    const months = /^(?:무이자|할부)\s*(\d+)(?:개월)?$/.exec(method)?.[1];
    if (method !== '일시불' && (!months || billed || Number(months) < 2 || Number(months) > 120)) throw invalid();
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
  if (rows.length + cancelled > MAX_IMPORT_ROWS) throw new BadRequestException('1,000건 이하로 기간을 나누어 다시 첨부해 주세요.');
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
  return { text: statementText(rows, cancelled), statementRows: rows, cancelled };
}
