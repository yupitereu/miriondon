import { Badge } from '@repo/ui-core';
import { Check, Gift, Sparkles } from 'lucide-react';

import { renderLandingNumbers } from './landing-numbers';

const FREE_PLAN_ITEMS = [
  '가계부 추가(최대 10개) · 예산 · 이월금 · 지출 · 수입 횟수 제한 없음',
  '카드값 3단계 준비 · 할부 선결제 · 1/N 정산 기본 제공',
  '카드 상품 AI 탐색 · 다중 실적 · 받은 혜택 집계 무료',
  '미참여 구성원 등록으로 가족별 자산·카드·지출 단독 관리',
  '순자산 현황 · 플로팅 계산기 · 금액·거래·계좌 개별 암호화'
] as const;

const BETA_BENEFIT_ITEMS = [
  '플러스 6개월 무료 이용권 제공 (2인 공동 참여 + 월 1,500C AI 크레딧)',
  '베타 기간 유료 결제 없이 무료로 운영 (자동 결제 없음)',
  '베타 테스터에게는 정식 전환 이후에도 별도 혜택 제공 예정'
] as const;

export const LandingPricingSection = () => (
  <section id="pricing" className="scroll-mt-16 py-20 sm:py-24">
    <div className="mx-auto w-full max-w-5xl space-y-10 px-4 sm:px-6">
      <div className="mx-auto max-w-3xl space-y-2 text-center">
        <p className="text-xs font-bold tracking-wide text-primary">요금 · 베타 혜택</p>
        <h2 className="text-2xl font-extrabold tracking-tight text-foreground break-keep sm:text-[32px] sm:leading-tight">
          <span className="inline-block">기본 기능은 제한 없이 무료,</span> <span className="inline-block">베타 기간엔 더 크게</span>
        </h2>
        <p className="mx-auto max-w-xl text-sm text-muted-foreground break-keep sm:text-[15px]">
          혼자 쓰는 개인·가족 자산 관리는 계속 무료예요. 함께 접속하는 공동 참여와 AI 비서도 베타 혜택으로 부담 없이 써보세요.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        <article className="flex flex-col justify-between gap-6 rounded-3xl border border-border/80 bg-card p-6 shadow-xs sm:p-7">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <Badge variant="neutral">무료 플랜</Badge>
              <span className="text-xs font-semibold text-muted-foreground">{renderLandingNumbers('1인 접속 · 미참여 가족 제한 없음')}</span>
            </div>
            <div className="space-y-1">
              <p className="text-3xl font-extrabold tracking-tight text-foreground tabular-nums">0원</p>
              <p className="text-xs leading-relaxed text-muted-foreground break-keep sm:text-sm">핵심 정산·실적·가족별 자산 관리와 카드 상품 AI 탐색을 횟수 제한 없이 계속 무료로 이용해요.</p>
            </div>
            <ul className="space-y-2.5 border-t border-border/70 pt-4 text-xs text-foreground sm:text-[13px]">
              {FREE_PLAN_ITEMS.map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <span className="mt-0.5 inline-flex size-4 shrink-0 items-center justify-center rounded-full bg-positive-tint text-positive">
                    <Check aria-hidden="true" className="size-2.5" />
                  </span>
                  <span className="leading-relaxed break-keep">{renderLandingNumbers(item)}</span>
                </li>
              ))}
            </ul>
          </div>
          <p className="text-[11px] leading-relaxed text-muted-foreground break-keep">
            {renderLandingNumbers('초대 없이 미참여 가족 자산을 혼자 관리하는 건 무료예요. 각자 로그인해 함께 쓰는 공동 참여(2인 이상)와 AI 비서 꿀이 사용량만 플랜·크레딧으로 구분돼요.')}
          </p>
        </article>

        <article className="flex flex-col justify-between gap-6 rounded-3xl bg-linear-to-br from-primary-tint/70 via-primary-tint/25 to-card p-6 ring-1 ring-inset ring-primary/20 shadow-xs sm:p-7">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <Badge variant="wine">베타 테스트 혜택</Badge>
              <span className="inline-flex items-center gap-1 text-xs font-bold text-primary">
                <Gift aria-hidden="true" className="size-3.5" />
                지금 가입 시 제공
              </span>
            </div>
            <div className="space-y-1">
              <p className="text-2xl font-extrabold tracking-tight text-foreground break-keep sm:text-[28px]">
                플러스 <span className="text-primary">{renderLandingNumbers('6개월 무료 이용권')}</span>
              </p>
              <p className="text-xs leading-relaxed text-muted-foreground break-keep sm:text-sm">
                {renderLandingNumbers('베타 기간에 가입하면 부부·가족 공동 관리와 AI 비서 꿀이까지 6개월간 무료로 체험할 수 있어요.')}
              </p>
            </div>
            <ul className="space-y-2.5 border-t border-primary/15 pt-4 text-xs text-foreground sm:text-[13px]">
              {BETA_BENEFIT_ITEMS.map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <span className="mt-0.5 inline-flex size-4 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary">
                    <Sparkles aria-hidden="true" className="size-2.5" />
                  </span>
                  <span className="leading-relaxed break-keep">{renderLandingNumbers(item)}</span>
                </li>
              ))}
            </ul>
          </div>
          <p className="rounded-xl bg-card/90 px-3.5 py-2.5 text-[11px] font-medium leading-relaxed text-muted-foreground ring-1 ring-inset ring-border/70 break-keep">
            베타 테스터로 참여해 주신 분들께는 정식 운영 이후에도 별도 혜택을 이어서 제공할 예정이에요.
          </p>
        </article>
      </div>
    </div>
  </section>
);
