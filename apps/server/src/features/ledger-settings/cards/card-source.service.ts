import { Injectable } from '@nestjs/common';

import { RedisService } from '../../../infra/redis/redis.service';

import { createCardSourceCollector, domains, officialUrl } from './card-source-collector';
import type { CardSourceTrace } from './card-source-trace';
import { AI_WEB_EXTRACT_DOMAINS, CARD_DISCOVERY_LIMIT, CardWebSearchService, cardSourceIdentity, isHostWithinDomain } from './card-web-search.service';

const isAiExtractUrl = (value: string): boolean => {
  try {
    const hostname = new URL(value).hostname;
    return AI_WEB_EXTRACT_DOMAINS.some((domain) => isHostWithinDomain(hostname, domain));
  } catch {
    return false;
  }
};

const isPdfUrl = (value: string): boolean => {
  try {
    return /\.pdf$/i.test(new URL(value).pathname);
  } catch {
    return false;
  }
};

/** 허용된 공식 도메인 중 아직 보지 않은(seen) URL만 추려 중복 제거함 */
function filterNewOfficialUrls(urls: string[], allowedDomains: string[], seen: Set<string>): string[] {
  const accepted: string[] = [];

  for (const value of urls) {
    const url = officialUrl(value);
    if (!url || !allowedDomains.some((domain) => isHostWithinDomain(url.hostname, domain))) continue;

    const identity = cardSourceIdentity(url.href);
    if (seen.has(identity)) continue;
    seen.add(identity);
    accepted.push(url.href);
  }

  return accepted;
}

/**
 * 카드사 공식 도메인에서 상품 상세 페이지와 상품설명서 PDF를 탐색·수집하는 조율 서비스.
 */
@Injectable()
export class CardSourceService {
  constructor(
    private readonly search: CardWebSearchService,
    private readonly redis: RedisService
  ) {}

  /** 검색어에 해당하는 공식 카드 자료를 수집하고, AI 정제에 전달할 최대 CARD_DISCOVERY_LIMIT개 페이지를 선별함 */
  async find(query: string, existingUrls: string[], trace?: CardSourceTrace): Promise<Array<{ url: string; text: string }>> {
    const allowedDomains = domains;
    const existingIdentities = new Set(existingUrls.map(cardSourceIdentity));
    const seen = new Set(existingIdentities);
    const { findWoori, collectPages, collectPdfs, linkedPdfs, recordError, markSent } = createCardSourceCollector(this.redis, trace);

    // 1. 우리카드 검색어가 포함된 경우 공식 통합검색 API를 우선 조회함
    const direct = await findWoori(query, seen);
    if (direct.length) return direct;

    // 2. 카드사 공식 도메인 대상 AI 웹 검색으로 후보 URL 수집
    const searches = /신용|체크/.test(query) ? [query] : [`${query} 카드`, `${query} 신용카드`, `${query} 체크카드`];
    const settled = await Promise.allSettled(searches.map((term) => this.search.find(term, allowedDomains, existingUrls, trace)));
    const failure = settled.find((result) => result.status === 'rejected');
    if (failure?.status === 'rejected') throw failure.reason;

    const results = settled.flatMap((result) => (result.status === 'fulfilled' ? [result.value] : []));
    const interleaved = Array.from(
      { length: Math.max(...results.map((items) => items.length), 0) },
      (_, index) => results.flatMap((items) => (items[index] ? [items[index]] : []))
    ).flat();
    const candidates = filterNewOfficialUrls(interleaved, allowedDomains, seen).slice(0, 12);

    const collectWebPages = async (urls: string[]) => {
      try {
        const pages = await this.search.extractOfficialPages(query, urls, trace);
        for (const page of pages) trace?.pages.push({ ...page, selectedForAi: false, origin: 'ai_web_extract' });
        return pages;
      } catch (error) {
        recordError('openai:web_search', 'official_web_extract', error);
        return [];
      }
    };

    // 3. 일반 카드사는 서버에서 직접 수집하고, 직접 수집이 차단된 카드사는 AI 웹 검색 발췌 경로로 병렬 수집함
    const aiExtractHints = Array.from(
      new Set([...candidates.filter(isAiExtractUrl), ...(trace?.searches.flatMap((search) => search.sourceUrls).filter(isAiExtractUrl) ?? [])])
    )
      .filter((url) => !existingIdentities.has(cardSourceIdentity(url)))
      .slice(0, CARD_DISCOVERY_LIMIT);

    const [pages, webPages] = await Promise.all([collectPages(candidates.filter((url) => !isAiExtractUrl(url)).map((url) => ({ url }))), collectWebPages(aiExtractHints)]);
    const pdfPages = await collectPdfs(Array.from(linkedPdfs).filter((url) => !isAiExtractUrl(url) && !seen.has(cardSourceIdentity(url))));
    let collected = [...pages, ...webPages, ...pdfPages].filter((page): page is { url: string; text: string } => page !== null);

    // 4. 수집된 자료에 검색어 또는 상세 실적/제외 조건이 부족하면 상품설명서 보충 검색을 수행함
    const normalizedQuery = query.normalize('NFKC').toLowerCase().replace(/\s+/g, '');
    const needsDetails = results.some((urls) => {
      const identities = new Set(urls.map(cardSourceIdentity));
      const group = collected.filter((page) => identities.has(cardSourceIdentity(page.url)));
      return !group.some(
        (page) =>
          page.text.slice(0, 1000).normalize('NFKC').toLowerCase().replace(/\s+/g, '').includes(normalizedQuery) &&
          (isPdfUrl(page.url) || (/전월|실적|이용\s*금액/.test(page.text) && /제외|포함되지\s*않/.test(page.text)))
      );
    });

    let supplemental: Array<{ url: string; text: string }> = [];
    if (needsDetails) {
      try {
        const detailUrls = await this.search.find(`${query} 카드 혜택 상품설명서`, allowedDomains, existingUrls, trace);
        const newUrls = filterNewOfficialUrls(detailUrls, allowedDomains, seen);

        const htmlUrls = newUrls.filter((url) => !isAiExtractUrl(url) && !isPdfUrl(url)).slice(0, CARD_DISCOVERY_LIMIT);
        const pdfUrls = newUrls.filter((url) => !isAiExtractUrl(url) && isPdfUrl(url));
        const aiExtractUrls = newUrls.filter(isAiExtractUrl);

        const [detailPages, detailPdfs, detailWeb] = await Promise.all([
          collectPages(htmlUrls.map((url) => ({ url }))),
          collectPdfs(pdfUrls),
          aiExtractUrls.length ? collectWebPages(aiExtractUrls) : Promise.resolve([])
        ]);

        supplemental = [...detailPages, ...detailPdfs, ...detailWeb].filter((page): page is { url: string; text: string } => page !== null);
        collected = [...collected, ...supplemental];
      } catch (error) {
        recordError('official_detail_search', 'search', error);
      }
    }

    // 5. 검색어가 본문에 포함된 페이지를 우선 배치해 최대 CARD_DISCOVERY_LIMIT건을 AI 정제 단계로 전달함
    const matches = collected.filter((page) => page.text.normalize('NFKC').toLowerCase().replace(/\s+/g, '').includes(normalizedQuery));
    const selected = Array.from(new Set([...matches, ...supplemental, ...collected])).slice(0, CARD_DISCOVERY_LIMIT);

    return markSent(selected);
  }
}
