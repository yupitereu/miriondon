import { FaqAccordion } from '@repo/ui-composition';
import Link from 'next/link';

import { LandingStory } from './LandingStory';
export const LandingTrustSections = () => (
  <>
    <LandingStory
      id="security"
      tone="mint"
      eyebrow="계좌 연동 없는 가계부 · 개인정보 보호"
      title={
        <>
          월급부터 어디서 뭘 샀는지까지,
          <br />다 적어도 괜찮을까요?
        </>
      }
      example={
        <div className="space-y-5 rounded-[24px] bg-white p-6 text-[17px] leading-relaxed break-keep shadow-lg shadow-primary/5 sm:p-9 dark:bg-card [&_small]:block [&_small]:text-sm [&_small]:text-muted-foreground">
          <h3 className="text-2xl font-bold tracking-tight">암호화해서 저장하는 정보</h3>
          <p>
            <b>개인정보</b> 이름, 이메일
          </p>
          <p>
            <b>금액</b> 수입과 지출, 잔액, 예산, 할인액
          </p>
          <p>
            <b>거래 내용</b> 사용처, 지급처, 메모
          </p>
          <p>
            <b>자산 정보</b> 계좌명, 카드명, 카드 끝 네 자리
          </p>
          <p>가계부마다 다른 암호화 키를 쓰고, 키를 보호하는 마스터 키는 별도로 관리해요.</p>
          <small>거래일, 반영월, 상태, 분류명은 내역 조회를 위해 개별 암호화 대상에서 제외해요.</small>
        </div>
      }
    >
      <p>은행이나 카드사에 로그인할 필요가 없어요. 비밀번호나 공동인증서도 요구하지 않아요.</p>
      <p>
        이름과 이메일은 물론, 월급이 얼마인지, 어디서 얼마를 썼는지, 어떤 메모를 남겼는지까지 <strong>항목마다 따로 암호화해 저장해요.</strong>
      </p>
    </LandingStory>
    <section className="mx-auto w-[min(1120px,90%)] scroll-mt-16 py-20 lg:py-[105px]" id="faq">
      <h2 className="mb-8 text-balance break-keep text-3xl font-extrabold tracking-tight sm:text-[42px]">시작 전에 궁금한 것들</h2>
      <FaqAccordion
        className="[&_button]:text-lg [&_button]:break-keep [&_button]:text-balance [&_p]:break-keep [&_p]:text-pretty [&_p]:text-base [&_p]:leading-relaxed"
        items={[
          {
            question: '미리온돈은 어떤 가계부인가요?',
            answer: (
              <>
                미리온돈은 은행이나 카드사를 연동하지 않고 쓰는 가계부예요. 카드값과 고정 지출을 미리 빼고 지금 쓸 수 있는 생활비와 결제 통장에 더 옮길 돈을 알려 줘요. 혼자 하는 돈 관리는 무료예요.
                AI 크레딧을 쓰면 꿀이에게 채팅으로 요청하거나 사진과 엑셀 파일을 보내 정리할 수도 있어요.
              </>
            )
          },
          {
            question: '계좌를 연결하지 않으면 어떻게 입력하나요?',
            answer: <>직접 적거나 카드 이용내역 캡처, 엑셀 파일, 영수증을 꿀이에게 올려 주세요. 날짜와 가게 이름, 금액을 확인하고 저장할 수 있어요. 은행에서 결제 내역을 자동으로 가져오지는 않아요.</>
          },
          {
            question: '꿀이가 내 통장에서 돈을 보내기도 하나요?',
            answer: (
              <>이체는 직접 은행 앱에서 해주세요. 미리온돈은 장부에 입력한 내용을 바탕으로 얼마를 준비할지 보여줘요. 이체를 마치고 장부에 옮겼다고 표시하면 다음에 준비할 금액을 구분할 수 있어요.</>
            )
          },
          {
            question: '올린 파일은 어떻게 처리되나요?',
            answer: (
              <>
                첨부한 자료는 꿀이가 거래를 읽는 데 사용해요. 여러 건을 불러올 때는 재시도를 위해 파일을 서버에 1시간 동안 보관해요. 카드번호와 이름 등 불필요한 정보는 가려주세요.
                <Link className="block w-fit pt-3 font-bold text-primary underline underline-offset-4" href="/privacy">
                  개인정보 처리방침 확인하기 ↗
                </Link>
              </>
            )
          },
          {
            question: '가족을 초대하면 누가 내 기록을 볼 수 있나요?',
            answer: (
              <>
                같은 가계부에서 공유한 내역은 함께 보는 구성원도 확인할 수 있어요. 민감한 내역은 입력 전에 공개 범위를 확인하세요.
                <Link href="/guides/shared-ledger" className="block w-fit pt-3 font-bold text-primary underline underline-offset-4">
                  공유 범위 알아보기 ↗
                </Link>
              </>
            )
          },
          {
            question: '어디까지 무료로 쓸 수 있나요?',
            answer: (
              <>
                혼자 쓰는 예산·결산, 카드 실적·할부 관리와 카드 상품 AI 검색은 계속 무료예요. 가족의 자산도 혼자 기록할 수 있어요. 두 명 이상이 각자 로그인해 함께 사용하려면 해당 플랜이 필요하고,
                꿀이를 사용할 때는 AI 크레딧이 차감돼요.
                <a className="block w-fit pt-3 font-bold text-primary underline underline-offset-4" href="#pricing">
                  현재 요금과 체험 혜택 보기 ↗
                </a>
              </>
            )
          },
          {
            question: '월 중간에 시작해도 되나요?',
            answer: '네. 생활비 통장이나 현금의 현재 잔액을 입력하고 시작하세요. 첫 달의 시작 이월금은 결산에서 직접 입력할 수 있어요. 카드와 고정 지출은 나중에 등록해도 돼요.'
          }
        ]}
      />
    </section>
  </>
);
