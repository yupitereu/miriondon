import { ConfigService } from '@nestjs/config';

import { CardWebSearchService, cardSourceIdentity } from './card-web-search.service';

describe('card web search', () => {
  it('identifies Hyundai products by card code without conflating other cards or domains', () => {
    const source = 'https://www.hyundaicard.com/cpc/cr/CPCCR0201_01.hc?cardWcd=BDFRHC';
    expect(cardSourceIdentity(`${source}&eventCode=BDF5N`)).toBe(cardSourceIdentity(source));
    expect(cardSourceIdentity(source.replace('BDFRHC', 'OTHER'))).not.toBe(cardSourceIdentity(source));
    expect(cardSourceIdentity(source.replace('www.hyundaicard.com', 'hyundaicard.com.evil.example'))).not.toBe(cardSourceIdentity(source));
  });
  const service = new CardWebSearchService(new ConfigService({ OPENAI_API_KEY: 'test' }));
  afterEach(() => jest.restoreAllMocks());

  it('uses only official URLs cited by web search for AI-extracted pages', async () => {
    const official = 'https://www.lottecard.co.kr/app/example';
    const invented = 'https://www.lottecard.co.kr/app/invented';
    const external = 'https://example.com/card';
    const excerpt = '카드 혜택과 이용 조건 '.repeat(12);
    const payload = {
      status: 'completed',
      output: [
        { type: 'web_search_call', action: { sources: [{ url: official }, { url: external }] } },
        { type: 'message', content: [{ type: 'output_text', text: JSON.stringify({ pages: [official, invented, external].map((url) => ({ url, text: excerpt })) }) }] }
      ]
    };
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify(payload)));
    const trace = { searches: [], attempts: [] as Array<{ url: string; outcome: string; result?: unknown }>, pages: [] };
    await expect(service.extractOfficialPages('테스트 카드', [official], trace)).resolves.toEqual([{ url: official, text: excerpt.trim() }]);
    expect(JSON.parse(String(fetchSpy.mock.calls[0]?.[1]?.body)).tools[0].filters.allowed_domains).toEqual(['lottecard.co.kr']);
    expect(trace.attempts).toEqual([
      expect.objectContaining({
        outcome: 'official_web_extract',
        result: expect.objectContaining({
          rawResponse: JSON.stringify(payload),
          decisions: [
            expect.objectContaining({ url: official, reason: 'accepted' }),
            expect.objectContaining({ url: invented, reason: 'url_not_in_search_sources' }),
            expect.objectContaining({ url: external, reason: 'non_official_url' })
          ]
        })
      })
    ]);
  });

  it('preserves the AI response when its output cannot be parsed', async () => {
    const payload = { status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: 'invalid json' }] }] };
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify(payload)));
    const trace = { searches: [], attempts: [] as Array<{ url: string; outcome: string; result?: unknown }>, pages: [] };
    await expect(service.extractOfficialPages('테스트 카드', [], trace)).rejects.toThrow();
    expect(trace.attempts).toEqual([expect.objectContaining({ outcome: 'official_web_extract_failed', result: expect.objectContaining({ rawResponse: JSON.stringify(payload), httpStatus: 200 }) })]);
  });

  it('returns only web-search sources named in the result, excluding existing URLs', async () => {
    const official = 'https://card.kbcard.com/product/1';
    const existing = 'https://card.kbcard.com/product/2';
    const invented = 'https://card.kbcard.com/product/3';
    const payload = {
      status: 'completed',
      output: [
        { type: 'web_search_call', action: { sources: [{ url: official }, { url: existing }] } },
        { type: 'message', content: [{ type: 'output_text', text: JSON.stringify({ urls: [official, existing, invented, official] }) }] }
      ]
    };
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify(payload)));
    const trace = { searches: [] as Array<{ query: string; domains: string[]; status: string; sourceUrls: string[]; selectedUrls: string[]; returnedUrls: string[] }>, attempts: [], pages: [] };
    await expect(service.find('Easy shopping', ['kbcard.com'], [existing], trace)).resolves.toEqual([official]);
    expect(trace.searches[0]).toEqual(
      expect.objectContaining({
        rawResponse: JSON.stringify(payload),
        decisions: [
          { url: official, returnedUrl: official, reason: 'accepted' },
          { url: existing, returnedUrl: null, reason: 'existing_or_duplicate' },
          { url: invented, returnedUrl: null, reason: 'url_not_in_official_search_sources' },
          { url: official, returnedUrl: null, reason: 'existing_or_duplicate' }
        ]
      })
    );
    const request = JSON.parse(String(fetchSpy.mock.calls[0]?.[1]?.body));
    expect(request.tools[0].filters.allowed_domains).toEqual(['kbcard.com']);
    expect(request.include).toContain('web_search_call.action.sources');
    expect(request.store).toBe(false);
  });

  it('surfaces provider errors rather than claiming there were no results', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 503 }));
    await expect(service.find('Easy shopping', ['kbcard.com'], [])).rejects.toThrow('검색에 실패');
  });

  it('uses the cited official product URL when the selected URL omits tracking parameters', async () => {
    const selected = 'https://www.hyundaicard.com/cpc/cr/CPCCR0201_01.hc?cardWcd=ME4';
    const cited = 'https://www.hyundaicard.com/cpc/cr/CPCCR0201_01.hc?cardwcd=ME4&eventCode=TEST';
    const response = {
      status: 'completed',
      output: [
        { type: 'web_search_call', action: { sources: [{ url: cited }] } },
        { type: 'message', content: [{ type: 'output_text', text: JSON.stringify({ urls: [selected] }) }] }
      ]
    };
    jest.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(JSON.stringify(response)));
    await expect(service.find('테스트 카드', ['hyundaicard.com'], [])).resolves.toEqual([cited]);
    await expect(service.find('테스트 카드', ['hyundaicard.com'], [selected])).resolves.toEqual([]);
  });

  it('does not collect citations the model did not identify as product pages', async () => {
    const credit = 'https://card.kbcard.com/CRD/DVIEW/HCAMCXPRICAC0076?cooperationcode=09293&mainCC=a';
    const debit = 'https://card.kbcard.com/CRD/DVIEW/HCAMCXPRICAC0076?cooperationcode=09673&mainCC=a';
    const mobileDebit = 'https://m.kbcard.com/CRD/DVIEW/MCAMCXHIACRC0002?allianceCode=09673&mainCC=b';
    const event = 'https://card.kbcard.com/BON/DVIEW/event';
    const payload = {
      status: 'completed',
      output: [
        { type: 'web_search_call', action: { sources: [credit, mobileDebit, event, debit].map((url) => ({ url })) } },
        { type: 'message', content: [{ type: 'output_text', text: JSON.stringify({ urls: [credit] }) }] }
      ]
    };
    jest.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(JSON.stringify(payload)));
    await expect(service.find('쿠팡 와우', ['kbcard.com'], [])).resolves.toEqual([credit]);
    await expect(service.find('쿠팡 와우', ['kbcard.com'], [credit])).resolves.toEqual([]);
  });

  it('accepts selected official pages regardless of their URL path', async () => {
    const page = 'https://www.lottecard.co.kr/app/LPCDADB_V100.lc?vtCdKndC=EXAMPLE';
    const payload = {
      status: 'completed',
      output: [
        { type: 'web_search_call', action: { sources: [{ url: page }] } },
        { type: 'message', content: [{ type: 'output_text', text: JSON.stringify({ urls: [page] }) }] }
      ]
    };
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify(payload)));
    await expect(service.find('예시 카드', ['lottecard.co.kr'], [])).resolves.toEqual([page]);
  });

  it('caps extracted official pages at 8 without failing when the model returns more', async () => {
    const urls = Array.from({ length: 9 }, (_, index) => `https://www.lottecard.co.kr/app/LPCDADB_V100.lc?vtCdKndC=P${index}`);
    const excerpt = '카드 혜택과 이용 조건 '.repeat(12);
    const payload = {
      status: 'completed',
      output: [
        { type: 'web_search_call', action: { sources: urls.map((url) => ({ url })) } },
        { type: 'message', content: [{ type: 'output_text', text: JSON.stringify({ pages: urls.map((url) => ({ url, text: excerpt })) }) }] }
      ]
    };
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify(payload)));
    const result = await service.extractOfficialPages('디지로카', urls);
    expect(result).toHaveLength(8);
  });

  it('accepts URLs opened directly via open_page or find_in_page actions', async () => {
    const opened = 'https://www.lottecard.co.kr/app/LPCDADB_V100.lc?vtCdKndC=P14724-A14724';
    const excerpt = '디지로카 Paris 카드 혜택과 실적 조건 '.repeat(10);
    const payload = {
      status: 'completed',
      output: [
        { type: 'web_search_call', action: { type: 'open_page', url: opened } },
        { type: 'message', content: [{ type: 'output_text', text: JSON.stringify({ pages: [{ url: opened, text: excerpt }] }) }] }
      ]
    };
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify(payload)));
    await expect(service.extractOfficialPages('디지로카', [opened])).resolves.toEqual([{ url: opened, text: excerpt.trim() }]);
  });
});
