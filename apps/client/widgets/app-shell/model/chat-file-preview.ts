export const MAX_PREVIEW_ROWS = 50;
const MAX_PREVIEW_COLS = 20;
const MAX_TEXT_PREVIEW_CHARS = 4000;

export type ChatFilePreviewData =
  | { kind: 'image'; url: string }
  | { kind: 'pdf'; url: string }
  | { kind: 'table'; url: string | null; rows: string[][]; truncated: boolean }
  | { kind: 'text'; url: string | null; text: string; truncated: boolean }
  | { kind: 'unsupported'; url: string | null; reason: string };

export const createPreviewObjectUrl = (file: File): string | null =>
  typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function' ? URL.createObjectURL(file) : null;

export const revokePreviewObjectUrl = (url: string | null | undefined) => {
  if (url && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(url);
};

const isPdfFile = (file: File) => file.type === 'application/pdf' || /\.pdf$/i.test(file.name);

const isTabularOrTextFile = (file: File) =>
  /\.(csv|xls|html|htm|txt)$/i.test(file.name) ||
  file.type === 'text/csv' ||
  file.type === 'text/html' ||
  file.type === 'text/plain' ||
  file.type === 'application/vnd.ms-excel';

const isBinaryOfficeBuffer = (buffer: ArrayBuffer): boolean => {
  const bytes = new Uint8Array(buffer.slice(0, 8));
  if (bytes.length < 4) return false;
  // OLE2 Compound Document (.xls)
  const isOle2 =
    bytes.length >= 8 &&
    bytes[0] === 0xd0 &&
    bytes[1] === 0xcf &&
    bytes[2] === 0x11 &&
    bytes[3] === 0xe0 &&
    bytes[4] === 0xa1 &&
    bytes[5] === 0xb1 &&
    bytes[6] === 0x1a &&
    bytes[7] === 0xe1;
  // ZIP (.xlsx)
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
  return isOle2 || isZip;
};

export const decodeFileText = (buffer: ArrayBuffer): string => {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    try {
      return new TextDecoder('euc-kr').decode(buffer);
    } catch {
      return new TextDecoder('utf-8').decode(buffer);
    }
  }
};

export const parseCsvPreviewRows = (raw: string): { rows: string[][]; truncated: boolean } => {
  const text = raw.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  let truncated = false;

  const pushRow = () => {
    row.push(cell.trim());
    cell = '';
    if (row.some((value) => value.length > 0)) {
      if (rows.length >= MAX_PREVIEW_ROWS) {
        truncated = true;
        return false;
      }
      rows.push(row.slice(0, MAX_PREVIEW_COLS));
    }
    row = [];
    return true;
  };

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      if (!pushRow()) break;
    } else {
      cell += ch;
    }
  }

  if (!truncated && (cell.length > 0 || row.length > 0)) {
    pushRow();
  }

  return { rows, truncated };
};

export const parseHtmlTablePreviewRows = (html: string): { rows: string[][]; truncated: boolean } | null => {
  if (typeof DOMParser === 'undefined') return null;
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('script, style').forEach((node) => node.remove());
  const tables = Array.from(doc.querySelectorAll('table'));
  if (tables.length === 0) return null;

  let bestTable = tables[0];
  let bestCount = 0;
  for (const table of tables) {
    const count = table.querySelectorAll('tr').length;
    if (count > bestCount) {
      bestTable = table;
      bestCount = count;
    }
  }

  if (!bestTable) return null;
  const allTrs = Array.from(bestTable.querySelectorAll('tr'));
  const rows: string[][] = [];
  let truncated = false;

  for (const tr of allTrs) {
    const cells = Array.from(tr.querySelectorAll('th, td'))
      .slice(0, MAX_PREVIEW_COLS)
      .map((el) => (el.textContent ?? '').replace(/\s+/g, ' ').trim());
    if (cells.length === 0 || cells.every((c) => c.length === 0)) continue;
    if (rows.length >= MAX_PREVIEW_ROWS) {
      truncated = true;
      break;
    }
    rows.push(cells);
  }

  return rows.length > 0 ? { rows, truncated } : null;
};

export const formatFileSize = (bytes: number): string => {
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)}MB`;
};

export async function buildChatFilePreview(file: File): Promise<ChatFilePreviewData> {
  const url = createPreviewObjectUrl(file);

  if (file.type.startsWith('image/')) {
    return url ? { kind: 'image', url } : { kind: 'unsupported', url: null, reason: '이미지를 불러올 수 없어요.' };
  }

  if (isPdfFile(file)) {
    return url ? { kind: 'pdf', url } : { kind: 'unsupported', url: null, reason: 'PDF 미리보기를 불러올 수 없어요.' };
  }

  if (isTabularOrTextFile(file)) {
    const buffer = await file.arrayBuffer();
    if (isBinaryOfficeBuffer(buffer)) {
      return {
        kind: 'unsupported',
        url,
        reason: '바이너리 엑셀(.xls/.xlsx) 파일은 표 미리보기를 지원하지 않아요. 파일을 내려받아 확인해 주세요.'
      };
    }

    const text = decodeFileText(buffer);
    if (/<table[\s>]|<tr[\s>]/i.test(text)) {
      const parsed = parseHtmlTablePreviewRows(text);
      if (parsed) return { kind: 'table', url, ...parsed };
    }

    if (/\.csv$/i.test(file.name) || file.type === 'text/csv') {
      const parsed = parseCsvPreviewRows(text);
      if (parsed.rows.length > 0) return { kind: 'table', url, ...parsed };
    }

    const trimmed = text.trim();
    if (trimmed.length > 0) {
      return {
        kind: 'text',
        url,
        text: trimmed.slice(0, MAX_TEXT_PREVIEW_CHARS),
        truncated: trimmed.length > MAX_TEXT_PREVIEW_CHARS
      };
    }
  }

  return {
    kind: 'unsupported',
    url,
    reason: '이 파일 형식은 미리보기를 지원하지 않아요. 파일을 내려받아 확인해 주세요.'
  };
}
