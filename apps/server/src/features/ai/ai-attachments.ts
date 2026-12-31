import { basename, extname } from 'node:path';

import { BadRequestException } from '@nestjs/common';
import * as cheerio from 'cheerio';
import { parse } from 'csv-parse/sync';
import { PDFParse } from 'pdf-parse';
import { CanvasFactory } from 'pdf-parse/worker';

import { parseKbStatement } from './ai-card-statements';
import { expenseSheetRows } from './ai-expense-sheet';
import { IMPORT_BATCH_SIZE, MAX_IMPORT_ROWS, parseTransactionTable, parseSpreadsheet, statementCardSuffix, statementNumber, statementText, type StatementRow } from './ai-transaction-table';
import type { AiModelDraftItem } from './ai.dto';

export const MAX_AI_ATTACHMENTS = 10;
export const MAX_AI_ATTACHMENT_BYTES = 4 * 1024 * 1024;
export const MAX_AI_ATTACHMENTS_TOTAL_BYTES = 4 * 1024 * 1024;
const MAX_EXTRACTED_TEXT_CHARS = 24_000;

export type UploadedAiFile = {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
};

export type ParsedAiAttachment =
  | {
      kind: 'image';
      name: string;
      mimeType: 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif';
      bytes: number;
      dataUrl: string;
    }
  | {
      kind: 'pdf' | 'csv' | 'html_table' | 'xls' | 'text';
      name: string;
      bytes: number;
      text: string;
      expenseRows?: ReturnType<typeof expenseSheetRows>;
      statementRows?: StatementRow[];
      cancelled?: number;
      completeTable?: boolean;
    };

