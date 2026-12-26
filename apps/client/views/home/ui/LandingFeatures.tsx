import { Badge } from '@repo/ui-core';
import { ArrowRight, BarChart3, Calculator, CalendarClock, Gift, HandCoins, Landmark, Lock, MousePointerClick, Search, Sparkles, Users, Wallet, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { LandingCalculatorButton } from './LandingCalculatorButton';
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

const PERFORMANCE_STEPS = [
  { amount: '50만', fill: '100%', achieved: true },
  { amount: '100만', fill: '48%', achieved: false },
  { amount: '150만', fill: '0%', achieved: false }
];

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
            <div className="space-y-2.5 rounded-2xl bg-card/95 p-4 text-xs shadow-xs ring-1 ring-inset ring-border/70">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-semibold text-foreground">KB국민ONE 통장 · 카드 결제 계좌</p>
                  <p className="mt-1 text-muted-foreground tabular-nums">{renderLandingNumbers('다음 출금일 · 12.14 (공휴일 반영)')}</p>
                </div>
                <span className="text-[11px] text-muted-foreground">납부 대기 = 확보 완료</span>
              </div>
              <div className="space-y-2 border-t border-border/70 pt-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="min-w-0 flex-1 break-keep font-medium text-foreground">{renderLandingNumbers('11.20 통신요금')}</span>
                  <Badge size="sm" variant="positive">
                    납부 대기
                  </Badge>
                  <span className="ml-auto shrink-0 font-semibold text-foreground tabular-nums">55,000원</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="min-w-0 flex-1 break-keep font-medium text-foreground">{renderLandingNumbers('11.21 병원 진료')}</span>
                  <Badge size="sm" variant="positive">
                    납부 대기
                  </Badge>
                  <span className="ml-auto shrink-0 font-semibold text-foreground tabular-nums">64,000원</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="min-w-0 flex-1 break-keep font-medium text-foreground">{renderLandingNumbers('11.24 마트 장보기')}</span>
                  <Badge size="sm" variant="wine">
                    납부 준비
                  </Badge>
                  <span className="ml-auto shrink-0 font-semibold text-foreground tabular-nums">32,000원</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="min-w-0 flex-1 break-keep font-medium text-foreground">{renderLandingNumbers('11.25 주유')}</span>
                  <Badge size="sm" variant="wine">
                    납부 준비
                  </Badge>
                  <span className="ml-auto shrink-0 font-semibold text-foreground tabular-nums">18,000원</span>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-2.5">
                <p className="font-semibold text-foreground">납부 준비 합계 · 계좌로 옮길 금액</p>
                <span className="text-sm font-extrabold text-primary tabular-nums">50,000원</span>
              </div>
            </div>
          </FeatureCard>

          <FeatureCard
            icon={CalendarClock}
            title="할부 청구표와 카드사별 선결제"
            description="남은 할부 회차를 월별로 미리 배치하고, 선결제 시 카드사별 방식에 맞춰 남은 금액을 자동 재계산해요."
            guideHref="/guides/installments"
            tone="text-brand-secondary ring-brand-secondary/15"
            className="bg-linear-to-br from-brand-secondary/10 via-muted/35 to-card ring-brand-secondary/15 md:col-span-5"
          >
            <div className="space-y-2.5 rounded-2xl bg-card/95 p-4 text-xs shadow-xs ring-1 ring-inset ring-border/70">
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-1.5">
                  <span className="truncate font-bold text-foreground">노트북 구매</span>
                  <Badge size="sm" variant="neutral">
                    {renderLandingNumbers('4/6회차')}
                  </Badge>
                </div>
                <Badge size="sm" variant="wine">
                  균등 분할
                </Badge>
              </div>
              <div className="flex items-center justify-between gap-2 rounded-xl bg-muted/55 px-3 py-2 tabular-nums">
                <span className="text-[11px] font-medium text-muted-foreground">원금 선결제 반영</span>
                <span className="font-extrabold text-primary">−150,000원</span>
              </div>
              <div className="space-y-1.5 border-t border-border/70 pt-2.5 tabular-nums">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">{renderLandingNumbers('12월 청구 (4/6)')}</span>
                  <span className="font-semibold text-foreground">
                    <span className="mr-1.5 text-[11px] font-normal text-muted-foreground line-through">200,000원</span>
                    150,000원
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">{renderLandingNumbers('01월 청구 (5/6)')}</span>
                  <span className="font-semibold text-foreground">150,000원</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">{renderLandingNumbers('02월 청구 (6/6)')}</span>
                  <span className="font-semibold text-foreground">150,000원</span>
                </div>
              </div>
            </div>
          </FeatureCard>

          <FeatureCard
            icon={Landmark}
            title="출금 전 계좌 잔액 부족도 미리 체크"
            description="고정 지출과 카드·할부 청구 예정액을 계좌별로 모아 현재 잔액과 비교해요. 결제일 전에 모자란 돈만 바로 채워 두세요."
            guideHref="/guides/fixed-expenses"
            tone="text-expense ring-expense/15"
            className="bg-linear-to-br from-expense-tint/75 via-expense-tint/30 to-card ring-expense/15 md:col-span-12"
          >
            <div className="grid grid-cols-1 gap-3 text-xs md:grid-cols-2">
              <AccountBalanceCard name="KB 국민ONE 통장" balance="1,100,000원" status="226,500원 부족" remaining="1,326,500원" isShort />
              <AccountBalanceCard name="신한 주거래 통장" balance="620,000원" status="충분" remaining="567,300원" />
            </div>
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
            <div className="space-y-2.5 rounded-2xl bg-card/95 p-4 text-xs shadow-xs ring-1 ring-inset ring-border/70">
              <div className="flex items-center gap-2 rounded-xl border border-border/80 bg-background px-3 py-2">
                <Search aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
                <span className="truncate font-semibold text-foreground">신한 Mr.Life</span>
                <Badge size="sm" variant="income" className="ml-auto shrink-0">
                  AI 탐색 완료
                </Badge>
              </div>
              <div className="space-y-1.5 rounded-xl bg-muted/45 p-3 tabular-nums">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">전월 실적 구간</span>
                  <span className="font-bold text-foreground">{renderLandingNumbers('30만 · 50만 · 100만원')}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">할인 거래 실적</span>
                  <span className="font-semibold text-foreground">할인 후 결제액 반영</span>
                </div>
              </div>
            </div>
          </FeatureCard>

          <FeatureCard
            icon={BarChart3}
            title="다중 기간 카드 실적 자동 집계"
            description="전월·당월은 물론 최근 3개월 평균·분기·연간 실적까지 한 카드에 여러 조건이 있어도 예정 지출을 포함해 함께 추적해요."
            guideHref="/guides/card-performance"
            tone="text-warning ring-warning/20"
            className="bg-linear-to-br from-warning-tint/45 via-warning-tint/15 to-card ring-warning/20 md:col-span-7"
          >
            <div className="space-y-3 rounded-2xl bg-card/95 p-4 text-xs shadow-xs ring-1 ring-inset ring-border/70">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-foreground">{renderLandingNumbers('11월 실적')}</span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="font-semibold text-foreground tabular-nums">740,000원</span>
                    <Badge size="sm" variant="positive">
                      {renderLandingNumbers('1단계 달성')}
                    </Badge>
                  </span>
                </div>
                <div className="relative flex h-1.5 w-full items-center">
                  {PERFORMANCE_STEPS.map((step, index) => (
                    <div key={step.amount} className="relative flex-1">
                      <div className={`h-1.5 w-full overflow-hidden bg-muted ${index === 0 ? 'rounded-l-full' : ''} ${index === PERFORMANCE_STEPS.length - 1 ? 'rounded-r-full' : ''}`}>
                        <div className="h-full bg-primary" style={{ width: step.fill }} />
                      </div>
                      <span
                        aria-hidden="true"
                        className={`absolute top-1/2 right-0 z-10 size-2 -translate-y-1/2 translate-x-1/2 rounded-full ${step.achieved ? 'bg-primary' : 'border border-border-strong bg-card'}`}
                      />
                    </div>
                  ))}
                </div>
                <div className="flex w-full text-[10px] tabular-nums">
                  {PERFORMANCE_STEPS.map((step) => (
                    <span key={step.amount} className={`flex-1 text-right ${step.achieved ? 'font-semibold text-positive' : 'text-muted-foreground'}`}>
                      {renderLandingNumbers(step.amount)}
                    </span>
                  ))}
                </div>
              </div>
              <div className="space-y-1.5 border-t border-border/70 pt-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-foreground">연간 실적</span>
                  <span className="font-semibold text-foreground tabular-nums">{renderLandingNumbers('4,250,000 / 6,000,000원')}</span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                  <div className="h-full w-[71%] rounded-full bg-primary" />
                </div>
              </div>
            </div>
          </FeatureCard>

          <FeatureCard
            icon={Gift}
            title="이번 달 받은 할인·적립 혜택 한눈에"
            description="지출과 고정 지출에 기록한 할인·포인트를 카드별로 자동 집계해요. 어느 카드가 실제로 혜택을 얼마나 주는지 한눈에 비교할 수 있어요."
            guideHref="/guides/card-performance"
            tone="text-primary ring-primary/15"
            className="bg-linear-to-br from-primary-tint/55 via-primary-tint/20 to-card ring-primary/15 md:col-span-12"
          >
            <div className="grid grid-cols-1 gap-3 text-xs tabular-nums md:grid-cols-3">
              <div className="flex items-center justify-between gap-2 rounded-2xl bg-card/95 p-4 shadow-xs ring-1 ring-inset ring-border/70">
                <span className="font-bold text-foreground">신한 Mr.Life</span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="font-bold text-positive">12,000원</span>
                  <span aria-hidden="true" className="text-border-strong">
                    ·
                  </span>
                  <span className="font-bold text-primary">3,200P</span>
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 rounded-2xl bg-card/95 p-4 shadow-xs ring-1 ring-inset ring-border/70">
                <span className="font-bold text-foreground">현대카드 M</span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="font-bold text-positive">8,500원</span>
                  <span aria-hidden="true" className="text-border-strong">
                    ·
                  </span>
                  <span className="font-bold text-primary">4,100P</span>
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 rounded-2xl bg-primary-tint/60 p-4 ring-1 ring-inset ring-primary/20">
                <span className="font-semibold text-foreground">이번 달 총 혜택</span>
                <span className="text-sm font-extrabold text-primary">{renderLandingNumbers('27,800원 상당')}</span>
              </div>
            </div>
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
            <div className="space-y-2.5 rounded-2xl bg-card/95 p-4 text-xs shadow-xs ring-1 ring-inset ring-border/70">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-foreground">{renderLandingNumbers('11.22 모임 저녁 결제')}</span>
                <span className="font-bold text-foreground tabular-nums">120,000원</span>
              </div>
              <div className="grid grid-cols-2 gap-2 border-t border-border/70 pt-2.5">
                <div className="rounded-xl bg-muted/45 px-3 py-2 ring-1 ring-inset ring-border/60">
                  <span className="block text-[11px] text-muted-foreground">내 순생활비</span>
                  <span className="mt-0.5 block text-sm font-extrabold text-expense tabular-nums">40,000원</span>
                </div>
                <div className="rounded-xl bg-muted/45 px-3 py-2 ring-1 ring-inset ring-border/60">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[11px] text-muted-foreground">받을 돈</span>
                    <Badge size="sm" variant="warning">
                      미회수
                    </Badge>
                  </div>
                  <span className="mt-0.5 block text-sm font-extrabold text-primary tabular-nums">80,000원</span>
                </div>
              </div>
            </div>
          </FeatureCard>

          <FeatureCard
            icon={Users}
            title="가족별 자산 구분부터 비공개 공동 가계부까지"
            description="초대 없이 ‘미참여 구성원’만 등록해 혼자서도 배우자·자녀·부모님 자산과 카드를 무료로 나눠 관리해요. 함께 접속해 쓸 땐 개인 자산을 비공개로 숨길 수 있어요."
            guideHref="/guides/shared-ledger"
            tone="text-brand-secondary ring-brand-secondary/15"
            className="bg-linear-to-br from-brand-secondary/10 via-card to-card ring-brand-secondary/15 md:col-span-6"
          >
            <div className="space-y-2.5 rounded-2xl bg-card/95 p-4 text-xs shadow-xs ring-1 ring-inset ring-border/70">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-primary-tint/70 px-2.5 py-1 font-semibold text-primary">
                  <span className="size-2 rounded-full bg-primary" />
                  영수 · 소유자
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-dashed border-border-strong bg-background px-2.5 py-1 font-semibold text-foreground">
                  <span className="size-2 rounded-full bg-muted-foreground/60" />
                  자녀 · 미참여
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 font-semibold text-foreground">
                  <span className="size-2 rounded-full bg-brand-secondary" />
                  영숙 · 공동 관리
                </span>
              </div>
              <div className="space-y-2 border-t border-border/70 pt-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-foreground">미참여 가족 명의 통장·카드</span>
                  <Badge size="sm" variant="positive">
                    초대 없이 무료 관리
                  </Badge>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
                    <Lock aria-hidden="true" className="size-3.5 text-muted-foreground" />
                    개인 투자 계좌
                  </span>
                  <Badge size="sm" variant="neutral">
                    비공개 · 본인만 열람
                  </Badge>
                </div>
              </div>
            </div>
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

const AccountBalanceCard = ({ name, balance, status, remaining, isShort = false }: { name: string; balance: string; status: string; remaining: string; isShort?: boolean }) => (
  <div className={`space-y-2 rounded-2xl border bg-card p-3.5 shadow-xs tabular-nums ${isShort ? 'border-destructive/35' : 'border-border'}`}>
    <p className="font-bold text-foreground">{renderLandingNumbers(name)}</p>
    <div className="space-y-1 border-t border-border/70 pt-2">
      <div className="flex items-center justify-between gap-1.5">
        <span className="inline-flex items-center gap-1 text-muted-foreground">
          <span>현재 잔액</span>
          <Badge size="sm" variant={isShort ? 'destructive' : 'positive'} className="font-bold">
            {renderLandingNumbers(status)}
          </Badge>
        </span>
        <span className="font-semibold text-foreground">{renderLandingNumbers(balance)}</span>
      </div>
      <div className="flex items-baseline justify-between gap-1.5">
        <span className="text-muted-foreground">{renderLandingNumbers('11월 남은 납부액')}</span>
        <span className={`font-extrabold ${isShort ? 'text-destructive' : 'text-primary'}`}>{renderLandingNumbers(remaining)}</span>
      </div>
    </div>
  </div>
);
