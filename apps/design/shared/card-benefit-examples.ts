import type { CardBenefitGuideItem } from '@/shared/CardBenefitGuide';

export const KB_EASY_SHOPPING_URL = 'https://card.kbcard.com/CRD/DVIEW/HCAMCXPRICAC0076?cooperationcode=09065&mainCC=a';

export const KB_EASY_SHOPPING_GUIDE: CardBenefitGuideItem[] = [
  {
    title: 'Shopping 서비스',
    description: '대상 가맹점 이용금액의 10%를 포인트리로 적립',
    details: [
      { label: '온라인쇼핑몰', value: '11번가 · 옥션 · G마켓' },
      { label: '대형마트', value: '이마트 · 롯데마트 · 홈플러스' },
      { label: '소셜커머스', value: '쿠팡 · 위메프 · 티몬' },
      { label: '백화점', value: '롯데 · 현대 · 신세계' },
      { label: '월 적립 한도', value: '전월 50만 원 이상 1만 5천 점 · 100만 원 이상 2만 5천 점 · 150만 원 이상 3만 5천 점' },
      {
        label: '제외 대상',
        value: '상품권·여행·항공권·티켓·도서 및 별도 팝업사이트 등의 구매는 제외돼요. 마트·백화점의 온라인 결제도 제외되며, 마트 임대매장과 기업형 슈퍼마켓도 적용되지 않아요.'
      }
    ]
  },
  {
    title: '선택서비스',
    description: '세 영역 중 하나를 선택해 이용금액의 5%를 포인트리로 적립',
    details: [
      { label: '선택 1', value: '아파트 관리비' },
      { label: '선택 2', value: 'GS25 · CU · 세븐일레븐' },
      { label: '선택 3', value: '배달의민족 · 요기요 · 마켓컬리' },
      { label: '적립 한도', value: '전월 실적 50만 원 이상일 때 월 5천 점' },
      { label: '이용 조건', value: '관리비 자동납부는 카드사에서 조회 가능한 아파트에 한해 신청할 수 있어요. 백화점·마트 등에 입점한 일부 편의점은 제외돼요.' },
      { label: '선택 변경', value: '월 단위로 신청할 수 있으며 변경 신청 다음 달 1일부터 적용돼요.' }
    ]
  },
  {
    title: 'KB Pay 서비스',
    description: '대상 온라인쇼핑몰에서 KB Pay로 결제하면 5% 추가 적립',
    details: [
      { label: '대상', value: '11번가 · 옥션 · G마켓' },
      { label: '적립 한도', value: '전월 실적 50만 원 이상일 때 월 5천 점' },
      { label: '중복 적용', value: 'Shopping 서비스의 온라인쇼핑몰 혜택과 함께 적용되며 각각의 적립 한도를 사용해요.' },
      { label: '제외 대상', value: '일반결제(ISP), 상품권·여행·항공권·티켓·도서 구매 및 별도 팝업사이트 이용은 제외돼요.' }
    ]
  },
  {
    title: '공통 적용 조건',
    description: 'Shopping·선택·KB Pay 서비스 기준',
    details: [
      { label: '실적 조건', value: '전월 이용실적 50만 원 이상' },
      { label: '신규 발급', value: '최초 사용 등록일부터 다음 달 말일까지는 실적이 없어도 50만 원 이상 구간의 혜택을 제공해요.' },
      { label: '적립 제외', value: '무이자 할부와 상품권·선불카드 및 선불전자지급수단의 구매·충전은 적립 대상에서 제외돼요.' }
    ]
  },
  {
    title: '티타늄 서비스',
    description: '공항 라운지 및 공항·호텔 발레파킹 등',
    details: [
      { label: '실적 조건', value: '전월 이용실적 30만 원 이상이며 신규 발급 실적 유예가 적용되지 않아요.' },
      { label: '모바일 단독카드', value: '알파원카드에 등록해 사용해야 티타늄 서비스가 제공돼요.' },
      { label: '세부 조건', value: '브랜드별 이용 장소·횟수·조건은 카드사 안내를 확인해 주세요.' }
    ]
  }
];
