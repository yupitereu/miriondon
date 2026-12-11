import { randomUUID } from 'node:crypto';

import * as cheerio from 'cheerio';
import { CanvasFactory } from 'pdf-parse/worker';
import { PDFParse } from 'pdf-parse';
import robotsParser from 'robots-parser';
import { z } from 'zod';

import { RedisService } from '../../../infra/redis/redis.service';

import { cardLinkedDetailUrl } from './card-linked-detail';
import type { CardSourceTrace } from './card-source-trace';
import { cardSourceIdentity, isHostWithinDomain, isOfficialHttpsUrl } from './card-web-search.service';

export const domains = [
  'kbcard.com',
  'shinhancard.com',
  'samsungcard.com',
  'hyundaicard.com',
  'lottecard.co.kr',
  'hanacard.co.kr',
  'wooricard.com',
  'card.nonghyup.com',
  'bccard.com',
  'ibk.co.kr',
  'securities.miraeasset.com',
  'samsungpop.com'
];

const agent = 'MiriondonCardBot';
const maxBytes = 2_000_000;

/** 허용된 카드사 공식 HTTPS 도메인 URL인지 검증함 */
export function officialUrl(value: string): URL | null {
  return isOfficialHttpsUrl(value, domains);
}

/** 응답 본문을 지정된 바이트 상한까지만 스트리밍으로 읽음 */
async function readLimited(response: Response, limit: number): Promise<Buffer> {
  const reader = response.body?.getReader();
  if (!reader) throw new Error('empty body');

  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > limit) throw new Error('body too large');
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }

  return Buffer.concat(chunks);
}

