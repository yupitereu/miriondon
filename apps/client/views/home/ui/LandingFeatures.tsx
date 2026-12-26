import { Badge } from '@repo/ui-core';
import { ArrowRight, BarChart3, Calculator, CalendarClock, Gift, HandCoins, Landmark, MousePointerClick, Sparkles, Users, Wallet, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { LandingCalculatorButton } from './LandingCalculatorButton';
import { LandingFundingSimulator } from './LandingFundingSimulator';
import {
  LandingAccountBalanceSimulator,
  LandingCardBenefitSimulator,
  LandingCardPerformanceSimulator,
  LandingCardSearchSimulator,
  LandingFamilyLedgerSimulator,
  LandingInstallmentSimulator
} from './LandingSimulators';
import { LandingSplitBillSimulator } from './LandingSplitBillSimulator';
import { renderLandingNumbers } from './landing-numbers';

type FeatureCardProps = {
  icon: LucideIcon;
  title: string;
  description: string;
  guideHref?: string;
  tone: string;
  className: string;
  children: ReactNode;
};

const FeatureCard = ({ icon: Icon, title, description, guideHref, tone, className, children }: FeatureCardProps) => (
  <article className={`flex flex-col justify-between gap-6 rounded-3xl p-6 ring-1 ring-inset sm:p-7 ${className}`}>
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className={`inline-flex size-10 items-center justify-center rounded-2xl bg-card shadow-xs ring-1 ring-inset ${tone}`}>
          <Icon aria-hidden="true" className="size-5" />
        </span>
        {guideHref ? (
          <Link href={guideHref} className="inline-flex min-h-11 items-center gap-1 text-xs font-bold text-primary transition-colors hover:underline">
            <span>가이드 보기</span>
            <ArrowRight aria-hidden="true" className="size-3.5" />
          </Link>
        ) : null}
      </div>
      <h3 className="text-xl font-extrabold tracking-tight text-foreground break-keep">{renderLandingNumbers(title)}</h3>
      <p className="max-w-md text-xs leading-relaxed text-muted-foreground break-keep sm:text-sm">{renderLandingNumbers(description)}</p>
    </div>
    {children}
  </article>
);

export const LandingFeatures = () => (
  <>
    <section id="features" className="scroll-mt-16 py-20 sm:py-24">
      <div className="mx-auto w-full max-w-5xl space-y-10 px-4 sm:px-6">
        <div className="mx-auto max-w-3xl space-y-2 text-center">
          <p className="text-xs font-bold tracking-wide text-primary">자금 준비</p>
          <h2 className="text-2xl font-extrabold tracking-tight text-foreground break-keep sm:text-[32px] sm:leading-tight">
            <span className="inline-block">결제일 전에 나갈 돈부터</span> <span className="inline-block">미리 챙기세요</span>
          </h2>
          <p className="mx-auto max-w-xl text-sm text-muted-foreground break-keep sm:text-[15px]">카드값·할부·자동이체 때문에 통장이 비는 일을 미리 막아요.</p>
        </div>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-12">
          <FeatureCard
            icon={Wallet}
            title="카드값, 결제일 전에 3단계로 준비"
            description="공휴일까지 반영한 출금일 기준으로 아직 옮기지 않은 카드값만 합산해요. 결제 계좌로 옮길 금액이 바로 보여요."
            guideHref="/guides/card-budget"
            tone="text-primary ring-primary/15"
            className="bg-linear-to-br from-primary-tint/65 via-primary-tint/25 to-card ring-primary/15 md:col-span-7"
          >
            <LandingFundingSimulator />
          </FeatureCard>

          <FeatureCard
            icon={CalendarClock}
            title="할부 청구표와 카드사별 선결제"
            description="남은 할부 회차를 월별로 미리 배치하고, 선결제 시 카드사별 방식에 맞춰 남은 금액을 자동 재계산해요."
            guideHref="/guides/installments"
            tone="text-brand-secondary ring-brand-secondary/15"
            className="bg-linear-to-br from-brand-secondary/10 via-muted/35 to-card ring-brand-secondary/15 md:col-span-5"
          >
            <LandingInstallmentSimulator />
          </FeatureCard>

          <FeatureCard
            icon={Landmark}
            title="출금 전 계좌 잔액 부족도 미리 체크"
            description="고정 지출과 카드·할부 청구 예정액을 계좌별로 모아 현재 잔액과 비교해요. 결제일 전에 모자란 돈만 바로 채워 두세요."
            guideHref="/guides/fixed-expenses"
            tone="text-expense ring-expense/15"
            className="bg-linear-to-br from-expense-tint/75 via-expense-tint/30 to-card ring-expense/15 md:col-span-12"
          >
            <LandingAccountBalanceSimulator />
          </FeatureCard>
        </div>
      </div>
    </section>

    <section id="cards" className="scroll-mt-16 bg-muted/35 py-20 sm:py-24">
      <div className="mx-auto w-full max-w-5xl space-y-10 px-4 sm:px-6">
        <div className="mx-auto max-w-3xl space-y-2 text-center">
          <p className="text-xs font-bold tracking-wide text-primary">카드 실적 · 혜택</p>
          <h2 className="text-2xl font-extrabold tracking-tight text-foreground break-keep sm:text-[32px] sm:leading-tight">
            <span className="inline-block">카드 등록부터</span> <span className="inline-block">실적·혜택 확인까지 한 흐름으로</span>
          </h2>
          <p className="mx-auto max-w-xl text-sm text-muted-foreground break-keep sm:text-[15px]">까다로운 실적 조건은 AI가 찾아 채우고, 남은 실적과 받은 혜택만 바로 확인하세요.</p>
        </div>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-12">
          <FeatureCard
            icon={Sparkles}
            title="카드 상품 검색 · AI로 조건 자동 채우기"
            description="카드 실적 단계와 혜택 조건을 손으로 다 적지 않아도 돼요. 상품명만 검색하거나 ‘AI로 더 찾기’로 정보를 불러와 확인 후 바로 등록해요."
            guideHref="/guides/card-performance"
            tone="text-income ring-income/15"
            className="bg-linear-to-br from-income-tint/60 via-income-tint/20 to-card ring-income/15 md:col-span-5"
          >
            <LandingCardSearchSimulator />
          </FeatureCard>

          <FeatureCard
            icon={BarChart3}
            title="다중 기간 카드 실적 자동 집계"
            description="전월·당월은 물론 최근 3개월 평균·분기·연간 실적까지 한 카드에 여러 조건이 있어도 예정 지출을 포함해 함께 추적해요."
            guideHref="/guides/card-performance"
            tone="text-warning ring-warning/20"
            className="bg-linear-to-br from-warning-tint/45 via-warning-tint/15 to-card ring-warning/20 md:col-span-7"
          >
            <LandingCardPerformanceSimulator />
          </FeatureCard>

          <FeatureCard
            icon={Gift}
            title="이번 달 받은 할인·적립 혜택 한눈에"
            description="지출과 고정 지출에 기록한 할인·포인트를 카드별로 자동 집계해요. 어느 카드가 실제로 혜택을 얼마나 주는지 한눈에 비교할 수 있어요."
            guideHref="/guides/card-performance"
            tone="text-primary ring-primary/15"
            className="bg-linear-to-br from-primary-tint/55 via-primary-tint/20 to-card ring-primary/15 md:col-span-12"
          >
            <LandingCardBenefitSimulator />
          </FeatureCard>
        </div>
      </div>
    </section>

    <section id="settlement" className="scroll-mt-16 py-20 sm:py-24">
      <div className="mx-auto w-full max-w-5xl space-y-10 px-4 sm:px-6">
        <div className="mx-auto max-w-3xl space-y-2 text-center">
          <p className="text-xs font-bold tracking-wide text-primary">정산 · 공유 · 계산</p>
          <h2 className="text-2xl font-extrabold tracking-tight text-foreground break-keep sm:text-[32px] sm:leading-tight">
            <span className="inline-block">헷갈리는 돈 계산,</span> <span className="inline-block">내 몫과 가족 몫까지 한 번에</span>
          </h2>
          <p className="mx-auto max-w-xl text-sm text-muted-foreground break-keep sm:text-[15px]">남의 몫과 내 소비를 분리하고, 필요한 합산은 화면에서 바로 끝내세요.</p>
        </div>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-12">
          <FeatureCard
            icon={HandCoins}
            title="대신 낸 돈 빼고, 내 순생활비만 정산"
            description="모임 N빵·경비 대납 시 내 몫과 받을 돈을 나눠 기록하세요. 입금받아도 수입 통계를 왜곡하지 않아요."
            guideHref="/guides/split-bill"
            tone="text-positive ring-positive/15"
            className="bg-linear-to-br from-positive-tint/55 via-positive-tint/20 to-card ring-positive/15 md:col-span-6"
          >
            <LandingSplitBillSimulator />
          </FeatureCard>

          <FeatureCard
            icon={Users}
            title="가족별 자산 구분부터 비공개 공동 가계부까지"
            description="초대 없이 ‘미참여 구성원’만 등록해 혼자서도 배우자·자녀·부모님 자산과 카드를 무료로 나눠 관리해요. 함께 접속해 쓸 땐 개인 자산을 비공개로 숨길 수 있어요."
            guideHref="/guides/shared-ledger"
            tone="text-brand-secondary ring-brand-secondary/15"
            className="bg-linear-to-br from-brand-secondary/10 via-card to-card ring-brand-secondary/15 md:col-span-6"
          >
            <LandingFamilyLedgerSimulator />
          </FeatureCard>

          <article className="flex flex-col gap-6 rounded-3xl bg-linear-to-br from-income-tint/45 via-card to-card p-6 ring-1 ring-inset ring-income/20 sm:p-7 md:col-span-12">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-2xl bg-card text-income shadow-xs ring-1 ring-inset ring-income/15">
                  <Calculator aria-hidden="true" className="size-5" />
                </span>
                <Badge size="sm" variant="neutral">
                  내장 플로팅 계산기
                </Badge>
              </div>
              <LandingCalculatorButton />
            </div>

            <div className="grid grid-cols-1 items-center gap-6 lg:grid-cols-[1.05fr_0.95fr] lg:gap-10">
              <div className="space-y-2.5">
                <h3 className="text-xl font-extrabold tracking-tight text-foreground break-keep">화면 위 금액을 클릭해 바로 합산하는 계산기</h3>
                <p className="text-xs leading-relaxed text-muted-foreground break-keep sm:text-sm">
                  {renderLandingNumbers('따로 계산기 앱을 열 필요 없이 가계부 화면의 숫자를 톡톡 찍어 바로 더해요. 드래그 이동·크기 조절과 최근 20건 기록으로 메뉴를 옮겨도 계산이 끊기지 않아요.')}
                </p>
              </div>

              <div className="space-y-2.5 rounded-2xl bg-card/95 p-4 text-xs shadow-xs ring-1 ring-inset ring-border/70 tabular-nums">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-bold text-foreground">
                    <MousePointerClick aria-hidden="true" className="size-3.5 text-primary" />
                    화면 금액 선택 중
                  </span>
                  <Badge size="sm" variant="wine">
                    {renderLandingNumbers('3건 선택')}
                  </Badge>
                </div>
                <div className="rounded-xl bg-muted/55 px-3.5 py-2.5 text-right">
                  <p className="text-[11px] text-muted-foreground">{renderLandingNumbers('32,000 + 18,000 + 55,000')}</p>
                  <p className="mt-1 text-base font-extrabold text-foreground">105,000원</p>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                  <span>드래그·크기 조절 · 메뉴 이동 유지</span>
                  <span className="font-semibold text-primary">결과 복사</span>
                </div>
              </div>
            </div>
          </article>
        </div>
      </div>
    </section>
  </>
);
