import { FaqAccordion } from '@repo/ui-composition';
import Link from 'next/link';

import { HOME_FAQ_ITEMS } from '../model/home-faq';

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
        items={HOME_FAQ_ITEMS.map((item) => ({
          question: item.question,
          answer: item.link ? (
            <>
              {item.answer}
              {item.link.href.startsWith('#') ? (
                <a className="block w-fit pt-3 font-bold text-primary underline underline-offset-4" href={item.link.href}>
                  {item.link.label}
                </a>
              ) : (
                <Link className="block w-fit pt-3 font-bold text-primary underline underline-offset-4" href={item.link.href}>
                  {item.link.label}
                </Link>
              )}
            </>
          ) : (
            item.answer
          )
        }))}
      />
    </section>
  </>
);
