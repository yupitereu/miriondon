// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';

import { buildChatFilePreview, MAX_PREVIEW_ROWS, parseCsvPreviewRows, parseHtmlTablePreviewRows } from './chat-file-preview';

describe('chat-file-preview', () => {
  it('CSV 파일의 따옴표 셀을 파싱하고 최대 50행으로 제한한다', () => {
    const header = '이용일,가맹점,금액';
    const body = Array.from({ length: MAX_PREVIEW_ROWS + 5 }, (_, idx) => `2026-12-01,"카페, 강남점 ${idx}",5500`).join('\n');
    const result = parseCsvPreviewRows(`${header}\n${body}`);

    expect(result.truncated).toBe(true);
    expect(result.rows).toHaveLength(MAX_PREVIEW_ROWS);
    expect(result.rows[0]).toEqual(['이용일', '가맹점', '금액']);
    expect(result.rows[1]).toEqual(['2026-12-01', '카페, 강남점 0', '5500']);
  });

  it('HTML형 XLS 명세서에서 가장 큰 테이블의 셀 텍스트만 안전하게 추출한다', () => {
    const html = `
      <html><body>
        <table><tr><td>요약</td></tr></table>
        <table>
          <tr><th>이용일</th><th>가맹점</th><th>금액</th></tr>
          <tr><td>2026.12.10</td><td>스타벅스<script>alert(1)</script></td><td>6,500</td></tr>
          <tr><td>2026.12.11</td><td>쿠팡</td><td>24,000</td></tr>
        </table>
      </body></html>
    `;
    const result = parseHtmlTablePreviewRows(html);

    expect(result).not.toBeNull();
    expect(result?.truncated).toBe(false);
    expect(result?.rows).toEqual([
      ['이용일', '가맹점', '금액'],
      ['2026.12.10', '스타벅스', '6,500'],
      ['2026.12.11', '쿠팡', '24,000']
    ]);
  });

  it('바이너리 OLE2 .xls 파일은 unsupported로 분기한다', async () => {
    const oleHeader = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0x00, 0x00]);
    const file = new File([oleHeader], 'statement.xls', { type: 'application/vnd.ms-excel' });
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:xls'), revokeObjectURL: vi.fn() }));

    const preview = await buildChatFilePreview(file);
    expect(preview.kind).toBe('unsupported');
  });

  it('PDF 파일은 pdf 미리보기로 분기한다', async () => {
    const file = new File(['%PDF-1.4'], 'bill.pdf', { type: 'application/pdf' });
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:pdf'), revokeObjectURL: vi.fn() }));

    const preview = await buildChatFilePreview(file);
    expect(preview).toEqual({ kind: 'pdf', url: 'blob:pdf' });
  });
});
