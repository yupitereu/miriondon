import { LandingFinanceCalculatorSimulator } from './LandingFinanceCalculatorSimulator';
import { LandingFundingSimulator } from './LandingFundingSimulator';
import { LandingAccountBalanceSimulator, LandingCardBenefitSimulator, LandingCardPerformanceSimulator, LandingCardSearchSimulator, LandingInstallmentSimulator } from './LandingSimulators';
import { LandingSplitBillSimulator } from './LandingSplitBillSimulator';
import { LandingStory } from './LandingStory';

export const LandingFunds = () => (
  <div id="features" className="scroll-mt-16">
    <LandingStory
      id="funds"
      tone="lavender"
      eyebrow="생활비 통장과 결제 통장"
      title={
        <>
          통장은 나눴는데, 카드값은
          <br />
          얼마를 더 옮겨야 하죠?
        </>
      }
      example={<LandingFundingSimulator />}
    >
      <p>
        미리온돈은 <strong>이미 옮겨 둔 돈을 빼고 더 필요한 금액</strong>을 보여줘요. 카드사별 이용기간과 공휴일을 반영한 출금 예정일도 확인할 수 있어요.
        <span className="block text-balance">카드값 20만 원 중 8만 원을 이미 결제 통장으로 보냈다면, 이제 12만 원만 더 보내면 돼요.</span>
      </p>
      <p>통장 사이에 돈을 옮기는 건 새 지출이 아니니까, 쓸 수 있는 생활비는 그대로 40만 원이에요.</p>
    </LandingStory>
    <LandingStory
      reverse
      id="cashCheck"
      tone="mint"
      eyebrow="출금 전 계좌별 잔액 확인"
      title={
        <>
          카드값 다 옮겨 둔 줄 알았는데,
          <br />한 건을 깜빡했네요.
        </>
      }
      example={<LandingAccountBalanceSimulator />}
    >
      <p>카드로 쓴 20만 원은 결제 통장에 옮겨 뒀어요. 그 뒤에 마트에서 쓴 6만 원은 가계부에만 적고, 돈 옮기는 걸 깜빡했어요.</p>
      <p>
        결제일에 빠져나갈 카드값은 26만 원인데 통장엔 20만 원뿐이에요. 미리온돈에서 가계부에 기록한 잔액과 출금 예정액을 비교하면 <strong>결제일 전에 부족한 돈을 확인할 수 있어요.</strong>
      </p>
    </LandingStory>
  </div>
);

