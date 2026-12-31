import { ok } from 'node:assert/strict';

import { PDFParse } from 'pdf-parse';

import type { RedisService } from '../../../infra/redis/redis.service';

import { CardSourceService } from './card-source.service';
import type { CardWebSearchService } from './card-web-search.service';

describe('official card source collection', () => {
  const search = { find: jest.fn<Promise<string[]>, [string, string[], string[]]>(), extractOfficialPages: jest.fn() };
  const redis = { reserveCardSourceRequest: jest.fn(), releaseCardSourceRequest: jest.fn() };
  const service = new CardSourceService(search as unknown as CardWebSearchService, redis as unknown as RedisService);
  beforeEach(() => {
    search.extractOfficialPages.mockImplementation(async (_query: string, urls: string[]) => urls.map((url) => ({ url, text: '공식 카드 상세 테스트 카드 실적 조건 '.repeat(20) })));
    redis.reserveCardSourceRequest.mockResolvedValue(0);
    redis.releaseCardSourceRequest.mockResolvedValue(undefined);
  });
  afterEach(() => {
    jest.restoreAllMocks();
    jest.resetAllMocks();
  });

  it('shares an issuer permit across its website and document hosts', async () => {
    const pages = ['https://www.shinhancard.com/product', 'https://image.shinhancard.com/product'];
    search.find.mockResolvedValue(pages);
    jest.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      if (String(input).endsWith('/robots.txt')) return new Response('User-agent: *\nAllow: /');
      return new Response(`<html><body>${'테스트 카드 전월 실적 제외 조건 '.repeat(15)}</body></html>`, { headers: { 'content-type': 'text/html' } });
    });
    await service.find('테스트 카드', []);
    expect(redis.reserveCardSourceRequest).toHaveBeenCalledTimes(4);
    expect(redis.reserveCardSourceRequest.mock.calls.every(([issuer]) => issuer === 'shinhancard.com')).toBe(true);
    expect(redis.releaseCardSourceRequest).toHaveBeenCalledTimes(4);
  });

  it('does not contact the issuer if the shared limiter is unavailable', async () => {
    search.find.mockResolvedValue(['https://www.shinhancard.com/product']);
    redis.reserveCardSourceRequest.mockRejectedValue(new Error('Redis unavailable'));
    const fetchSpy = jest.spyOn(globalThis, 'fetch');
    await service.find('테스트 카드', []);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('uses AI web extraction for Lotte without contacting its site directly', async () => {
    const page = 'https://www.lottecard.co.kr/app/product';
    search.find.mockResolvedValue([page]);
    const fetchSpy = jest.spyOn(globalThis, 'fetch');
    const trace = { searches: [], attempts: [], pages: [] };
    const result = await service.find('테스트 카드', [], trace);
    expect(result).toEqual([expect.objectContaining({ url: page })]);
    expect(search.extractOfficialPages).toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(trace.pages).toEqual([expect.objectContaining({ url: page, origin: 'ai_web_extract', selectedForAi: true })]);
  });

  it('searches Lotte official pages directly when initial search finds no candidate', async () => {
    search.find.mockResolvedValue([]);
    const page = { url: 'https://www.lottecard.co.kr/app/example', text: '테스트 카드 공식 안내 '.repeat(12) };
    search.extractOfficialPages.mockResolvedValue([page]);
    expect(await service.find('테스트 카드', [])).toEqual([page]);
    expect(search.extractOfficialPages).toHaveBeenCalledWith('테스트 카드', [], undefined);
  });

  it('prioritizes collected pages containing the search term for AI analysis', async () => {
    const pages = Array.from({ length: 5 }, (_, index) => `https://www.shinhancard.com/product/${index}`);
    search.find.mockResolvedValue(pages);
    jest.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      if (String(input).endsWith('/robots.txt')) return new Response('User-agent: *\nAllow: /');
      const title = String(input) === pages[4] ? 'London' : '다른 상품';
      return new Response(`<html><body>${`${title} 카드 혜택 상세 안내 `.repeat(15)}</body></html>`, { headers: { 'content-type': 'text/html' } });
    });
    const result = await service.find('LONDON', []);
    ok(result[0]);
    expect(result[0].url).toBe(pages[4]);
    expect(result).toHaveLength(5);
  });

  it('collects distinct matching products and complete conditions from the official Woori search', async () => {
    const item = (name: string) => ({ CD_PRD_IMG_TITL_NM: name, CD_PRD_CFCD: '1', BDT_CNTNTS: `전월 실적 30만원 이상\n실적 제외: 아파트 관리비\n${'혜택 조건 '.repeat(25)}` });
    jest.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/robots.txt')) return new Response('User-agent: *\nAllow: /');
      if (url.startsWith('https://pc.wooricard.com/dcpc/totSearch.do')) {
        const data = JSON.stringify({ data: { PRODUCT: [item('바디프랜드 우리카드 Ⅱ'), item('바디프랜드 Platinum 우리카드'), item('다른 카드')] } });
        return new Response(`<div id="sData">${data}</div>`, { headers: { 'content-type': 'text/html' } });
      }
      throw new Error('unexpected request');
    });
    const pages = await service.find('바디프랜드 우리카드', []);
    expect(pages).toHaveLength(2);
    ok(pages[0] && pages[1]);
    expect(pages[0].text).toContain('실적 제외: 아파트 관리비');
    expect(pages[0].text).toContain('카드 종류: 신용카드');
    expect(pages[0].url).not.toBe(pages[1].url);
    expect(await service.find('바디프랜드 우리카드', [pages[0].url])).toEqual([pages[1]]);
    expect(search.find).not.toHaveBeenCalled();
  });

  it('collects allowed official pages and never follows external redirects', async () => {
    const page = 'https://www.shinhancard.com/product/123';
    const redirected = 'https://www.shinhancard.com/product/redirect';
    const blocked = 'https://www.shinhancard.com/private/123';
    search.find.mockResolvedValue([page, redirected, blocked, 'https://evil.example/product']);
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/robots.txt')) return new Response('User-agent: *\nDisallow: /private/', { status: 200 });
      if (url === redirected) return new Response(null, { status: 302, headers: { location: 'https://evil.example/private' } });
      if (url === page) return new Response(`<html><body>카드 혜택 ${'상세 안내 '.repeat(30)}<script>무시</script></body></html>`, { headers: { 'content-type': 'text/html; charset=utf-8' } });
      throw new Error('unexpected request');
    });
    const result = await service.find('테스트 카드', []);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ url: page });
    ok(result[0]);
    expect(result[0].text).not.toContain('무시');
    expect(fetchSpy.mock.calls.some(([input]) => String(input).includes('evil.example'))).toBe(false);
    expect(fetchSpy.mock.calls.some(([input]) => String(input) === blocked)).toBe(false);
  });

  it('records why a robots policy could not be retrieved', async () => {
    const page = 'https://www.shinhancard.com/product/123';
    const trace = { searches: [], attempts: [], pages: [] };
    search.find.mockResolvedValue([page]);
    jest.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('connection reset'));
    expect(await service.find('테스트 카드', [], trace)).toEqual([]);
    expect(trace.attempts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ url: 'https://www.shinhancard.com/robots.txt', outcome: 'collection_error', result: { phase: 'robots_fetch', name: 'Error', message: 'connection reset' } })
      ])
    );
  });

  it('records complete collected text and whether it was sent to AI', async () => {
    const page = 'https://www.shinhancard.com/product/123';
    const body = '카드혜택 '.repeat(6000);
    const trace = { searches: [], attempts: [], pages: [] };
    search.find.mockResolvedValue([page]);
    jest
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async (input) =>
        String(input).endsWith('/robots.txt') ? new Response('User-agent: *\nAllow: /') : new Response(`<body>${body}</body>`, { headers: { 'content-type': 'text/html' } })
      );
    const result = await service.find('테스트 카드', [], trace);
    ok(result[0]);
    expect(result[0].text).toHaveLength(25000);
    expect(trace.pages).toEqual([expect.objectContaining({ url: page, selectedForAi: true, text: expect.stringContaining(body.trim()) })]);
    expect(trace.attempts).toEqual(expect.arrayContaining([expect.objectContaining({ url: page, outcome: 'http_200' })]));
  });

  it('includes official page title and structured card identity when the body uses templates', async () => {
    const page = 'https://www.shinhancard.com/pconts/html/card/apply/credit/123.html';
    const metadata = { '@type': 'CreditCard', name: '예시 신용 상품', provider: { name: '예시 카드사' } };
    search.find.mockResolvedValue([page]);
    jest.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      if (String(input).endsWith('/robots.txt')) return new Response('User-agent: *\nAllow: /');
      return new Response(
        `<html><head><title>예시 신용 상품 | 예시 카드사</title><meta property="og:title" content="예시 신용 상품"><script type="application/ld+json">${JSON.stringify(metadata)}</script></head><body>{{=$data.title}} ${'전월 실적 제외 상세 안내 '.repeat(15)}</body></html>`,
        { headers: { 'content-type': 'text/html' } }
      );
    });
    const result = await service.find('예시 카드', []);
    ok(result[0]);
    expect(result[0].text).toContain('페이지 제목: 예시 신용 상품');
    expect(result[0].text).toContain('"type":"CreditCard"');
    expect(result[0].text).toContain('"provider":"예시 카드사"');
  });

  it('independently searches for both card kinds and collects both product pages', async () => {
    const credit = 'https://card.kbcard.com/CRD/DVIEW/PRODUCT?cooperationcode=09293';
    const debit = 'https://card.kbcard.com/CRD/DVIEW/PRODUCT?cooperationcode=09673';
    search.find.mockImplementation(async (query) => (query.includes('체크카드') ? [debit] : [credit]));
    jest.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/robots.txt')) return new Response('User-agent: *\nAllow: /');
      if (url === credit || url === debit) return new Response(`<html><body>${'카드 상품 혜택 '.repeat(20)}</body></html>`, { headers: { 'content-type': 'text/html' } });
      throw new Error('unexpected request');
    });
    const result = await service.find('쿠팡 와우', []);
    expect(result.map((page) => page.url)).toEqual([credit, debit]);
    expect(search.find.mock.calls.map(([query]) => query)).toEqual(['쿠팡 와우 카드', '쿠팡 와우 신용카드', '쿠팡 와우 체크카드', '쿠팡 와우 카드 혜택 상품설명서']);
  });

  it('records PDF parse failures with the error name, message and phase', async () => {
    const pdf = 'https://www.shinhancard.com/product/card.pdf';
    const trace = { searches: [], attempts: [], pages: [] };
    search.find.mockResolvedValue([pdf]);
    jest
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async (input) =>
        String(input).endsWith('/robots.txt') ? new Response('User-agent: *\nAllow: /') : new Response('%PDF- test', { headers: { 'content-type': 'application/pdf' } })
      );
    jest.spyOn(PDFParse.prototype, 'getText').mockRejectedValue(new Error('PDF parser failed'));
    jest.spyOn(PDFParse.prototype, 'destroy').mockResolvedValue();
    await service.find('테스트 카드', [], trace);
    expect(trace.attempts).toEqual(
      expect.arrayContaining([expect.objectContaining({ url: pdf, outcome: 'collection_error', result: { phase: 'pdf_parse', name: 'Error', message: 'PDF parser failed' } })])
    );
  });

  it('records errors for PDFs linked from a collected page', async () => {
    const page = 'https://www.shinhancard.com/product/123';
    const pdf = 'https://www.shinhancard.com/product/guide.pdf';
    const trace = { searches: [], attempts: [], pages: [] };
    search.find.mockResolvedValue([page]);
    jest.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/robots.txt')) return new Response('User-agent: *\nAllow: /');
      if (url === page) return new Response(`<body>전월 실적 제외 안내 ${'상세 혜택 '.repeat(30)}<a href="${pdf}">상품설명서</a></body>`, { headers: { 'content-type': 'text/html' } });
      if (url === pdf) return new Response('not a pdf', { headers: { 'content-type': 'application/pdf' } });
      throw new Error('unexpected request');
    });
    await service.find('테스트 카드', [], trace);
    expect(trace.attempts).toEqual(
      expect.arrayContaining([expect.objectContaining({ url: pdf, outcome: 'collection_error', result: { phase: 'pdf_parse', name: 'Error', message: 'Invalid PDF signature' } })])
    );
  });

  it('collects the official detail fragment loaded by an issuer product page', async () => {
    const page = 'https://www.hyundaicard.com/cpc/cr/CPCCR0201_01.hc?cardWcd=EXAMPLE';
    const detail = 'https://www.hyundaicard.com/docfiles/resources/pc/html/carDtl/EXAMPLE_PC.html';
    const trace = { searches: [], attempts: [], pages: [] };
    search.find.mockResolvedValue([page]);
    jest.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/robots.txt')) return new Response('User-agent: *\nAllow: /');
      if (url === page)
        return new Response(
          `<body>${'상품 요약 '.repeat(20)}<script>var cmsLoadFileName = "EXAMPLE_PC.html"; $("#cms_area").load("/docfiles/resources/pc/html/carDtl/" + cmsLoadFileName);</script></body>`,
          { headers: { 'content-type': 'text/html' } }
        );
      if (url === detail) return new Response(`<body>${'전월 실적 50만원 이상, 실적 제외 조건: 세금. '.repeat(8)}</body>`, { headers: { 'content-type': 'text/html' } });
      throw new Error('unexpected request');
    });
    const result = await service.find('테스트 카드', [], trace);
    expect(result).toEqual([expect.objectContaining({ url: page, text: expect.stringContaining('실적 제외 조건: 세금') })]);
    expect(trace.attempts).toEqual(expect.arrayContaining([expect.objectContaining({ url: detail, outcome: 'linked_detail_included' })]));
  });

  it('searches and selects a detailed PDF when the collected pages contain only summaries', async () => {
    const pages = Array.from({ length: 4 }, (_, index) => `https://www.shinhancard.com/product/${index}`);
    const pdf = 'https://www.shinhancard.com/product/detail.pdf';
    const trace = { searches: [], attempts: [], pages: [] };
    search.find.mockImplementation(async (query) => (query.includes('카드 혜택 상품설명서') ? [pdf] : pages));
    jest.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/robots.txt')) return new Response('User-agent: *\nAllow: /');
      if (url === pdf) return new Response('%PDF- test', { headers: { 'content-type': 'application/pdf' } });
      if (pages.includes(url)) return new Response(`<body>${'카드 혜택 요약 '.repeat(20)}</body>`, { headers: { 'content-type': 'text/html' } });
      throw new Error('unexpected request');
    });
    const detail = '전월 이용금액 50만원 이상. 실적 제외: 세금. '.repeat(10);
    jest.spyOn(PDFParse.prototype, 'getText').mockResolvedValue({ text: detail } as Awaited<ReturnType<PDFParse['getText']>>);
    jest.spyOn(PDFParse.prototype, 'destroy').mockResolvedValue();
    const result = await service.find('테스트 카드', [], trace);
    expect(result).toHaveLength(5);
    expect(result).toEqual(expect.arrayContaining([expect.objectContaining({ url: pdf, text: detail.trim() })]));
    expect(trace.pages).toEqual(expect.arrayContaining([expect.objectContaining({ url: pdf, selectedForAi: true })]));
  });

  it('looks for details for a summary product even when another product has PDFs', async () => {
    const summary = 'https://www.shinhancard.com/product/credit';
    const otherPdfs = Array.from({ length: 4 }, (_, index) => `https://www.shinhancard.com/product/other-${index}.pdf`);
    const detail = 'https://www.shinhancard.com/product/credit-guide.pdf';
    search.find.mockImplementation(async (query) => (query.includes('카드 혜택 상품설명서') ? [detail] : query.includes('체크카드') ? otherPdfs : [summary]));
    jest.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/robots.txt')) return new Response('User-agent: *\nAllow: /');
      if (url === summary) return new Response(`<body>${'카드 혜택 요약 '.repeat(20)}</body>`, { headers: { 'content-type': 'text/html' } });
      if (url === detail || otherPdfs.includes(url)) return new Response('%PDF- test', { headers: { 'content-type': 'application/pdf' } });
      throw new Error('unexpected request');
    });
    jest.spyOn(PDFParse.prototype, 'getText').mockResolvedValue({ text: '전월 실적 50만원 이상, 실적 제외: 세금. '.repeat(10) } as Awaited<ReturnType<PDFParse['getText']>>);
    jest.spyOn(PDFParse.prototype, 'destroy').mockResolvedValue();
    const result = await service.find('테스트 카드', []);
    expect(result).toEqual(expect.arrayContaining([expect.objectContaining({ url: summary }), expect.objectContaining({ url: detail })]));
    expect(result).toHaveLength(6);
  });

  it('collects and sends a product page discovered during supplemental search', async () => {
    const summaries = Array.from({ length: 4 }, (_, index) => `https://www.shinhancard.com/product/${index}`);
    const detail = 'https://www.lottecard.co.kr/product/detail';
    const trace = { searches: [], attempts: [], pages: [] };
    search.find.mockImplementation(async (query) => (query.includes('카드 혜택 상품설명서') ? [detail] : summaries));
    jest.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/robots.txt')) return new Response('User-agent: *\nAllow: /');
      if (url === detail) return new Response(`<body>${'공식 카드 상세 실적 조건 '.repeat(20)}</body>`, { headers: { 'content-type': 'text/html' } });
      if (summaries.includes(url)) return new Response(`<body>${'카드 혜택 요약 '.repeat(20)}</body>`, { headers: { 'content-type': 'text/html' } });
      throw new Error('unexpected request');
    });
    const result = await service.find('테스트 카드', [], trace);
    expect(result).toHaveLength(5);
    expect(result).toEqual(expect.arrayContaining([expect.objectContaining({ url: detail, text: expect.stringContaining('공식 카드 상세') })]));
    expect(trace.pages).toEqual(expect.arrayContaining([expect.objectContaining({ url: detail, selectedForAi: true })]));
  });

  it('continues supplemental search when collected detailed documents do not match the query', async () => {
    const unrelated = 'https://www.shinhancard.com/product/unrelated.pdf';
    const detail = 'https://www.lottecard.co.kr/product/example';
    search.find.mockImplementation(async (query) => (query.includes('카드 혜택 상품설명서') ? [detail] : [unrelated]));
    jest.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/robots.txt')) return new Response('User-agent: *\nAllow: /');
      if (url === detail) return new Response(`<body>${'테스트 카드 실적 조건 '.repeat(20)}</body>`, { headers: { 'content-type': 'text/html' } });
      if (url === unrelated) return new Response('%PDF- test', { headers: { 'content-type': 'application/pdf' } });
      throw new Error('unexpected request');
    });
    jest.spyOn(PDFParse.prototype, 'getText').mockResolvedValue({ text: '다른 카드 전월 실적 제외 조건 '.repeat(10) } as Awaited<ReturnType<PDFParse['getText']>>);
    jest.spyOn(PDFParse.prototype, 'destroy').mockResolvedValue();
    expect(await service.find('테스트 카드', [])).toEqual(expect.arrayContaining([expect.objectContaining({ url: detail })]));
  });

  it('uses an official page archive with its capture date when the page is gone', async () => {
    const page = 'https://www.shinhancard.com/product/123';
    const archived = `https://web.archive.org/web/20210416075209id_/${page}`;
    search.find.mockResolvedValue([page]);
    jest.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/robots.txt')) return new Response('User-agent: *\nAllow: /');
      if (url === page) return new Response(null, { status: 404 });
      if (url.startsWith('https://web.archive.org/cdx/'))
        return new Response(
          JSON.stringify([
            ['timestamp', 'original'],
            ['20210416075209', page]
          ])
        );
      if (url === archived) return new Response(`<html><body>${'과거 카드 혜택 '.repeat(20)}</body></html>`, { headers: { 'content-type': 'text/html' } });
      throw new Error('unexpected request');
    });
    expect(await service.find('테스트 카드', [])).toEqual([expect.objectContaining({ url: archived })]);
  });

  it('does not collect third-party card comparison pages', async () => {
    search.find.mockResolvedValue(['https://www.card-gorilla.com/card/detail/281', 'https://www.banksalad.com/product/cards/CARD002667']);
    const fetchSpy = jest.spyOn(globalThis, 'fetch');
    expect(await service.find('테스트 카드', [])).toEqual([]);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
