export type GuideSlug = 'card-budget' | 'installments' | 'fixed-expenses' | 'card-performance' | 'shared-ledger' | 'split-bill' | 'ai-assistant' | 'no-bank-link-budget';

export type GuideCalculationRow = {
  label: string;
  amount: string;
  operator?: '+' | '−' | '=' | '→';
};

export type GuideTutorialStep = {
  step: string;
  menuPath: string;
  title: string;
  description: string;
  dialogue?: { request: string; reply: string };
};

export type GuideFaqItem = {
  question: string;
  answer: string;
};

export type GuideArticle = {
  slug: GuideSlug;
  badge: string;
  shortTitle: string;
  title: string;
  summary: string;
  tldr: string;
  updatedAt: string;
  author: string;
  calculationTitle?: string;
  calculationCaption?: string;
  calculationRows?: readonly GuideCalculationRow[];
  tutorialSteps: readonly GuideTutorialStep[];
  faqs: readonly GuideFaqItem[];
};

export const GUIDES_TRUST_META = {
  author: '미리온돈 팀',
  updatedAt: '2026-12-17',
  contactEmail: 'miriondon.support@gmail.com'
} as const;

export const GUIDE_ARTICLES: readonly GuideArticle[] = [
  {
    slug: 'card-budget',
    badge: '신용카드 · 카드값 관리',
    shortTitle: '신용카드를 체크카드처럼 쓰기',
    title: '신용카드 혜택은 챙기면서 체크카드처럼 쓰는 법',
    summary: '할인이나 적립을 받을 수 있는 신용카드로 결제하고, 쓴 만큼 바로 결제 계좌에 옮겨 두세요. 이미 쓴 돈을 다시 쓰는 일을 막을 수 있어요.',
    tldr: '할인이나 적립 혜택이 있는 신용카드로 결제하세요. 쓴 만큼 바로 결제 계좌에 옮겨 두면 생활비 통장에서도 그만큼 줄어들어요.',
    updatedAt: GUIDES_TRUST_META.updatedAt,
    author: GUIDES_TRUST_META.author,
    calculationTitle: '이번 달 카드값 8만원 중 얼마를 더 옮겨야 할까요?',
    calculationCaption: '주유비 3만원은 이미 옮겼어요. 남은 두 건인 장보기 32,000원과 저녁 식사 18,000원만 더해 5만원을 옮기세요.',
    calculationRows: [
      { label: '이번 달 전체 카드값 · 3건', amount: '80,000원' },
      { label: '이미 옮긴 금액 · 1건', amount: '30,000원', operator: '−' },
      { label: '더 옮길 금액 · 2건', amount: '50,000원', operator: '=' }
    ],
    tutorialSteps: [
      { step: '01', menuPath: '가계부 설정 › 자산 · 카드', title: '카드값을 따로 둘 계좌 정하기', description: '생활비 통장을 송금 계좌로, 카드값이 빠져나가는 통장을 결제 계좌로 지정하세요.' },
      {
        step: '02',
        menuPath: '지출 내역 › 지출 추가',
        title: '카드로 쓴 돈 기록하기',
        description: '주유비 3만원은 앞서 기록하고 결제 계좌로 옮겨 뒀어요. 오늘 같은 카드로 쓴 장보기 32,000원과 저녁 식사 18,000원을 각각 입력하세요.'
      },
      {
        step: '03',
        menuPath: '지출 내역 › 납부 관리 › 납부 준비 필요',
        title: '옮길 금액 확인',
        description: '‘납부 대기’인 주유비는 빼고, ‘납부 준비 필요’에 있는 장보기와 저녁 식사만 선택하세요. 두 건의 합계가 5만원이에요.'
      },
      {
        step: '04',
        menuPath: '지출 내역 › 납부 관리',
        title: '송금 후 납부 대기로 변경',
        description: '은행 앱에서 생활비 통장의 5만원을 결제 계좌로 옮기세요. 미리온돈으로 돌아와 두 건을 선택하고 ‘납부 대기로 변경’을 누르세요.'
      }
    ],
    faqs: [
      {
        question: '돈을 미리 옮겨도 신용카드 혜택을 받을 수 있나요?',
        answer: '결제 계좌에 돈을 옮겨 두면 카드값이 결제일에 빠져나가요. 할인과 적립은 사용한 카드의 실적과 가맹점 조건에 따라 달라지니 카드 상세에서 확인하세요.'
      },
      {
        question: '생활비와 카드값이 같은 통장에서 나가면 어떻게 하나요?',
        answer: '같은 계좌라면 송금할 필요가 없어요. 카드 지출은 기본적으로 ‘납부 대기’로 표시돼요. 결제일까지 카드값을 남겨 두세요.'
      },

      {
        question: '카드값이 나갈 계좌에 돈이 충분한지 어디서 보나요?',
        answer: '월별 결산의 ‘계좌별 납부 예정 금액’에서 결제 계좌의 잔액과 부족한 금액을 확인하세요. 부족하면 결제일 전에 은행 앱에서 해당 계좌로 옮겨 두세요.'
      },
      {
        question: '카드값은 언제 지출로 기록하나요?',
        answer: '일시불로 결제한 날에 지출을 기록합니다. 결제일에 통장에서 카드값이 빠져나가면 기존 거래의 납부 상태만 바꿉니다. 새 지출로 또 기록하면 같은 금액이 두 번 빠집니다.'
      },
      {
        question: '예정 지출은 어떻게 반영하나요?',
        answer: '이번 달에 낼 고정 지출과 할부 회차 금액을 전체 지출에 포함합니다. 통신비가 예상과 다르게 청구되면 예정 내역의 금액을 실제 청구액으로 수정합니다.'
      },
      {
        question: '카드값을 자동으로 불러오거나 송금해 주나요?',
        answer: '카드 사용 내역은 직접 입력하거나 이용내역 파일로 등록합니다. 결제 계좌로 옮길 금액을 확인한 뒤 실제 송금은 은행 앱에서 진행하세요.'
      },

      {
        question: '체크카드나 현금 지출도 함께 관리할 수 있나요?',
        answer: '네. 체크카드·계좌이체·현금 지출도 전체 지출에 포함합니다. 계좌 잔액에 반영할 때는 이미 잔액에 포함된 거래인지 먼저 확인하세요.'
      },
      {
        question: '월 중간에 시작하면 이전 달 카드값과 섞이지 않나요?',
        answer: '시작 월의 이월금과 예산을 먼저 확인하세요. 지난달에 이미 지출로 기록한 카드값은 이번 달 결제일에 새 지출로 더하지 않습니다.'
      }
    ]
  },
  {
    slug: 'installments',
    badge: '신용카드 할부',
    shortTitle: '카드 할부 관리',
    title: '신용카드 할부금은 매달 얼마씩, 언제까지 내야 할까요?',
    summary: '노트북을 3개월 할부로 샀다면 이번 달에 낼 금액과 마지막 납부월을 확인하고, 미리 갚은 돈도 기록해 보세요.',
    tldr: '60만원을 3개월 무이자로 결제했다면 매달 20만원씩 내요. 한 번 냈다면 두 번 더 내면 끝이에요.',
    updatedAt: GUIDES_TRUST_META.updatedAt,
    author: GUIDES_TRUST_META.author,
    calculationTitle: '첫 달에 20만원을 냈다면?',
    calculationCaption: '1월에 처음 납부했다면 2월과 3월에 각각 20만원씩 남아요.',
    calculationRows: [
      { label: '노트북 가격', amount: '600,000원' },
      { label: '1월에 낸 금액', amount: '200,000원', operator: '−' },
      { label: '남은 할부금', amount: '400,000원', operator: '=' }
    ],
    tutorialSteps: [
      {
        step: '01',
        menuPath: '지출 내역 › 지출 추가',
        title: '할부로 산 물건 기록하기',
        description: '노트북 가격 60만원을 입력하고 ‘할부’에서 무이자 3개월을 선택하세요. 처음부터 기록한다면 이번 회차는 1회로 두세요.'
      },
      { step: '02', menuPath: '지출 내역 › 할부 현황', title: '이번 달에 낼 금액 보기', description: '2월에 청구될 노트북 할부금은 20만원이에요. 카드 명세서의 이번 회차 금액과 비교해 보세요.' },
      {
        step: '03',
        menuPath: '지출 내역 › 할부 현황',
        title: '마지막으로 내는 달 확인하기',
        description: '남은 회차를 펼쳐 마지막 달을 확인하세요. 3월에 마지막 20만원을 내면 4월부터는 이 할부금이 나가지 않아요.'
      },
      { step: '04', menuPath: '할부 현황 › 선결제', title: '미리 갚았다면 기록하기', description: '카드사에 먼저 갚은 금액이 있다면 ‘선결제’에서 실제로 갚은 원금과 수수료, 날짜를 입력하세요.' }
    ],
    faqs: [
      { question: '할부금을 매달 새로 입력해야 하나요?', answer: '처음에 전체 결제 금액과 할부 개월 수를 입력하면 회차별로 나뉘어요. 같은 할부금을 매달 다시 입력하면 지출이 중복돼요.' },
      { question: '이미 한 번 낸 할부도 기록할 수 있나요?', answer: '3개월 중 두 번째 청구부터 기록한다면 전체 결제 금액과 3개월을 입력하고 이번 회차를 2회로 선택하세요.' },
      { question: '이자나 수수료가 있으면 어떻게 하나요?', answer: '‘유이자 · 부분 무이자’를 선택하고 카드 명세서에서 이번 회차 원금과 이자·수수료를 확인해 따로 입력하세요.' },
      { question: '선결제를 누르면 카드사에 돈이 보내지나요?', answer: '실제 상환은 카드사에서 진행하세요. 미리온돈에서는 전액이나 일부를 미리 갚은 내역을 기록할 수 있어요.' }
    ]
  },
  {
    slug: 'fixed-expenses',
    badge: '고정 지출',
    shortTitle: '고정 지출 관리',
    title: '매달 반복되는 고정 지출을 가계부에 미리 반영하는 방법',
    summary: '월세와 통신비를 한 번 등록해 두고, 아직 빠져나가지 않은 돈까지 뺀 남은 생활비를 확인하세요.',
    tldr: '월세가 빠져나가기 전에도 이번 달에 얼마를 쓸 수 있는지 알 수 있어요.',
    updatedAt: GUIDES_TRUST_META.updatedAt,
    author: GUIDES_TRUST_META.author,
    calculationTitle: '이번 달 예산 150만원 중 얼마를 쓸 수 있을까요?',
    calculationCaption: '월세 42만원과 통신비 5만원을 미리 뺐어요. 전월 이월금과 다른 지출은 없는 예시예요.',
    calculationRows: [
      { label: '이번 달 예산', amount: '1,500,000원' },
      { label: '예정된 고정 지출', amount: '470,000원', operator: '−' },
      { label: '남은 생활비', amount: '1,030,000원', operator: '=' }
    ],
    tutorialSteps: [
      {
        step: '01',
        menuPath: '가계부 설정 › 고정 수입 · 지출',
        title: '매달 나가는 돈 등록하기',
        description: '월세와 통신비를 각각 등록하세요. 금액과 매달 나가는 날짜, 결제 수단, 처음 반영할 달을 정해 주세요.'
      },
      {
        step: '02',
        menuPath: '지출 내역 › 고정 지출',
        title: '다음 달에 잘 들어갔는지 보기',
        description: '적용 시작월부터 새로 만든 장부에 월세와 통신비가 예정 지출로 들어가요. 두 항목이 보이면 다시 입력할 필요가 없어요.'
      },
      {
        step: '03',
        menuPath: '월별 결산 › 남은 생활비',
        title: '지금 쓸 수 있는 돈 확인하기',
        description: '전체 지출에는 예정된 월세와 통신비도 포함돼요. 남은 생활비 103만원에서 두 금액을 또 빼지 마세요.'
      },
      {
        step: '04',
        menuPath: '지출 내역 › 고정 지출',
        title: '이번 달 청구액만 고치기',
        description: '통신비가 5만 5천원으로 나왔다면 이번 달 내역을 열어 금액을 고치세요. 남은 생활비는 5천원 줄어든 102만 5천원이에요.'
      }
    ],
    faqs: [
      { question: '남은 생활비는 어떻게 계산하나요?', answer: '전월 이월금과 이번 달 예산을 더한 뒤 전체 지출을 빼요. 전체 지출에는 이미 쓴 돈과 앞으로 낼 예정 지출이 모두 포함돼요.' },

      {
        question: '이미 만든 이번 달 장부에도 자동으로 추가되나요?',
        answer: '새로 만드는 달부터 자동으로 들어가요. 이번 달 지출 내역에 없다면 고정 지출 목록에서 빠진 항목을 선택해 이번 달에 추가하세요.'
      },
      {
        question: '앞으로도 월세가 바뀐 금액으로 나가면 어떻게 하나요?',
        answer: '가계부 설정의 고정 수입 · 지출에서 월세 금액을 바꾸세요. 이미 만들어 둔 달은 해당 월의 지출 내역도 따로 고쳐 주세요.'
      },
      { question: '고정 지출을 등록하면 자동이체도 신청되나요?', answer: '가계부에 예정 지출만 기록돼요. 자동이체 신청이나 해지는 은행이나 해당 서비스에서 진행하세요.' }
    ]
  },
  {
    slug: 'card-performance',
    badge: '카드 실적',
    shortTitle: '카드 실적 관리',
    title: '신용카드 전월 실적 계산법과 실적 제외 항목 확인 방법',
    summary: '다음 달 카드 혜택을 받으려면 얼마가 더 필요할까요? 이미 쓴 금액과 곧 결제될 통신비를 함께 확인해 보세요.',
    tldr: '다음 달 혜택까지 얼마가 부족한지 확인하세요. 곧 결제될 통신비도 실적에 포함되는지 먼저 살펴보세요.',
    updatedAt: GUIDES_TRUST_META.updatedAt,
    author: GUIDES_TRUST_META.author,
    calculationTitle: '1월 혜택을 받으려면 12월에 얼마가 더 필요할까요?',
    calculationCaption: '지금은 8만 5천원이 부족해요. 12월 안에 통신비 5만 5천원이 결제되고 실적으로 인정되면 3만원이 부족해요.',
    calculationRows: [
      { label: '목표 실적', amount: '300,000원' },
      { label: '인정 실적', amount: '215,000원', operator: '−' },
      { label: '결제 예정 통신비', amount: '55,000원', operator: '−' },
      { label: '더 필요한 금액', amount: '30,000원', operator: '=' }
    ],
    tutorialSteps: [
      {
        step: '01',
        menuPath: '가계부 설정 › 자산 · 카드',
        title: '혜택을 받을 카드 고르기',
        description: '사용 중인 카드를 열고, 원하는 혜택을 받으려면 얼마를 써야 하는지 확인하세요. 예시 카드의 첫 기준은 30만원이에요.'
      },
      {
        step: '02',
        menuPath: '카드 상세 › 실적 조건',
        title: '언제 쓴 돈이 포함되는지 보기',
        description: '‘전월 1일~말일’이라면 1월 혜택은 12월에 쓴 금액으로 결정돼요. 카드값이 빠져나가는 날짜와 구분하세요.'
      },
      {
        step: '03',
        menuPath: '카드 상세 › 실적 조건',
        title: '통신비도 실적에 들어가는지 확인하기',
        description: '카드의 실적 제외 조건을 살펴보세요. 통신비가 제외된다면 결제 예정인 5만 5천원은 빼고 계산하세요.'
      },
      {
        step: '04',
        menuPath: '월별 결산 › 카드 현황',
        title: '목표까지 남은 금액 확인하기',
        description: '예상 실적 27만원에는 통신비가 이미 들어 있어요. 30만원까지 남은 3만원을 확인하고, 월말에 실제 인정 금액을 카드사 앱에서 확인하세요.'
      }
    ],
    faqs: [
      {
        question: '어느 달에 쓴 금액을 더하나요?',
        answer: '전월 1일부터 말일까지가 기준이라면 1월 혜택에는 직전 12월 이용액을 씁니다. 여러 달의 합계나 월평균이 기준인 상품은 상품설명서에 적힌 기간을 따릅니다.'
      },
      {
        question: '카드 사용액과 인정 실적은 왜 다른가요?',
        answer:
          '상품설명서의 실적 제외 항목에서 세금, 상품권, 무이자 할부 등이 해당하는지 확인하세요. 할인받은 거래의 인정 방식도 상품마다 다릅니다. 아직 결제되지 않은 금액은 예상 실적으로만 구분합니다.'
      },
      {
        question: '카드사 앱의 실적과 왜 다른가요?',
        answer: '미리온돈은 가계부에 입력한 거래를 기준으로 계산합니다. 빠진 거래와 실적 제외 조건을 확인하고 최종 혜택 적용 여부는 카드사에서 확인하세요.'
      },

      {
        question: '한 카드에 전월 실적과 연간 실적이 같이 있어도 등록할 수 있나요?',
        answer: '네. 카드 상품을 직접 등록할 때 “실적 기준 추가”로 기간과 금액을 각각 설정할 수 있습니다. 검색해 등록한 상품은 카드 상세에서 조건을 확인하세요.'
      },
      {
        question: '예정 지출은 실적 계산에서 어떻게 반영되나요?',
        answer: '실적에 포함되는 예정 지출은 달성 예상액에 더합니다. 결제가 다음 달로 넘어가거나 실적 제외 대상이면 이번 달 인정액에서 빼고 다시 계산하세요.'
      }
    ]
  },
  {
    slug: 'shared-ledger',
    badge: '공동 가계부',
    shortTitle: '부부·가족 공동 가계부',
    title: '부부·가족이 함께 쓰는 공동 가계부 만들기',
    summary: '각자 다른 카드로 쓴 생활비를 한곳에 모아 보고, 가족별 지출도 따로 확인하세요.',
    tldr: '각자 쓴 돈을 같은 가계부에 기록하세요. 이번 달에 둘이 얼마를 썼는지 따로 더할 필요가 없어요.',
    updatedAt: GUIDES_TRUST_META.updatedAt,
    author: GUIDES_TRUST_META.author,
    calculationTitle: '이번 달 우리 집 생활비는 얼마일까요?',
    calculationCaption: '월별 결산에서 전체를 선택하면 두 사람의 합계를, 한 사람을 선택하면 그 사람의 지출을 볼 수 있어요.',
    calculationRows: [
      { label: '민지 · 장보기', amount: '80,000원' },
      { label: '준호 · 외식', amount: '40,000원', operator: '+' },
      { label: '함께 쓴 생활비', amount: '120,000원', operator: '=' }
    ],
    tutorialSteps: [
      { step: '01', menuPath: '시작 설정 › 기본 정보', title: '함께 쓸 가계부 정하기', description: '가계부 이름을 정하고 생활비 계좌를 등록하세요. 이미 쓰던 가계부에 가족을 초대해도 돼요.' },
      {
        step: '02',
        menuPath: '가계부 설정 › 가계부 관리',
        title: '가족 초대하기',
        description: '함께 기록할 가족에게 이메일로 초대장을 보내세요. 가족이 메일의 링크에서 초대를 수락하면 같은 가계부를 쓸 수 있어요.'
      },
      {
        step: '03',
        menuPath: '가계부 설정 › 자산 · 카드',
        title: '각자 쓰는 계좌와 카드 등록하기',
        description: '각자 사용하는 계좌와 카드를 등록하고, 카드마다 카드값이 빠져나갈 계좌를 연결하세요.'
      },
      {
        step: '04',
        menuPath: '월별 결산 › 구성원',
        title: '가족별 지출과 합계 보기',
        description: '각자 지출을 기록한 뒤 구성원을 바꿔 보세요. 민지의 장보기 8만원과 준호의 외식비 4만원을 전체로 보면 12만원이에요.'
      }
    ],
    faqs: [
      { question: '혼자 쓰던 가계부를 새로 만들어야 하나요?', answer: '쓰던 가계부에서 가족을 초대하세요. 기존 기록을 옮기지 않고 그대로 이어 쓸 수 있어요.' },
      { question: '가족을 초대할 수 없어요. 무엇을 확인하면 되나요?', answer: '가계부 소유자나 관리자인지, 이용 중인 플랜에 참여할 자리가 남아 있는지 확인하세요. 혼자 무료로 시작할 수 있으며, 함께 사용하려면 참여 인원에 맞는 플랜이나 이용권이 필요해요.' },
      { question: '초대 링크가 만료되면 어떻게 하나요?', answer: '초대 링크는 7일 동안 유효해요. 가계부 관리에서 다시 초대하고 가장 최근에 받은 메일의 링크를 열어 주세요.' },
      { question: '같이 산 물건은 둘 다 기록하나요?', answer: '한 번 결제했다면 한 사람만 기록하세요. 같은 장보기 내역을 둘 다 입력하면 지출이 두 번 잡혀요.' }
    ]
  },
  {
    slug: 'split-bill',
    badge: '모임 비용 · 1/N 정산',
    shortTitle: '모임 비용 1/N 정산',
    title: '친구들과 모임 비용을 나누는 1/N 정산 방법',
    summary: '내 카드로 모임 비용을 먼저 냈다면 친구마다 받을 돈을 적고, 아직 입금하지 않은 사람을 확인하세요.',
    tldr: '친구마다 돌려줄 돈이 달라도 괜찮아요. 한 사람씩 받을 금액을 적으면 내 몫만 생활비에 반영돼요.',
    updatedAt: GUIDES_TRUST_META.updatedAt,
    author: GUIDES_TRUST_META.author,
    calculationTitle: '네 명이 먹은 식사비 12만원을 내가 결제했다면?',
    calculationCaption: '카드 결제 계좌에는 12만원을 준비하세요. 내 지출에는 돌려받을 9만원을 뺀 3만원만 반영돼요.',
    calculationRows: [
      { label: '카드 결제 예정액', amount: '120,000원' },
      { label: '받을 돈 합계', amount: '90,000원', operator: '−' },
      { label: '내 지출', amount: '30,000원', operator: '=' }
    ],
    tutorialSteps: [
      { step: '01', menuPath: '지출 내역 › 지출 추가', title: '내가 결제한 총액 적기', description: '네 명의 저녁값을 내 카드로 냈다면 카드 영수증에 찍힌 12만원을 그대로 입력하세요.' },
      {
        step: '02',
        menuPath: '지출 추가 › 1/N 정산',
        title: '사람별로 받을 금액 적기',
        description: '‘회수 상대 추가’를 눌러 친구를 한 명씩 추가하세요. 각 친구의 ‘회수 대상 금액’에 그 친구에게 받을 돈을 입력하세요.'
      },
      {
        step: '03',
        menuPath: '지출 내역 › 1/N 정산 › 정산 대기',
        title: '아직 안 낸 사람 확인하기',
        description: '지출 상세에서 민지의 ‘회수한 금액’에 2만원, 준호에게는 4만원을 입력하세요. 이제 정산 대기에는 지수에게 받을 3만원만 남아요.'
      },
      {
        step: '04',
        menuPath: '지출 내역 › 1/N 정산',
        title: '마지막 입금 확인 후 정산 끝내기',
        description: '지수가 마지막 3만원을 보내면 식사비를 선택해 ‘회수 완료’를 누르고, 돈을 받은 계좌를 지정하세요.'
      }
    ],
    faqs: [
      {
        question: '친구가 일부만 보냈다면 어떻게 하나요?',
        answer: '지수에게 받을 3만원 중 1만원만 받았다면 ‘회수 대상 금액’은 3만원으로 두고 ‘회수한 금액’에 1만원을 입력하세요. 남은 2만원은 정산 대기에 표시돼요.'
      },
      {
        question: '정산 전에 카드 결제일이 오면 얼마를 준비하나요?',
        answer: '카드사에 낼 금액은 총 결제액입니다. 아직 받지 못한 돈은 계좌 잔액에 더하지 말고, 실제 입금된 금액만 확인해 남은 정산액을 줄입니다.'
      },
      { question: '지난 정산 내역은 어디서 확인하나요?', answer: '1/N 정산에서 거래일 기준으로 정산 대기는 전체 기간, 정산 완료는 최근 3개월까지 조회할 수 있습니다.' },
      { question: '상대에게 정산 요청이 전송되나요?', answer: '미리온돈은 받을 금액과 회수 내역을 기록합니다. 정산 요청이나 송금은 직접 진행하세요.' },

      {
        question: '혼자 쓰는 사용자도 1/N 정산(받을 돈) 기능을 쓸 수 있나요?',
        answer: '네. 가족 초대 여부와 무관하게 개인 가계부에서도 친구·동료에게 대신 결제하고 받을 돈을 분리해 관리할 수 있습니다.'
      },
      {
        question: '받을 돈을 입금받으면 수입 통계가 부풀려지지 않나요?',
        answer: '돌려받은 돈은 새 수입으로 적지 말고 기존 지출에서 회수한 금액으로 기록하세요. 그래야 수입에 중복으로 잡히지 않아요.'
      }
    ]
  },
  {
    slug: 'ai-assistant',
    badge: 'AI 비서 꿀이',
    shortTitle: 'AI 비서 꿀이 활용',
    title: 'AI 비서 꿀이와 대화로 가계부 쓰는 방법',
    summary: '“이번 달에 얼마 썼어?”라고 물어보세요. 빠뜨린 점심값을 적어 달라고 하거나 가계부 쓰는 법도 물어볼 수 있어요.',
    tldr: '궁금한 게 있거나 기록할 일이 생기면 평소 말투로 얘기해 보세요. 어디서 시작할지 몰라도 괜찮아요.',
    updatedAt: GUIDES_TRUST_META.updatedAt,
    author: GUIDES_TRUST_META.author,
    tutorialSteps: [
      {
        step: '01',
        menuPath: '지출 살펴보기',
        title: '이번 달에 얼마 썼어?',
        description: '가계부에 기록한 지출을 확인하고, 궁금한 항목을 이어서 물어보세요.',
        dialogue: { request: '이번 달에 얼마 썼어? 식비도 따로 알려 줘.', reply: '이번 달 지출은 48만원이에요. 그중 식비는 15만원이에요.' }
      },
      {
        step: '02',
        menuPath: '대화로 기록하기',
        title: '오늘 점심값도 적어 줘',
        description: '기억나는 대로 말해 주세요. 꿀이가 정리한 내역에서 금액과 카드를 확인하고 저장하면 돼요.',
        dialogue: { request: '아, 오늘 온돈식당에서 신한카드로 쓴 만원도 적어 줘.', reply: '온돈식당 10,000원을 식비로 정리했어요. 카드와 금액을 확인하고 저장해 주세요.' }
      },
      {
        step: '03',
        menuPath: '파일로 한 번에 정리하기',
        title: '이 파일에서 지출을 정리해 줘',
        description: '영수증이나 카드 이용내역 파일을 첨부하세요. 이미 적어 둔 거래는 빼고 필요한 항목만 저장하세요.',
        dialogue: { request: '이 카드 이용내역도 가계부에 정리해 줘.', reply: '파일에서 지출 3건을 찾았어요. 저장할 내역을 골라 주세요.' }
      },
      {
        step: '04',
        menuPath: '사용법 물어보기',
        title: '카드값은 어디서 확인해?',
        description: '메뉴 이름을 몰라도 하고 싶은 일을 말하면 꿀이가 어디서 어떻게 하는지 알려줘요.',
        dialogue: { request: '카드값 낼 돈은 어디서 봐?', reply: '지출 내역에서 납부 관리를 열어 보세요. ‘납부 준비 필요’에서 결제 계좌로 옮길 금액을 확인할 수 있어요.' }
      }
    ],
    faqs: [
      { question: '정해진 문장으로 입력해야 하나요?', answer: '평소처럼 말해도 돼요. “오늘 점심 온돈식당에서 만원 썼어. 신한카드로 냈어”처럼 기억나는 내용을 한 문장에 담아 보세요.' },
      {
        question: '다음 달 가계부도 만들어 달라고 할 수 있나요?',
        answer: '소유자나 관리자라면 “다음 달 장부 만들어 줘”라고 해 보세요. 미리보기에서 예산과 예정 거래를 확인한 뒤 장부 생성을 누르세요.'
      },
      {
        question: '영수증 사진은 어떻게 준비하나요?',
        answer: '거래일, 상호명, 최종 결제액이 잘리지 않게 촬영하세요. 할인 전 금액과 실제 결제액이 함께 적혀 있다면 초안에서 어느 금액을 읽었는지 확인합니다.'
      },
      {
        question: '같은 거래를 두 번 입력하지 않으려면?',
        answer: '영수증과 카드 파일에 같은 거래가 있을 수 있습니다. 날짜·사용처·금액이 같은 항목을 기존 가계부와 비교하고 이미 등록한 거래는 저장 대상에서 빼세요.'
      },
      {
        question: '은행이나 카드사에서 거래 내역을 자동으로 가져오나요?',
        answer: '직접 입력한 문장이나 첨부한 자료를 바탕으로 초안을 만듭니다. 사진이 흐리거나 문서 양식이 낯설면 날짜나 금액이 잘못 읽힐 수 있으니 원본과 비교하세요.'
      },

      {
        question: 'AI 비서가 내 가계부 데이터를 마음대로 수정하거나 삭제하나요?',
        answer: '아니요. AI 비서 꿀이는 대화나 파일에서 정리한 초안을 검토 화면에 먼저 제시하며, 사용자가 내용을 확인하고 저장을 눌러야 실제 가계부에 반영됩니다.'
      },
      {
        question: '업로드한 영수증이나 급여명세서 파일은 계속 서버에 남나요?',
        answer: '업로드한 원본 파일은 AI 정리 작업 처리와 확인에 필요한 동안만 최소한으로 사용하며, 상세 처리 기준은 개인정보 처리방침에서 확인할 수 있습니다.'
      }
    ]
  },
  {
    slug: 'no-bank-link-budget',
    badge: '가계부 선택 기준',
    shortTitle: '비연동 가계부 비교',
    title: '계좌 연동 없는 웹 가계부, 자동 연동형과 무엇이 다를까?',
    summary: '공동인증서나 계좌 비밀번호를 맡기지 않고도 카드값·할부·고정지출을 선차감해 남은 생활비를 관리하는 방식과 자동 연동형 가계부의 차이를 정리했습니다.',
    tldr: '자동 연동형 가계부는 금융 정보를 연결해 거래를 가져오는 방식이며, 연결 방법과 지출 반영 시점은 서비스마다 다릅니다. 미리온돈은 계좌 자동 스크래핑 없이 대화·영수증·카드사 이용내역 파일로 입력하고, 결제일 전부터 카드값을 미리 뺀 남은 생활비를 보여주는 데 집중합니다.',
    updatedAt: GUIDES_TRUST_META.updatedAt,
    author: GUIDES_TRUST_META.author,
    calculationTitle: '방식 비교: 자동 연동형 가계부 vs 비연동·선차감형(미리온돈)',
    calculationCaption: '어떤 방식이 더 좋은지가 아니라, 본인의 관리 성향과 보안 기준에 맞는 선택 기준입니다.',
    calculationRows: [
      { label: '은행·카드 계정 연동 (공동인증서·스크래핑)', amount: '미리온돈 불필요' },
      { label: '카드 지출 반영 시점', amount: '결제일 전 즉시 선차감' },
      { label: '입력 수단', amount: '직접 입력 · 파일 첨부 · AI 대화' },
      { label: '실시간 자동 수집 필요 시', amount: '자동 연동형 앱이 유리' }
    ],
    tutorialSteps: [
      {
        step: '01',
        menuPath: '선택 기준 › 이런 분께 맞아요',
        title: '계좌 연동 없이 카드값을 미리 빼고 싶을 때',
        description: '은행 비밀번호·공동인증서 연결이 부담스럽거나, 신용카드를 체크카드처럼 쓰고 싶은 사용자에게 적합합니다.'
      },
      {
        step: '02',
        menuPath: '선택 기준 › 한계 확인',
        title: '실시간 자동 수집은 지원하지 않아요',
        description: '결제 문자를 자동으로 읽거나 은행에 직접 접속하지 않습니다. 대신 영수증·카드사 이용내역 파일 업로드와 AI 비서 꿀이 대화로 입력 부담을 줄입니다.'
      },
      {
        step: '03',
        menuPath: '온보딩 › 1분 시작',
        title: '생활비 계좌 1개만 입력해 무료로 시작',
        description: '처음부터 모든 자산과 카드를 넣지 않고 생활비 계좌 1개와 현재 잔액만으로 혼자 무료로 시작할 수 있습니다.'
      },
      {
        step: '04',
        menuPath: '가계부 설정 › 확장',
        title: '필요할 때 카드·실적·가족 가계부까지 확장',
        description: '사용이 익숙해지면 카드 실적, 할부·고정지출, 1/N 정산(받을 돈), 가족·부부 공동 가계부로 단계적으로 넓힐 수 있습니다.'
      }
    ],
    faqs: [
      {
        question: '은행·카드 자동 연동 없이 가계부를 꾸준히 쓸 수 있나요?',
        answer: '매번 손으로 다 입력하지 않아도 됩니다. 카드사 이용내역 파일(CSV·엑셀)이나 영수증·급여명세서를 AI 비서 꿀이에 올리면 여러 건을 한 번에 정리해 주고, 확인 후 저장할 수 있습니다.'
      },
      {
        question: '미리온돈은 어떤 사람에게 맞지 않나요?',
        answer:
          '아무것도 입력하지 않고 은행·카드 승인 내역이 100% 실시간으로 자동 수집되기를 원하거나, 앱 안에서 직접 계좌 이체·송금까지 처리하고 싶은 경우에는 자동 연동형 자산관리 앱이 더 적합합니다.'
      },
      {
        question: 'PC와 모바일 웹 어디서나 쓸 수 있나요?',
        answer: '네. 별도 설치 없이 PC와 모바일 웹 브라우저에서 동일한 가계부를 실시간으로 관리할 수 있으며, 혼자 쓰는 기본 가계부는 무료로 시작할 수 있습니다.'
      }
    ]
  }
];

export const getGuideArticleBySlug = (slug: string) => GUIDE_ARTICLES.find((article) => article.slug === slug);