export const LandingFeatures = () => (
  <div id="settlement" className="scroll-mt-16">
    <LandingStory
      id="split"
      tone="plain"
      eyebrow="더치페이 · 대신 결제한 돈 정산"
      title={
        <>
          친구들 밥값까지 냈더니
          <br />내 식비가 12만 원?
        </>
      }
      example={<LandingSplitBillSimulator />}
    >
      <p>
        여섯 명이 먹은 저녁값 12만 원을 내 카드로 결제했어요.
        <span className="block text-balance">
          내가 먹은 건 2만 원인데 12만 원을 전부 식비로 적고 돌려받은 10만 원을 수입으로 적으면, <strong>한 달 결산에선 쓴 돈도 번 돈도 10만 원씩 부풀어 올라요.</strong>
        </span>
      </p>
      <p>
        미리온돈에선 카드 결제액 12만 원을 그대로 적고, 각자 주문한 만큼 ‘받을 돈’을 친구별로 다르게 등록할 수 있어요.
        <strong className="block">내 식비에는 2만 원만 잡혀요.</strong>
      </p>
      <p>
        친구가 돈을 보내면 그 친구만 ‘회수 완료’로 표시하세요.
        <strong className="block text-balance">대신 내 준 돈을 돌려받은 거라 수입에는 잡히지 않아요.</strong>
      </p>
    </LandingStory>
    <div className="py-6 lg:py-10 bg-positive-tint/35 dark:bg-positive-tint/60">
      <LandingStory
        grouped
        id="cards"
        tone="clear"
        eyebrow="AI로 카드 검색"
        title={
          <>
            내 카드 혜택이 뭐였더라?
            <br />
            약관부터 찾고 계세요?
          </>
        }
        example={
          <div className="space-y-4">
            <LandingCardSearchSimulator />
            <a href="#performance" className="inline-block font-bold text-primary">
              이번 달 실적 확인해 보기 ↓
            </a>
          </div>
        }
      >
        <p>얼마를 써야 할인이 되는지, 어디서 포인트가 쌓이는지 AI가 찾아서 채워 줘요. 내 카드와 조건이 맞는지 확인하고 등록하세요.</p>
        <p>
          <b>카드 상품은 AI로 찾아도 무료예요.</b>
          <span className="block text-balance">꿀이 크레딧도 차감되지 않아요.</span>
        </p>
        <small>카드 등록 화면에서 상품명을 검색한 뒤 목록에 내 카드가 없으면 ‘AI로 더 찾기’를 누르세요.</small>
      </LandingStory>
      <LandingStory
        reverse
        grouped
        id="performance"
        tone="clear"
        eyebrow="예정 지출까지 반영한 신용카드 실적"
        title={
          <>
            이번 달 통신비까지 나가면
            <br />
            카드 실적 얼마나 남지?
          </>
        }
        example={<LandingCardPerformanceSimulator />}
      >
        <p>
          지금까지 실적은 21만 5천 원이지만, 며칠 뒤 이 카드로 통신비 5만 5천 원이 나갈 예정이라면요?
          <span className="block text-balance">
            미리온돈은 예정 지출 중 실적에 포함되는 금액까지 더해 <b>3만 원만 더 채우면 된다고 미리 알려줘요.</b>
          </span>
        </p>
        <p>
          단순 카드 사용액이 아니라 <strong>실제 인정 실적만 계산해요.</strong>
          <span className="block text-balance">
            거래별로 실적 포함·제외와 할인·할부 인정 기준을 직접 고르고, 전월 실적·최근 3개월 평균·분기·연간 실적까지 확인할 수 있어요.
          </span>
        </p>
      </LandingStory>
      <LandingStory
        grouped
        id="benefits"
        tone="clear"
        eyebrow="이번 달 받은 할인과 적립"
        title={
          <>
            이 카드로 이번 달에
            <br />
            얼마나 돌려받았지?
          </>
        }
        example={<LandingCardBenefitSimulator />}
      >
        <p>
          배달·쇼핑몰·카페처럼 영역마다 월 할인 한도가 따로 있는데, <strong>이번 달에 얼마나 더 할인받을 수 있는지</strong> 알려면 해당 가맹점 결제만 일일이 찾아 더해 봐야 하죠.
        </p>
        <p>
          지출을 적을 때 할인 금액과 적립 포인트를 함께 남겨 두세요.
          <span className="block text-balance">
            월별 결산에서 카드마다 <strong>같은 거래처끼리 할인과 적립을 합산해</strong> 보여 주니, 남은 할인 한도까지 바로 가늠할 수 있어요.
          </span>
        </p>
      </LandingStory>
    </div>
    <div className="py-6 lg:py-10 bg-primary-tint/35 dark:bg-primary-tint/55">
      <LandingStory
        grouped
        id="installments"
        tone="clear"
        eyebrow="신용카드 할부금 관리"
        title={
          <>
            할부로 산 게 여러 개인데,
            <br />
            다음 달엔 얼마 나가지?
          </>
        }
        example={<LandingInstallmentSimulator />}
      >
        <p>노트북에 청소기, 운동화까지. 할부가 하나둘 늘어나면 어떤 게 언제 끝나는지 헷갈리죠.</p>
        <p>
          <strong>매달 어떤 할부가 얼마씩 나가는지</strong> 한눈에 비교해 보세요.
          <span className="block text-balance">이번 달부터 마지막 납부까지 남은 할부금도 모두 더해 보여드려요.</span>
        </p>
        <p>
          할부금을 미리 갚을 계획이라면 <strong>선결제 후 매달 얼마씩 나갈지도 미리 계산해 볼 수 있어요.</strong>
        </p>
      </LandingStory>
    </div>
    <LandingStory
      reverse
      id="calc"
      tone="plain"
      eyebrow="플로팅 계산기 · 무료"
      title={
        <>
          “아까 그 금액이 얼마였지?”
          <br />
          계산기 앱과 번갈아 보고 있나요?
        </>
      }
      example={<LandingFinanceCalculatorSimulator />}
    >
      <p>여행 중 쓴 돈만 더해 보려는데 가계부와 계산기를 번갈아 열다 보면 어디까지 더했는지 헷갈리죠.</p>
      <p>
        미리온돈에서는 계산기를 화면에 띄워 놓고 필요한 금액만 눌러 더해요.
        <span className="block text-balance">
          <strong>메뉴를 옮겨도 계산이 이어지고</strong> 최근 계산 기록 20건도 다시 볼 수 있어요.
        </span>
      </p>
    </LandingStory>
  </div>
);
