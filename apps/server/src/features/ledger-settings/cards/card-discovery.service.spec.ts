import { ConfigService } from '@nestjs/config';
import { CARD_INSTALLMENT_RULES } from '@repo/domain';

import { CardDiscoveryService } from './card-discovery.service';
import type { CardSourceService } from './card-source.service';

describe('card discovery source validation', () => {
  const sourceUrl = 'https://www.shinhancard.com/product/123';
  const sources = { find: jest.fn() };
  const service = new CardDiscoveryService(new ConfigService({ OPENAI_API_KEY: 'test' }), sources as unknown as CardSourceService);
  beforeEach(() => sources.find.mockResolvedValue([{ url: sourceUrl, text: '공식 상품 내용' }]));
  afterEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });

  it('uses collected page text and accepts only source indexes supplied by the server', async () => {
    const product = {
      sourceId: 0,
      name: '테스트 카드',
      issuer: '신한카드',
      cardType: 'credit',
      installmentRule: CARD_INSTALLMENT_RULES.FIRST_MONTH_TOTAL,
      installmentEvidence: null,
      partner: null,
      edition: null,
      performanceDescription: '전월 30만원',
      exclusionText: '세금 제외',
      exclusionEvidence: null,
      benefitDescription: '적립 1%',
      quarterRules: [],
      monthlyRules: [],
      performanceEvidence: null
    };
    const response = { status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify({ products: [product, { ...product, sourceId: 4 }] }) }] }] };
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify(response), { status: 200 }));
    await expect(service.find('테스트 카드')).resolves.toEqual([expect.objectContaining({ name: '테스트 카드', issuer: '신한카드', sourceUrl, performanceDescription: null })]);
    const request = JSON.parse(String(fetchSpy.mock.calls[0]?.[1]?.body));
    expect(request.store).toBe(false);
    expect(request.tools).toBeUndefined();
    const userMessage = request.input.find((item: { role: string; content: string }) => item.role === 'user');
    expect(JSON.parse(userMessage.content).pages).toEqual([{ sourceId: 0, text: '공식 상품 내용' }]);
  });

  it('does not call AI without a collected page', async () => {
    sources.find.mockResolvedValue([]);
    const fetchSpy = jest.spyOn(globalThis, 'fetch');
    await expect(service.find('테스트 카드')).resolves.toEqual([]);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('keeps other products when an AI result includes an unproven zero threshold', async () => {
    sources.find.mockResolvedValue([{ url: sourceUrl, text: '전월 이용실적 50만원 이상 시 혜택 제공. 월 100만원 미만 시 혜택 제공.' }]);
    const common = {
      sourceId: 0,
      issuer: '신한카드',
      cardType: 'credit',
      installmentRule: CARD_INSTALLMENT_RULES.FIRST_MONTH_TOTAL,
      installmentEvidence: null,
      partner: null,
      edition: null,
      exclusionText: null,
      exclusionEvidence: null,
      performanceDescription: null,
      performanceEvidence: null,
      benefitDescription: null,
      quarterRules: []
    };
    const products = [
      { ...common, name: '첫 번째 카드', monthlyRules: [{ groupName: null, threshold: 500000, evidence: '전월 이용실적 50만원 이상 시 혜택 제공' }] },
      { ...common, name: '두 번째 카드', monthlyRules: [{ groupName: null, threshold: 0, evidence: '월 100만원 미만 시 혜택 제공' }] }
    ];
    jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(JSON.stringify({ status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify({ products }) }] }] })));
    const result = await service.find('테스트 카드');
    expect(result).toHaveLength(2);
    expect(result[0]?.monthlyRules).toEqual([expect.objectContaining({ threshold: 500000 })]);
    expect(result[1]?.monthlyRules).toEqual([]);
  });

  it('prefers the detailed source when the same product is returned from two pages', async () => {
    const pdfUrl = 'https://www.shinhancard.com/product/card.pdf';
    sources.find.mockResolvedValue([
      { url: sourceUrl, text: '테스트 카드 요약' },
      { url: pdfUrl, text: '테스트 카드. 전월 이용실적 50만원 이상 제공. 전월 이용실적 합산 제외: 세금.' }
    ]);
    const common = {
      name: '테스트 카드',
      issuer: '신한카드',
      cardType: 'credit',
      installmentRule: CARD_INSTALLMENT_RULES.FIRST_MONTH_TOTAL,
      installmentEvidence: null,
      partner: null,
      edition: null,
      exclusionText: null,
      exclusionEvidence: null,
      benefitDescription: null,
      quarterRules: [],
      monthlyRules: []
    };
    const products = [
      { ...common, sourceId: 0, performanceDescription: null, performanceEvidence: null },
      {
        ...common,
        sourceId: 1,
        performanceDescription: '전월 50만원 이상',
        performanceEvidence: '전월 이용실적 50만원 이상 제공',
        monthlyRules: [{ groupName: null, threshold: 500000, evidence: '전월 이용실적 50만원 이상' }]
      }
    ];
    jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(JSON.stringify({ status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify({ products }) }] }] })));
    const result = await service.find('테스트 카드');
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ sourceUrl: pdfUrl, performanceDescription: '전월 50만원 이상', monthlyRules: [{ threshold: 500000 }] });
  });

  it('records collection before AI refinement and records a failed AI request', async () => {
    const stages: string[] = [];
    jest.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      expect(stages).toEqual(['collection:completed']);
      return new Response('{}', { status: 503 });
    });
    await expect(
      service.find(
        '테스트 카드',
        [],
        async (_trace, status) => {
          stages.push(`collection:${status}`);
        },
        async (stage, status) => {
          stages.push(`${stage}:${status}`);
        }
      )
    ).rejects.toThrow('정제에 실패');
    expect(stages).toEqual(['collection:completed', 'ai_request:failed']);
  });

  it('keeps only threshold and exclusion conditions supported by the collected text', async () => {
    const text = '전월 이용 금액 50만원 이상 시 혜택 제공. 전월 이용 금액 합산 제외 기준: 무이자 할부 이용 금액. 분기 실적 400만원 이상 이용 시 보너스. 1~3월, 4~6월, 7~9월, 10~12월';
    sources.find.mockResolvedValue([{ url: sourceUrl, text }]);
    const product = {
      sourceId: 0,
      name: '테스트 카드',
      issuer: '신한카드',
      cardType: 'credit',
      installmentRule: CARD_INSTALLMENT_RULES.FIRST_MONTH_TOTAL,
      installmentEvidence: null,
      partner: null,
      edition: null,
      performanceDescription: '전월 50만원 이상',
      performanceEvidence: '전월 이용 금액 50만원 이상 시 혜택 제공',
      exclusionText: '전월 이용 금액 합산 제외 기준: 무이자 할부 이용 금액',
      exclusionEvidence: '전월 이용 금액 합산 제외 기준: 무이자 할부 이용 금액',
      benefitDescription: '혜택\\n안내',
      monthlyRules: [
        { threshold: 500000, evidence: '전월 이용 금액 50만원 이상 시 혜택 제공' },
        { threshold: 700000, evidence: '전월 이용 금액 50만원 이상 시 혜택 제공' }
      ],
      quarterRules: [
        { threshold: 4000000, offset: 0, evidence: '분기 실적 400만원 이상 이용 시 보너스' },
        { threshold: 4000000, offset: 0, evidence: '분기 실적 400만원 이상 이용 시 보너스' }
      ]
    };
    jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(
        new Response(JSON.stringify({ status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify({ products: [product] }) }] }] }), { status: 200 })
      );
    const result = await service.find('테스트 카드');
    expect(result[0]).toMatchObject({
      performanceDescription: '전월 50만원 이상',
      exclusionText: '전월 이용 금액 합산 제외 기준: 무이자 할부 이용 금액',
      benefitDescription: '혜택\n안내',
      monthlyRules: [{ threshold: 500000 }],
      quarterRules: [{ threshold: 4000000, offset: 0 }]
    });
  });

  it('rejects incomplete provider responses', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ status: 'incomplete', output: [] }), { status: 200 }));
    await expect(service.find('테스트 카드')).rejects.toThrow('정제에 실패');
  });

  it('does not mix reward exclusions into the performance exclusion text', async () => {
    const text = '전월 이용 금액 합산 제외 기준\n대출, 세금\n적립 제외 기준\n대출, 세금, 아파트 관리비';
    sources.find.mockResolvedValue([{ url: sourceUrl, text }]);
    const product = {
      sourceId: 0,
      name: '테스트 카드',
      issuer: '신한카드',
      cardType: 'credit',
      installmentRule: CARD_INSTALLMENT_RULES.FIRST_MONTH_TOTAL,
      installmentEvidence: null,
      partner: null,
      edition: null,
      performanceDescription: null,
      performanceEvidence: null,
      benefitDescription: null,
      quarterRules: [],
      monthlyRules: [],
      exclusionText: '대출, 세금, 아파트 관리비',
      exclusionEvidence: '전월 이용 금액 합산 제외 기준\n대출, 세금'
    };
    jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(JSON.stringify({ status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify({ products: [product] }) }] }] })));
    const result = await service.find('테스트 카드');
    expect(result[0]?.exclusionText).toBe(product.exclusionEvidence);
  });

  it('does not combine different benefit thresholds into one monthly tier table', async () => {
    const text = '쇼핑 서비스는 전월 이용실적 50만원 이상 시 제공. 티타늄 서비스는 전월 이용실적 30만원 이상 시 제공.';
    sources.find.mockResolvedValue([{ url: sourceUrl, text }]);
    const product = {
      sourceId: 0,
      name: '테스트 카드',
      issuer: '신한카드',
      cardType: 'credit',
      installmentRule: CARD_INSTALLMENT_RULES.FIRST_MONTH_TOTAL,
      installmentEvidence: null,
      partner: null,
      edition: null,
      performanceDescription: null,
      performanceEvidence: null,
      exclusionText: null,
      exclusionEvidence: null,
      benefitDescription: null,
      quarterRules: [],
      monthlyRules: [
        { threshold: 500000, evidence: '전월 이용실적 50만원 이상 시 제공' },
        { threshold: 300000, evidence: '전월 이용실적 30만원 이상 시 제공' }
      ]
    };
    jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(JSON.stringify({ status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify({ products: [product] }) }] }] })));
    expect((await service.find('테스트 카드'))[0]?.monthlyRules).toEqual([]);
  });

  it('accepts tiers beneath a shared monthly header and a long exclusion sentence', async () => {
    const text =
      '전월 국내외 가맹점 이용실적\n월 할인한도\n30만원 이상 ~ 70만원 미만\n10,000원\n70만원 이상 ~ 120만원 미만\n15,000원\n120만원 이상\n20,000원\n관리비, 세금, 무이자할부금액은 전월실적에 포함되지 않습니다.';
    sources.find.mockResolvedValue([{ url: sourceUrl, text }]);
    const product = {
      sourceId: 0,
      name: '테스트 카드',
      issuer: '우리카드',
      cardType: 'credit',
      installmentRule: CARD_INSTALLMENT_RULES.FIRST_MONTH_TOTAL,
      installmentEvidence: null,
      partner: null,
      edition: null,
      performanceDescription: null,
      performanceEvidence: null,
      benefitDescription: null,
      quarterRules: [],
      exclusionText: '관리비, 세금, 무이자할부 제외',
      exclusionEvidence: '관리비, 세금, 무이자할부금액은 전월실적에 포함되지 않습니다.',
      monthlyRules: [
        { threshold: 300000, evidence: '30만원 이상 ~ 70만원 미만' },
        { threshold: 700000, evidence: '70만원 이상 ~ 120만원 미만' },
        { threshold: 1200000, evidence: '120만원 이상' }
      ]
    };
    jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(JSON.stringify({ status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify({ products: [product] }) }] }] })));
    const result = (await service.find('테스트 카드'))[0];
    expect(result?.monthlyRules.map((rule) => rule.threshold)).toEqual([300000, 700000, 1200000]);
    expect(result?.exclusionText).toBe(product.exclusionEvidence);
  });

  it('keeps benefit-specific monthly thresholds separate and drops unsupported values', async () => {
    const text = '전월 1일~말일 승인(이용)금액\n전월 이용실적\nShopping 서비스\n50만원 이상\n100만원 이상\n150만원 이상\n티타늄 서비스 전월 이용실적 30만원 이상';
    sources.find.mockResolvedValue([{ url: sourceUrl, text }]);
    const product = {
      sourceId: 0,
      name: '테스트 카드',
      issuer: '테스트카드',
      cardType: 'credit',
      installmentRule: CARD_INSTALLMENT_RULES.FIRST_MONTH_TOTAL,
      installmentEvidence: null,
      partner: null,
      edition: null,
      performanceDescription: '전월 1일~말일 승인금액',
      performanceEvidence: '전월 1일~말일 승인(이용)금액',
      exclusionText: null,
      exclusionEvidence: null,
      benefitDescription: null,
      quarterRules: [],
      monthlyRules: [
        { groupName: 'Shopping 서비스', threshold: 500000, evidence: '50만원 이상' },
        { groupName: 'Shopping 서비스', threshold: 1000000, evidence: '100만원 이상' },
        { groupName: 'Shopping 서비스', threshold: 1500000, evidence: '150만원 이상' },
        { groupName: '티타늄 서비스', threshold: 300000, evidence: '전월 이용실적 30만원 이상' },
        { groupName: '없는 서비스', threshold: 900000, evidence: '50만원 이상' }
      ]
    };
    jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(JSON.stringify({ status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify({ products: [product] }) }] }] })));
    const result = (await service.find('테스트 카드'))[0];
    expect(result?.performanceDescription).toBe('전월 1일~말일 승인금액');
    expect(result?.monthlyRules.map(({ groupName, threshold }) => [groupName, threshold])).toEqual([
      ['Shopping 서비스', 500000],
      ['Shopping 서비스', 1000000],
      ['Shopping 서비스', 1500000],
      ['티타늄 서비스', 300000]
    ]);
  });

  it('normalizes bullets and single-paragraph benefit text into readable lines', async () => {
    const product = {
      sourceId: 0,
      name: '쿠팡 카드',
      issuer: 'KB국민카드',
      cardType: 'credit',
      installmentRule: CARD_INSTALLMENT_RULES.FIRST_MONTH_TOTAL,
      installmentEvidence: null,
      partner: '쿠팡',
      edition: null,
      performanceDescription: null,
      performanceEvidence: null,
      exclusionText: null,
      exclusionEvidence: null,
      benefitDescription: '쿠팡·쿠팡이츠·쿠팡플레이 이용금액은 월 2만원 한도로 2% 쿠팡캐시 적립. 국내외 가맹점은 월 2천원 한도로 0.2% 쿠팡캐시 적립. 적립 제외 대상에는 무이자할부 등이 포함됨.',
      quarterRules: [],
      monthlyRules: []
    };
    jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(JSON.stringify({ status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify({ products: [product] }) }] }] })));
    const result = await service.find('쿠팡 카드');
    expect(result[0]?.benefitDescription).toContain('\n');
    expect(result[0]?.benefitDescription?.split('\n')).toHaveLength(3);
  });

  it('preserves performanceDescription when evidence appears on another collected page for the same product', async () => {
    sources.find.mockResolvedValue([
      { url: 'https://www.hyundaicard.com/upload/card/guide_zero_ed2_point.pdf', text: '현대카드ZERO Edition2(포인트형) 기본 M포인트 1% 적립. 1회 및 연간 적립한도 제한 없음.' },
      { url: 'https://www.hyundaicard.com/cpc/cr/CPCCR0201_01.hc?cardWcd=MZROE2', text: '현대카드ZERO Edition2(포인트형) 전월 실적 조건 없음. 모든 가맹점 1% 적립.' }
    ]);
    const product = {
      sourceId: 0,
      name: '현대카드ZERO Edition2(포인트형)',
      issuer: '현대카드',
      cardType: 'credit',
      installmentRule: CARD_INSTALLMENT_RULES.FIRST_MONTH_TOTAL,
      installmentEvidence: null,
      partner: null,
      edition: 'Edition2',
      performanceDescription: '- 산정 기간: 전월 이용금액 조건 없음\n- 기준 금액: 별도 조건 없음',
      performanceEvidence: '전월 실적 조건 없음',
      exclusionText: null,
      exclusionEvidence: null,
      benefitDescription: '[기본 M포인트 적립]\n- 국내외 가맹점 이용금액의 1% 적립',
      quarterRules: [],
      monthlyRules: []
    };
    jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(JSON.stringify({ status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify({ products: [product] }) }] }] })));
    const result = await service.find('ZERO');
    expect(result[0]?.performanceDescription).toBe('- 산정 기간: 전월 이용금액 조건 없음\n- 기준 금액: 별도 조건 없음');
  });

  it('accepts current-month (offset 0) monthly rules when collected text specifies 이번 달 or 당월', async () => {
    sources.find.mockResolvedValue([
      {
        url: 'https://www.lottecard.co.kr/card/edu',
        text: '디지로카 Edu 이번 달 1일 ~ 말일 50만원 이상 이용 시 교육비 5% 할인 혜택 제공'
      }
    ]);
    const product = {
      sourceId: 0,
      name: '디지로카 Edu',
      issuer: '롯데카드',
      cardType: 'credit',
      installmentRule: CARD_INSTALLMENT_RULES.FIRST_MONTH_TOTAL,
      installmentEvidence: null,
      partner: null,
      edition: null,
      performanceDescription: '- 산정 기간: 이번 달 1일 ~ 말일\n- 기준 금액: 50만원 이상 이용 시 혜택 제공',
      performanceEvidence: '이번 달 1일 ~ 말일 50만원 이상 이용 시',
      exclusionText: null,
      exclusionEvidence: null,
      benefitDescription: '[교육비 할인]\n- 5% 할인',
      quarterRules: [],
      monthlyRules: [{ groupName: null, threshold: 500000, offset: 0, benefitText: '교육비 5% 할인', evidence: '이번 달 1일 ~ 말일 50만원 이상 이용 시' }]
    };
    jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(JSON.stringify({ status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify({ products: [product] }) }] }] })));
    const result = await service.find('디지로카 Edu');
    expect(result[0]?.monthlyRules).toEqual([{ groupName: null, threshold: 500000, offset: 0, benefitText: '교육비 5% 할인', evidence: '이번 달 1일 ~ 말일 50만원 이상 이용 시' }]);
  });
});