/** HTML 바이트를 인코딩에 맞게 디코딩하고, 제목·구조화 카드 정보·표 구분자를 살려 텍스트로 변환함 */
function textFromHtml(bytes: Buffer, contentType: string): string {
  const charset = /charset\s*=\s*["']?([\w-]+)/i.exec(contentType)?.[1] ?? 'utf-8';
  let html: string;

  try {
    html = new TextDecoder(charset).decode(bytes);
  } catch {
    html = bytes.toString('utf8');
  }

  const $ = cheerio.load(html);
  const title = ($('meta[property="og:title"]').attr('content') ?? $('title').text()).trim();
  const structuredCards: Array<{ type: string; name: string; provider: string | null }> = [];

  $('script[type="application/ld+json"]').each((_, element) => {
    try {
      const value: unknown = JSON.parse($(element).text());
      const parsed = z
        .object({ '@type': z.string(), name: z.string(), provider: z.object({ name: z.string() }).optional() })
        .passthrough()
        .safeParse(value);

      if (parsed.success && ['CreditCard', 'PaymentCard'].includes(parsed.data['@type'])) {
        structuredCards.push({ type: parsed.data['@type'], name: parsed.data.name, provider: parsed.data.provider?.name ?? null });
      }
    } catch {
      /* Invalid structured data is ignored. */
    }
  });

  $('script,style,noscript,nav,footer,header,iframe,svg').remove();
  $('br').replaceWith('\n');
  $('td,th').each((_, el) => {
    $(el).append(' | ');
  });
  $('p,div,li,tr,h1,h2,h3,h4,h5,h6,dt,dd,section,article,blockquote,caption').each((_, el) => {
    $(el).append('\n');
  });

  const body = $('body')
    .text()
    .split('\n')
    .map((line) =>
      line
        .replace(/[\t\r ]+/g, ' ')
        .replace(/(\s*\|\s*)+$/g, '')
        .trim()
    )
    .filter(Boolean)
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return [title ? `페이지 제목: ${title}` : '', ...structuredCards.map((card) => `공식 페이지 구조화 카드 정보: ${JSON.stringify(card)}`), body].filter(Boolean).join('\n');
}

/**
 * 카드사 공식 페이지·PDF 직접 수집기 팩토리.
 * Redis 기반 카드사별 동시성/간격 제한과 robots.txt 준수를 공통으로 적용함.
 */
export const createCardSourceCollector = (redis: RedisService, trace?: CardSourceTrace) => {
  const recordPage = (url: string, text: string) => {
    trace?.pages.push({ url, text, selectedForAi: false });
    return { url, text: text.slice(0, 25000) };
  };

  const recordError = (url: string, phase: string, error: unknown) => {
    const name = error instanceof Error ? error.name : 'UnknownError';
    const message = error instanceof Error ? error.message.replace(/[\r\n\t]/g, ' ').slice(0, 500) : 'Unknown error';
    trace?.attempts.push({ url, outcome: 'collection_error', result: { phase, name, message } });
  };

  /** 카드사별 동시 요청/간격 제한을 Redis로 조율한 뒤 공식 URL을 요청함 */
  const fetchOfficial = async (url: URL | string, options: RequestInit) => {
    const target = new URL(url);
    const issuer = domains.find((domain) => isHostWithinDomain(target.hostname, domain));
    if (!issuer) throw new Error('Unofficial card source');

    const token = randomUUID();
    const deadline = Date.now() + 60000;

    for (;;) {
      const wait = await redis.reserveCardSourceRequest(issuer, token);
      if (wait === 0) break;
      if (Date.now() >= deadline) throw new Error('Card source request queue timed out');
      await new Promise((resolve) => setTimeout(resolve, Math.min(wait, 500)));
    }

    try {
      const response = await fetch(target, { ...options, signal: AbortSignal.timeout(10000) });
      if (!response.ok || response.status === 204 || response.status === 205) {
        await response.body?.cancel().catch(() => undefined);
        return new Response(null, { status: response.status, headers: response.headers });
      }

      const bytes = await readLimited(response, target.pathname === '/robots.txt' ? 500_000 : maxBytes);
      return new Response(new Uint8Array(bytes), { status: response.status, headers: response.headers });
    } finally {
      await redis.releaseCardSourceRequest(issuer, token).catch(() => undefined);
    }
  };

  const pdfText = async (bytes: Buffer) => {
    if (bytes.subarray(0, 5).toString() !== '%PDF-') throw new Error('Invalid PDF signature');
    const parser = new PDFParse({ data: new Uint8Array(bytes), CanvasFactory });
    try {
      return (await parser.getText({ first: 20 })).text.trim();
    } finally {
      await parser.destroy();
    }
  };

  const markSent = (pages: Array<{ url: string; text: string }>) => {
    for (const page of pages) {
      const record = trace?.pages.find((item) => !item.selectedForAi && item.url === page.url && item.text.slice(0, 25000) === page.text);
      if (record) record.selectedForAi = true;
    }
    return pages;
  };

  /** 출처 origin별 robots.txt를 캐싱하고 해당 URL의 크롤링 허용 여부를 반환함 */
  const robots = new Map<string, Promise<ReturnType<typeof robotsParser> | null>>();
  const allowed = async (url: URL) => {
    const origin = url.origin;
    if (!robots.has(origin)) {
      robots.set(
        origin,
        (async () => {
          try {
            const response = await fetchOfficial(`${origin}/robots.txt`, { headers: { 'User-Agent': agent }, redirect: 'manual' });
            if (response.status === 404 || response.status === 410) return robotsParser(`${origin}/robots.txt`, '');
            if (!response.ok) return null;
            return robotsParser(`${origin}/robots.txt`, (await readLimited(response, 500_000)).toString('utf8'));
          } catch (error) {
            const cause = error instanceof Error && error.cause instanceof Error ? error.cause : error;
            recordError(`${origin}/robots.txt`, 'robots_fetch', cause);
            return null;
          }
        })()
      );
    }

    const rules = await robots.get(origin);
    return rules?.isAllowed(url.href, agent) === true;
  };

  /** 우리카드 통합검색 페이지의 내장 JSON(#sData)에서 카드 상품 본문을 직접 추출함 */
  const findWoori = async (query: string, seen: Set<string>) => {
    if (!/우리카드/.test(query)) return [];

    const productTerms = query.replace(/우리카드|신용카드|체크카드/g, ' ').trim();
    if (productTerms.length < 2) return [];

    const url = new URL('https://pc.wooricard.com/dcpc/totSearch.do');
    url.searchParams.set('gubn', '01');
    url.searchParams.set('mGubn', 'W');
    url.searchParams.set('searchTerm', productTerms);

    try {
      if (!(await allowed(url))) {
        trace?.attempts.push({ url: url.href, outcome: 'robots_blocked_or_unavailable' });
        return [];
      }

      const response = await fetchOfficial(url, { headers: { 'User-Agent': agent, Accept: 'text/html' }, redirect: 'manual' });
      trace?.attempts.push({ url: url.href, outcome: `http_${response.status}` });
      if (!response.ok || !response.headers.get('content-type')?.toLowerCase().includes('text/html')) return [];

      const $ = cheerio.load((await readLimited(response, maxBytes)).toString('utf8'));
      const parsed = z
        .object({ data: z.object({ PRODUCT: z.array(z.object({ CD_PRD_IMG_TITL_NM: z.string(), BDT_CNTNTS: z.string(), CD_PRD_CFCD: z.string() }).passthrough()) }) })
        .safeParse(JSON.parse($('#sData').text()));
      if (!parsed.success) return [];

      trace?.attempts.push({ url: url.href, outcome: 'official_search_results', result: parsed.data.data.PRODUCT });
      const terms = productTerms.toLowerCase().split(/\s+/).filter(Boolean);

      const pages = parsed.data.data.PRODUCT.flatMap((product) => {
        const name = product.CD_PRD_IMG_TITL_NM;
        const cardType = product.CD_PRD_CFCD === '1' ? '신용카드' : product.CD_PRD_CFCD === '2' ? '체크카드' : null;
        if (!cardType || !terms.every((term) => name.toLowerCase().includes(term)) || product.BDT_CNTNTS.trim().length < 100) return [];
        if ((query.includes('체크카드') && cardType !== '체크카드') || (query.includes('신용카드') && cardType !== '신용카드')) return [];

        const source = new URL(url);
        source.searchParams.set('searchTerm', name);
        if (seen.has(cardSourceIdentity(source.href))) return [];

        return [recordPage(source.href, `카드명: ${name}\n발급사: 우리카드\n카드 종류: ${cardType}\n${cheerio.load(product.BDT_CNTNTS).text()}`)];
      }).slice(0, 4);

      if (pages.length) return markSent(pages);
    } catch {
      trace?.attempts.push({ url: url.href, outcome: 'collection_error' });
      /* Fall back to web search when the official search is unavailable. */
    }

    return [];
  };

  /** 단종 등으로 원본이 404/410일 때 Wayback Machine의 공식 스냅샷을 조회함 */
  const archived = async (source: URL) => {
    const index = new URL('https://web.archive.org/cdx/search/cdx');
    index.searchParams.set('url', source.href);
    index.searchParams.set('output', 'json');
    index.searchParams.set('filter', 'statuscode:200');
    index.searchParams.set('fl', 'timestamp,original');
    index.searchParams.set('sort', 'reverse');
    index.searchParams.set('limit', '1');

    try {
      const found = await fetch(index, { redirect: 'manual', signal: AbortSignal.timeout(10000) });
      if (!found.ok) return null;

      const rows = z.array(z.tuple([z.string(), z.string()])).safeParse(JSON.parse((await readLimited(found, 100_000)).toString('utf8')));
      const [timestamp, original] = rows.success ? (rows.data[1] ?? []) : [];
      if (!timestamp || !/^\d{14}$/.test(timestamp) || !original || officialUrl(original)?.href !== source.href) return null;

      const url = `https://web.archive.org/web/${timestamp}id_/${source.href}`;
      const response = await fetch(url, { headers: { 'User-Agent': agent, Accept: 'text/html' }, redirect: 'manual', signal: AbortSignal.timeout(10000) });
      if (!response.ok || !response.headers.get('content-type')?.toLowerCase().includes('text/html')) return null;

      const text = textFromHtml(await readLimited(response, maxBytes), response.headers.get('content-type') ?? '');
      return text.length >= 100 ? recordPage(url, text) : null;
    } catch {
      return null;
    }
  };

  const linkedPdfs = new Set<string>();

  /** HTML 본문 내 공식 도메인 PDF 링크를 추출해 후속 수집 대상에 등록함 */
  const extractLinkedPdfUrls = (baseUrl: string, htmlText: string) => {
    const $ = cheerio.load(htmlText);
    $('a[href]').each((_, element) => {
      const href = $(element).attr('href');
      if (!href || !/\.pdf(?:[?#]|$)/i.test(href)) return;
      try {
        const linked = officialUrl(new URL(href, baseUrl).href);
        if (linked) linkedPdfs.add(linked.href);
      } catch {
        /* Invalid links are ignored. */
      }
    });
  };

  /** HTML 페이지가 연결한 별도 상세 페이지(예: 약관/혜택 상세)가 있으면 본문을 추가로 수집함 */
  const collectLinkedDetail = async (parentUrl: URL, htmlText: string): Promise<string | null> => {
    const detailUrl = cardLinkedDetailUrl(parentUrl, htmlText);
    if (!detailUrl) return null;

    let detailPhase = 'robots';
    try {
      if (!(await allowed(detailUrl))) {
        trace?.attempts.push({ url: detailUrl.href, outcome: 'robots_blocked_or_unavailable' });
        return null;
      }

      detailPhase = 'request';
      const detailResponse = await fetchOfficial(detailUrl, { headers: { 'User-Agent': agent, Accept: 'text/html' }, redirect: 'manual' });
      trace?.attempts.push({ url: detailUrl.href, outcome: `http_${detailResponse.status}` });

      const detailType = detailResponse.headers.get('content-type')?.toLowerCase() ?? '';
      if (!detailResponse.ok || !detailType.includes('text/html')) {
        trace?.attempts.push({ url: detailUrl.href, outcome: 'unsupported_response', result: { phase: 'response', contentType: detailType } });
        return null;
      }

      detailPhase = 'read_body';
      const detailBytes = await readLimited(detailResponse, maxBytes);
      detailPhase = 'html_parse';
      const detailText = textFromHtml(detailBytes, detailType);

      if (detailText.length >= 100) {
        trace?.attempts.push({ url: detailUrl.href, outcome: 'linked_detail_included', result: { parentUrl: parentUrl.href, length: detailText.length } });
        return detailText;
      }
    } catch (error) {
      recordError(detailUrl.href, detailPhase, error);
    }

    return null;
  };

  /** 후보 URL 목록(HTML/PDF)을 robots.txt 확인 및 리다이렉트 추적(최대 3회)을 거쳐 수집함 */
  const collectPages = async (sources: Array<{ url: string }>) =>
    Promise.all(
      sources.map(async ({ url: source }) => {
        let phase = 'request';
        let currentUrl = source;

        try {
          let url = officialUrl(source);
          for (let redirects = 0; url && redirects <= 3; redirects++) {
            currentUrl = url.href;
            phase = 'robots';
            if (!(await allowed(url))) {
              trace?.attempts.push({ url: url.href, outcome: 'robots_blocked_or_unavailable' });
              return null;
            }

            phase = 'request';
            const response = await fetchOfficial(url, {
              headers: { 'User-Agent': agent, Accept: /\.pdf$/i.test(url.pathname) ? 'application/pdf' : 'text/html' },
              redirect: 'manual',
              signal: AbortSignal.timeout(10000)
            });
            trace?.attempts.push({ url: url.href, outcome: `http_${response.status}` });

            if ([301, 302, 303, 307, 308].includes(response.status)) {
              const location = response.headers.get('location');
              url = location ? officialUrl(new URL(location, url).href) : null;
              continue;
            }

            if (response.status === 404 || response.status === 410) return archived(url);

            const contentType = response.headers.get('content-type')?.toLowerCase() ?? '';
            if (!response.ok || (!contentType.includes('text/html') && !contentType.includes('application/pdf'))) {
              trace?.attempts.push({ url: url.href, outcome: 'unsupported_response', result: { phase: 'response', contentType } });
              return null;
            }

            phase = 'read_body';
            const bytes = await readLimited(response, maxBytes);

            let text: string;
            if (contentType.includes('application/pdf')) {
              phase = 'pdf_parse';
              text = await pdfText(bytes);
            } else {
              phase = 'html_parse';
              const rawHtml = bytes.toString('utf8');
              extractLinkedPdfUrls(url.href, rawHtml);
              text = textFromHtml(bytes, contentType);

              const detailText = await collectLinkedDetail(url, rawHtml);
              if (detailText) text = `${detailText}\n${text}`;
            }

            if (/페이지를 찾을 수 없/i.test(text.slice(0, 1000))) return archived(url);
            if (text.length < 100 || /접근이 제한|비정상적인 접근|서비스 이용에 불편/i.test(text.slice(0, 1000))) {
              trace?.attempts.push({ url: url.href, outcome: 'insufficient_or_blocked_text', result: { phase, length: text.length } });
              return null;
            }

            return recordPage(url.href, text);
          }
        } catch (error) {
          recordError(currentUrl, phase, error);
          /* inaccessible pages cannot be used as evidence */
        }

        return null;
      })
    );

  /** HTML 본문에서 발견된 상품설명서 PDF 링크(최대 3건)를 수집함 */
  const collectPdfs = async (sources: string[]) =>
    Promise.all(
      sources.slice(0, 3).map(async (source) => {
        let phase = 'robots';

        try {
          const url = officialUrl(source);
          if (!url || !(await allowed(url))) {
            trace?.attempts.push({ url: source, outcome: 'robots_blocked_or_unavailable' });
            return null;
          }

          phase = 'request';
          const response = await fetchOfficial(url, { headers: { 'User-Agent': agent, Accept: 'application/pdf' }, redirect: 'manual' });
          trace?.attempts.push({ url: url.href, outcome: `http_${response.status}` });

          if (!response.ok || !response.headers.get('content-type')?.toLowerCase().includes('application/pdf')) {
            trace?.attempts.push({ url: url.href, outcome: 'unsupported_response', result: { phase: 'response', contentType: response.headers.get('content-type') } });
            return null;
          }

          phase = 'read_body';
          const bytes = await readLimited(response, maxBytes);
          phase = 'pdf_parse';
          const text = await pdfText(bytes);

          if (text.length < 100) {
            trace?.attempts.push({ url: url.href, outcome: 'insufficient_text', result: { phase, length: text.length } });
            return null;
          }

          return recordPage(url.href, text);
        } catch (error) {
          recordError(source, phase, error);
          return null;
        }
      })
    );

  return { findWoori, collectPages, collectPdfs, linkedPdfs, recordError, markSent };
};
