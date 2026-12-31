import { Gift } from 'lucide-react';

import { LandingStory } from './LandingStory';
export const LandingPricingSection = () => (
  <>
    <LandingStory
      id="pricing"
      tone="plain"
      eyebrow="혼자 쓰는 가계부 · 월 0원 · 광고 없음"
      title={
        <>
          유료 플랜이 없으면
          <br />
          기능이 많이 제한되나요?
        </>
      }
      example={
        <div className="space-y-5 rounded-[24px] bg-positive-tint/35 p-6 text-[17px] leading-relaxed break-keep shadow-lg shadow-primary/5 sm:p-9 dark:bg-card [&_small]:block [&_small]:text-sm [&_small]:text-muted-foreground">
          <h3 className="text-2xl font-bold tracking-tight">무료로 계속 쓸 수 있어요</h3>
          <p>
            <b>생활비와 자산</b>
            <span className="block text-balance">수입·지출 기록, 예산, 이월금, 결산, 가족별 자산 관리, 플로팅 계산기, 세무 기록(연말정산·프리랜서·사업자)</span>
          </p>
          <p>
            <b>카드값과 정산</b>
            <span className="block text-balance">결제 준비, 할부 선결제, 모임비 정산, 예상 실적과 할인·적립 집계</span>
          </p>
          <p>
            <b>카드 상품 AI 검색도 무료</b>
            <span className="block text-balance">횟수 제한이 없고 AI 크레딧도 들지 않아요.</span>
          </p>
          <small>가계부는 최대 10개까지 만들 수 있어요. 꿀이와 대화하려면 AI 크레딧이 필요하고, 각자 로그인해 함께 쓰려면 인원에 맞는 플랜이 필요해요.</small>
        </div>
      }
    >
      <p>
        <strong>혼자서 돈을 관리하는 데 필요한 기능은 계속 무료예요.</strong> 꿀이를 쓰지 않아도 직접 기록하고, 다음 달 카드값을 챙기고, 한 달 결산까지 볼 수 있어요.
      </p>
      <p>배우자나 아이의 통장과 카드도 내가 혼자 관리한다면 가족 수에 제한 없이 무료예요.</p>
      <aside className="mt-7 rounded-2xl border border-primary/15 bg-primary-tint/55 p-5 text-foreground sm:p-6">
        <div className="flex items-center gap-2 text-sm font-bold text-primary">
          <Gift className="size-5" aria-hidden="true" />
          베타 기간 한정 혜택
        </div>
        <h3 className="mt-2 text-2xl font-extrabold tracking-tight">플러스 6개월 무료 이용권</h3>
        <p className="mt-2 text-base">
          두 사람이 함께 가계부를 쓰고, <span className="inline-block">매달 AI 크레딧 1,500개를 받아요.</span>
        </p>
        <p className="mt-3 border-t border-primary/15 pt-3 text-sm sm:text-base">
          베타 종료 후 참여자에게 <strong>추가 혜택 제공 예정</strong>
        </p>
        <p className="mt-1 text-xs font-normal text-muted-foreground">6개월이 끝나도 자동 결제되지 않으며, 무료로 전환해도 기존 기록은 그대로 쓸 수 있어요.</p>
      </aside>
    </LandingStory>
  </>
);