const sanitizeFileName = (raw: string): string => {
  const base = basename(raw || 'attachment')
    // eslint-disable-next-line no-control-regex -- 파일명에서 제어 문자를 제거해 헤더·경로 안전성을 확보한다.
    .replace(/[\r\n\t\u0000-\u001f\u007f<>"]+/g, ' ')
    .trim();
  return (base || 'attachment').slice(0, 80);
};

const detectImageMime = (buf: Buffer): 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif' | null => {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
  if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') return 'image/webp';
  const gifHeader = buf.subarray(0, 6).toString('ascii');
  if (gifHeader === 'GIF87a' || gifHeader === 'GIF89a') return 'image/gif';
  return null;
};

const isPdfBuffer = (buf: Buffer): boolean => buf.length >= 5 && buf.subarray(0, 5).toString('ascii') === '%PDF-';

const decodeKoreanFriendlyText = (buf: Buffer): string => {
  const utf8 = buf.toString('utf8');
  if (!utf8.includes('\uFFFD')) return utf8;
  try {
    return new TextDecoder('euc-kr').decode(buf);
  } catch {
    return utf8;
  }
};

const extractHtmlTableOrText = (html: string, name: string) => {
  const $ = cheerio.load(html);
  $('script, style, noscript').remove();
  const rows: string[] = [];
  const statementRows: StatementRow[] = [];
  let activity = false;
  let billingRows = 0;
  let cancelled = 0;
  const headers = new Map<unknown, string[]>();
  $('tr').each((_, tr) => {
    const cells = $(tr)
      .children('th, td')
      .map((__, cell) => $(cell).text().replace(/\s+/g, ' ').trim())
      .get();
    if (!cells.some(Boolean)) return;
    const table = $(tr).closest('table')[0];
    const names = cells.map((cell) => cell.replace(/\s+/g, ''));
    if (names.includes('승인일') && names.includes('승인금액') && names.includes('승인구분') && names.includes('가맹점명')) {
      activity = true;
      headers.set(table, names);
      return;
    }
    if (names.includes('이용금액') && names.includes('결제원금')) headers.set(table, names);
    const header = headers.get(table);
    let line = cells.join(' | ');
    if (header?.includes('승인일') && header.length !== cells.length && !/합계|소계/.test(line)) throw new BadRequestException('카드 이용내역의 열 개수가 일치하지 않아요.');
    if (header && header.length === cells.length) {
      const read = (name: string) => cells[header.indexOf(name)] ?? '';
      const cardName = read('카드명') || read('이용카드명') || read('카드상품명');
      const issuer = read('카드사') || (/^hyundaicard/i.test(name) ? '현대카드' : undefined);
      if (header.includes('승인일')) {
        const date = /^(\d{4})[년./-]\s*(\d{1,2})[월./-]\s*(\d{1,2})일?$/.exec(read('승인일'));
        if (!date) {
          if (/^(합계|소계|총계)$/.test(read('가맹점명'))) return;
          if (read('가맹점명') || read('승인일')) throw new BadRequestException('승인일 형식을 확인해 주세요.');
          return;
        }
        if (/취소|거절/.test(read('승인구분')) || !['', '-'].includes(read('취소일'))) {
          cancelled++;
          return;
        }
        const amount = statementNumber(read('승인금액'));
        const title = read('가맹점명');
        if (!amount || !title) throw new BadRequestException('승인 금액과 가맹점명을 확인해 주세요.');
        const cardLastFour = statementCardSuffix(read('카드번호') || read('카드종류'));
        const months = statementNumber(read('할부개월'));
        statementRows.push({
          date: date[1] + '-' + date[2]!.padStart(2, '0') + '-' + date[3]!.padStart(2, '0'),
          time: read('승인시각'),
          title,
          amount,
          cardDiscount: statementNumber(read('할인금액')),
          cardPoints: statementNumber(read('적립포인트') || read('포인트적립')),
          ...(cardName ? { cardName } : {}),
          issuer,
          ...(cardLastFour ? { cardLastFour } : {}),
          ...(months && months >= 2 ? { installmentMonths: months } : {}),
          ...(!['전표접수', '승인'].includes(read('승인구분')) ? { reviewNote: '승인 상태 확인 필요' } : {})
        });
        return;
      }
      const date = /^(\d{4})[년./-]\s*(\d{1,2})[월./-]\s*(\d{1,2})일?$/.exec(read('이용일'));
      if (date) billingRows++;
      const amount = statementNumber(read('이용금액'));
      const principal = statementNumber(read('결제원금'));
      // 회차 원금, 잔액, 이자는 할인으로 계산하지 않는다.
      const lumpSum = header.includes('할부/회차') && ['', '-', '일시불'].includes(read('할부/회차')) && statementNumber(read('결제후잔액')) === 0 && statementNumber(read('수수료(이자)')) === 0;
      if (date && read('이용가맹점') && lumpSum && amount && principal !== null && principal <= amount) {
        const cardDiscount = amount - principal;
        const reward = statementNumber(read('예상적립/할인'));
        const cardPoints = reward && (amount === principal || (reward !== cardDiscount && /^\d+(?:\.\d+)?%$/.test(read('예상적립/할인율(%)')))) ? reward : null;
        const iso = date[1] + '-' + date[2]!.padStart(2, '0') + '-' + date[3]!.padStart(2, '0');
        const cardNumber = read('카드번호') || read('이용카드');
        const cardLastFour = statementCardSuffix(cardNumber);
        statementRows.push({ issuer, ...(cardName ? { cardName } : {}), ...(cardLastFour ? { cardLastFour } : {}), date: iso, title: read('이용가맹점'), amount, cardDiscount, cardPoints });
        line += ' | 승인액 ' + amount + '원 · 할인액 ' + cardDiscount + '원' + (cardPoints === null ? '' : ' · 예상 적립 ' + cardPoints + 'P');
      }
    }
    rows.push(line);
  });
  if (activity) return { text: statementText(statementRows, cancelled), statementRows, cancelled };
  const text = rows.length
    ? rows.join('\n')
    : $('body')
        .text()
        .replace(/[ \t]+/g, ' ')
        .replace(/\n\s*\n+/g, '\n')
        .trim();
  return { text, statementRows, cancelled: billingRows > 0 && billingRows === statementRows.length ? 0 : undefined };
};

// 모델이 실결제액을 승인액으로 반환하거나 혜택을 누락해도 원본과 일대일로 대응하는 행의 수치를 사용한다.
export const applyStatementAmounts = (drafts: AiModelDraftItem[], attachments: ParsedAiAttachment[]) => {
  const rows = attachments.flatMap((file) => (file.kind === 'html_table' || file.kind === 'xls' ? (file.statementRows ?? []) : []));
  if (!rows.length) return drafts;
  const normalize = (text: string) => text.toLowerCase().replace(/\s+/g, '');
  const matches = drafts.map((draft) => {
    if (draft.kind !== 'expense' || draft.recurring) return null;
    const sameDate = rows.filter((row) => !row.income && row.date === draft.date && (row.amount === draft.amount || row.amount - (row.cardDiscount ?? 0) === draft.amount || draft.amount === null));
    const sameTitle = sameDate.filter((row) => normalize(row.title) === normalize(draft.title));
    if (sameTitle.length > 1 && draft.approvalTime) {
      const timed = sameTitle.filter((row) => row.time === draft.approvalTime);
      if (timed.length === 1) return timed[0];
    }
    if (
      sameTitle.length > 1 &&
      sameTitle.every(
        (row) =>
          row.time &&
          (row.reviewNote || row.installmentMonths) &&
          row.installmentMonths === sameTitle[0]?.installmentMonths &&
          row.cardName === sameTitle[0]?.cardName &&
          row.amount === sameTitle[0]?.amount
      )
    )
      return { ...sameTitle[0]!, time: undefined };
    return sameTitle.length === 1 ? sameTitle[0] : null;
  });
  return drafts.map((draft, index) => {
    const row = matches[index];
    if (!row || (!row.reviewNote && !row.installmentMonths && matches.indexOf(row) !== matches.lastIndexOf(row))) return draft;
    return {
      ...draft,
      ...(row.issuer ? { cardIssuer: row.issuer } : {}),
      ...(row.cardName ? { paymentMethodName: row.cardName } : {}),
      ...(row.cardLastFour || row.issuer ? { cardLastFour: row.cardLastFour ?? null } : {}),
      reviewNote: row.reviewNote ? [row.time, row.reviewNote].filter(Boolean).join(' · ') : undefined,
      installmentMonths: row.installmentMonths ?? null,
      status: 'needs_preparation' as const,
      amount: row.amount,
      cardDiscount: row.cardDiscount,
      cardPoints: row.cardPoints
    };
  });
};

const looksLikeHtml = (text: string): boolean => /<(?:!doctype|html|table|thead|tbody|tr)\b/i.test(text.slice(0, 16384));

const isBinaryOleOrZip = (buf: Buffer): boolean => {
  if (buf.length < 4) return false;
  // ZIP (xlsx/docx) or OLE2 (binary xls)
  const isZip = buf[0] === 0x50 && buf[1] === 0x4b && (buf[2] === 0x03 || buf[2] === 0x05);
  const isOle = buf[0] === 0xd0 && buf[1] === 0xcf && buf[2] === 0x11 && buf[3] === 0xe0;
  return isZip || isOle;
};

export const parseAiAttachments = async (files: UploadedAiFile[] | undefined, structuredImport = false): Promise<ParsedAiAttachment[]> => {
  if (!files || files.length === 0) return [];
  if (files.length > MAX_AI_ATTACHMENTS) {
    throw new BadRequestException(`첨부 파일은 한 번에 최대 ${MAX_AI_ATTACHMENTS}개까지 보낼 수 있어요.`);
  }

  const parsed: ParsedAiAttachment[] = [];
  let totalBytes = 0;

  for (const file of files) {
    if (!file?.buffer || file.buffer.length === 0) {
      throw new BadRequestException('비어 있는 파일은 첨부할 수 없어요.');
    }
    if (file.buffer.length > MAX_AI_ATTACHMENT_BYTES) {
      throw new BadRequestException('첨부 파일은 개당 4MB 이하만 가능해요.');
    }
    totalBytes += file.buffer.length;
    if (totalBytes > MAX_AI_ATTACHMENTS_TOTAL_BYTES) {
      throw new BadRequestException('첨부 파일은 합산 4MB 이하만 보낼 수 있어요.');
    }

    const name = sanitizeFileName(file.originalname);
    const ext = extname(name).toLowerCase();

    const imageMime = detectImageMime(file.buffer);
    if (imageMime) {
      parsed.push({
        kind: 'image',
        name,
        mimeType: imageMime,
        bytes: file.buffer.length,
        dataUrl: `data:${imageMime};base64,${file.buffer.toString('base64')}`
      });
      continue;
    }

    if (isPdfBuffer(file.buffer)) {
      const pdf = new PDFParse({ data: file.buffer, CanvasFactory });
      try {
        const result = await pdf.getText();
        const text = (result.text ?? '')
          .replace(/[\t\r ]+/g, ' ')
          .replace(/\n\s*\n+/g, '\n')
          .trim();
        if (!text) {
          throw new BadRequestException(`PDF 파일(${name})에서 텍스트를 추출하지 못했어요. 스캔된 PDF라면 이미지로 캡처해 첨부해 주세요.`);
        }
        if (text.length > MAX_EXTRACTED_TEXT_CHARS || text.split('\n').length > IMPORT_BATCH_SIZE) {
          const tables = (await pdf.getTable()).mergedTables;
          const results = tables.map((table) => parseTransactionTable(table));
          if (results.length && results.every((t) => !!t)) {
            parsed.push({
              kind: 'pdf',
              name,
              bytes: file.buffer.length,
              text,
              statementRows: results.flatMap((t) => t.statementRows),
              cancelled: results.reduce((n, t) => n + t.cancelled, 0),
              completeTable: true
            });
            continue;
          }
        }
        parsed.push({ kind: 'pdf', name, bytes: file.buffer.length, text });
        continue;
      } catch (error) {
        if (error instanceof BadRequestException) throw error;
        throw new BadRequestException(`PDF 파일(${name})을 읽지 못했어요. 비밀번호가 걸려 있거나 손상된 파일인지 확인해 주세요.`);
      } finally {
        await pdf.destroy().catch(() => undefined);
      }
    }

    const isOleHeader = file.buffer.length >= 8 && file.buffer.subarray(0, 8).equals(Buffer.from('d0cf11e0a1b11ae1', 'hex'));
    const isZipHeader = file.buffer.length >= 4 && file.buffer[0] === 0x50 && file.buffer[1] === 0x4b && (file.buffer[2] === 0x03 || file.buffer[2] === 0x05);

    if ((ext === '.xls' && isOleHeader) || (ext === '.xlsx' && isZipHeader)) {
      const workbook = parseSpreadsheet(file.buffer, name);
      if (workbook.kbCells) {
        parsed.push({ kind: 'xls', name, bytes: file.buffer.length, ...parseKbStatement(workbook.kbCells), completeTable: true });
      } else {
        const { text, tables } = workbook;
        const sheetRows = tables.map((table, i) => expenseSheetRows(table, `${parsed.length + 1}-${i + 1}`));
        const expenseRows = sheetRows.every((rows) => rows.length) ? sheetRows.flat() : [];
        const results = structuredImport || tables.reduce((n, t) => n + t.length, 0) > IMPORT_BATCH_SIZE || files.length > 1 ? tables.map((table) => parseTransactionTable(table)) : [];
        const complete = results.length && results.every((t) => !!t);
        if (!complete && tables.reduce((count, table) => count + table.length, 0) > 101 && tables.length > 1)
          throw new BadRequestException('모든 시트에 날짜·사용처 또는 지급처·금액 열이 있는지 확인해 주세요.');
        parsed.push({
          kind: 'xls',
          name,
          bytes: file.buffer.length,
          text,
          expenseRows,
          ...(complete ? { statementRows: results.flatMap((t) => t.statementRows), cancelled: results.reduce((n, t) => n + t.cancelled, 0), completeTable: true } : {})
        });
      }
      continue;
    }
    if (isBinaryOleOrZip(file.buffer)) {
      throw new BadRequestException(`바이너리 파일(${name})은 바로 읽을 수 없어요. CSV, XLSX, HTML/PDF로 저장하거나 화면 캡처 이미지로 첨부해 주세요.`);
    }

    if (ext === '.csv' || ext === '.txt' || ext === '.html' || ext === '.htm' || ext === '.xls') {
      const decoded = decodeKoreanFriendlyText(file.buffer)
        // eslint-disable-next-line no-control-regex -- 텍스트 파일 디코딩 결과의 NULL 바이트를 제거한다.
        .replace(/\u0000/g, '')
        .trim();
      if (!decoded) {
        throw new BadRequestException(`파일(${name})에서 읽을 수 있는 내용이 없어요.`);
      }

      if (ext === '.html' || ext === '.htm' || (ext === '.xls' && looksLikeHtml(decoded))) {
        const { text: tableText, statementRows, cancelled } = extractHtmlTableOrText(decoded, name);

        if (!tableText) throw new BadRequestException(`파일(${name})에서 표 내용을 찾지 못했어요.`);
        parsed.push({
          kind: 'html_table',
          name,
          bytes: file.buffer.length,
          text: tableText,
          ...(statementRows.length || cancelled ? { statementRows, cancelled, completeTable: cancelled !== undefined } : {})
        });
        continue;
      }

      const cleaned = decoded.replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n');
      parsed.push({ kind: ext === '.csv' ? 'csv' : 'text', name, bytes: file.buffer.length, text: cleaned });
      continue;
    }

    throw new BadRequestException(`지원하지 않는 파일 형식(${name})이에요. 이미지(JPG/PNG/WEBP), PDF, CSV, HTML/XLS/XLSX 표 파일만 첨부할 수 있어요.`);
  }

  for (const file of parsed) {
    if (file.kind === 'image') continue;
    if (!file.statementRows && file.kind !== 'text' && file.kind !== 'xls') {
      let table: string[][];
      if (file.kind === 'csv') {
        try {
          table = parse(file.text, { bom: true, skip_empty_lines: true, relax_column_count: true, delimiter: file.text.split('\n')[0]?.includes('\t') ? '\t' : ',' });
        } catch {
          throw new BadRequestException('CSV 열과 따옴표 형식을 확인해 주세요.');
        }
      } else {
        table = file.text.split('\n').map((line) => line.split(file.kind === 'pdf' ? /\s*\|\s*|\t+/ : ' | '));
      }
      file.expenseRows = expenseSheetRows(table, String(parsed.indexOf(file) + 1));
      if (structuredImport || table.length > IMPORT_BATCH_SIZE || file.text.length > MAX_EXTRACTED_TEXT_CHARS || parsed.length > 1) {
        const result = parseTransactionTable(table);
        if (result) Object.assign(file, result, { completeTable: true });
      }
    }
    if ((file.statementRows?.length ?? 0) + (file.cancelled ?? 0) > MAX_IMPORT_ROWS) throw new BadRequestException('거래는 취소 포함 1,000건까지 처리할 수 있어요.');
    if (!file.completeTable && (file.text.length > MAX_EXTRACTED_TEXT_CHARS || (file.kind !== 'text' && file.text.split('\n').length > 101)))
      throw new BadRequestException('거래 표를 구분할 수 없어요. 날짜·사용처 또는 지급처·금액 열이 있는 엑셀 또는 CSV로 첨부해 주세요.');
  }
  return parsed;
};

/** 거래 표만 행 단위로 분할한다. 통계·비교 질의, 다중 시트와 카드 명세는 전체 문맥을 유지한다. */
export function spreadsheetBatches(files: ParsedAiAttachment[], request: string): ParsedAiAttachment[][] {
  const file = files[0];
  if (files.length !== 1 || file?.kind !== 'xls' || file.statementRows || !/등록|추출|초안|추가해/.test(request) || /비교|합계|통계|요약|분석/.test(request)) return [files];

  const [header, ...rows] = file.text.split('\n');
  if (!header || !/금액|거래액|승인액/.test(header) || !/거래처|사용처|가맹점|지급처|내역/.test(header) || rows.some((row) => !row.includes(' | '))) return [files];

  const batchSize = IMPORT_BATCH_SIZE;
  if (rows.length > MAX_IMPORT_ROWS) throw new BadRequestException('거래는 1,000건까지 처리할 수 있어요.');
  if (rows.length <= batchSize) return [files];
  const batches: ParsedAiAttachment[][] = [];
  for (let start = 0; start < rows.length; start += batchSize) {
    batches.push([{ ...file, text: [header, ...rows.slice(start, start + batchSize)].join('\n') }]);
  }
  return batches;
}
