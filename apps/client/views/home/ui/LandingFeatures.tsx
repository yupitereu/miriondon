import { Badge } from '@repo/ui-core';
import { BarChart3, FileSpreadsheet, HandCoins, Landmark, Sparkles, Users, Wallet, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

type FeatureCardProps = {
  icon: LucideIcon;
  title: string;
  description: string;
  tone: string;
  className: string;
  children: ReactNode;
};

const FeatureCard = ({ icon: Icon, title, description, tone, className, children }: FeatureCardProps) => (
  <article className={`flex flex-col justify-between gap-6 rounded-3xl p-6 ring-1 ring-inset sm:p-7 ${className}`}>
    <div className="space-y-2.5">
      <span className={`inline-flex size-10 items-center justify-center rounded-2xl bg-card shadow-xs ring-1 ring-inset ${tone}`}>
        <Icon aria-hidden="true" className="size-5" />
      </span>
      <h3 className="text-xl font-extrabold tracking-tight text-foreground break-keep">{title}</h3>
      <p className="max-w-md text-xs leading-relaxed text-muted-foreground break-keep sm:text-sm">{description}</p>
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
  <section id="features" className="scroll-mt-16 py-20 sm:py-28">
    <div className="mx-auto w-full max-w-5xl space-y-12 px-4 sm:px-6">
      <div className="mx-auto max-w-xl space-y-2 text-center">
        <p className="text-xs font-bold tracking-wide text-primary">핵심 기능</p>
        <h2 className="text-2xl font-extrabold tracking-tight text-foreground break-keep sm:text-[34px] sm:leading-tight">기록은 가볍게, 돈 관리는 빈틈없이</h2>
        <p className="text-sm text-muted-foreground break-keep sm:text-[15px]">복잡한 가계부 규칙을 외울 필요 없어요. 미리온돈이 흐름을 잡아드려요.</p>
      </div>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-12">
        <FeatureCard
          icon={Wallet}
          title="신용카드를 체크카드처럼"
          description="신용카드 지출을 기록하면, 나갈 돈을 결제 계좌 몫으로 미리 떼어 둬요. 결제일마다 카드값 폭탄을 맞을 일이 사라져요."
          tone="text-primary ring-primary/15"
          className="bg-linear-to-br from-primary-tint/65 via-primary-tint/25 to-card ring-primary/15 md:col-span-7"
        >
          <div className="space-y-2.5 rounded-2xl bg-card/95 p-4 text-xs shadow-xs ring-1 ring-inset ring-border/70">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-medium text-muted-foreground">
                  <span>11.24 마트 장보기</span>
                  <Badge size="sm" variant="neutral">
                    납부 대기
                  </Badge>
                </span>
                <span className="font-semibold text-muted-foreground tabular-nums">86,400원</span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                  <span>11.25 주유</span>
                  <Badge size="sm" variant="warning">
                    납부 준비 필요
                  </Badge>
                </span>
                <span className="font-semibold text-expense tabular-nums">50,000원</span>
              </div>
            </div>
            <div className="flex items-center justify-between gap-2 border-t border-border/70 pt-2.5">
              <span className="font-semibold text-foreground">결제 계좌로 옮길 금액</span>
              <span className="text-sm font-extrabold text-primary tabular-nums">50,000원</span>
            </div>
          </div>
        </FeatureCard>

        <FeatureCard
          icon={Sparkles}
          title="영수증·명세서·카드 파일까지 AI로 10초 정리"
          description="영수증·결제 캡처, 급여명세서 PDF, 카드사 이용내역 파일을 올리면 AI가 날짜·금액·지급·공제·할부까지 자동으로 채워드려요."
          tone="text-income ring-income/15"
          className="bg-linear-to-br from-income-tint/75 via-income-tint/30 to-card ring-income/15 md:col-span-5"
        >
          <div className="space-y-2 rounded-2xl bg-card/95 p-4 text-xs shadow-xs ring-1 ring-inset ring-border/70">
            <div className="flex items-center gap-2 text-foreground">
              <FileSpreadsheet aria-hidden="true" className="size-4 shrink-0 text-income" />
              <span className="truncate font-semibold">KB국민_11월_이용내역.csv</span>
              <Badge size="sm" variant="positive" className="ml-auto shrink-0">
                24건 초안
              </Badge>
            </div>
            <p className="text-[11px] leading-relaxed text-muted-foreground break-keep">중복 결제 자동 대조 · 원본 파일은 파싱 직후 즉시 삭제돼요.</p>
          </div>
        </FeatureCard>

        <FeatureCard
          icon={HandCoins}
          title="대신 결제하고 받을 돈, 1/N 정산으로 깔끔하게"
          description="모임 N빵·가족 대신 결제·경비 선결제 시 내 몫과 받을 돈을 나눠 기록하세요. 돌려받아도 수입 통계를 왜곡하지 않아요."
          tone="text-positive ring-positive/15"
          className="bg-linear-to-br from-positive-tint/55 via-positive-tint/20 to-card ring-positive/15 md:col-span-5"
        >
          <div className="space-y-2.5 rounded-2xl bg-card/95 p-4 text-xs shadow-xs ring-1 ring-inset ring-border/70">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-foreground">11.22 모임 저녁 결제</span>
              <span className="font-bold text-foreground tabular-nums">120,000원</span>
            </div>
            <div className="grid grid-cols-2 gap-2 border-t border-border/70 pt-2.5">
              <div className="rounded-xl bg-muted/45 px-3 py-2 ring-1 ring-inset ring-border/60">
                <span className="block text-[11px] text-muted-foreground">내 지출</span>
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
          icon={BarChart3}
          title="복잡한 카드 실적과 할부도 한 번에"
          description="전월 실적은 물론 직전 3·6·12개월 합산·월평균·연간 실적까지 다중 기준으로 추적하고, 할부 청구 예정표도 매달 자동 반영해요."
          tone="text-warning ring-warning/20"
          className="bg-linear-to-br from-warning-tint/45 via-warning-tint/15 to-card ring-warning/20 md:col-span-7"
        >
          <div className="space-y-3 rounded-2xl bg-card/95 p-4 text-xs shadow-xs ring-1 ring-inset ring-border/70">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-foreground">11월 실적</span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="font-semibold text-foreground tabular-nums">740,000원</span>
                  <Badge size="sm" variant="positive">
                    1단계 달성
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
                    {step.amount}
                  </span>
                ))}
              </div>
            </div>
            <div className="space-y-1.5 border-t border-border/70 pt-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-foreground">연간 실적</span>
                <span className="font-semibold text-foreground tabular-nums">4,250,000 / 6,000,000원</span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                <div className="h-full w-[71%] rounded-full bg-primary" />
              </div>
            </div>
          </div>
        </FeatureCard>

        <FeatureCard
          icon={Landmark}
          title="출금 전 계좌 잔액 부족도 미리 체크"
          description="카드값과 자동이체 예정액을 계좌별로 모아 현재 잔액과 비교해 드려요. 결제일 전에 모자란 금액을 바로 확인할 수 있어요."
          tone="text-expense ring-expense/15"
          className="bg-linear-to-br from-expense-tint/75 via-expense-tint/30 to-card ring-expense/15 md:col-span-7"
        >
          <div className="grid grid-cols-1 gap-2.5 text-xs lg:grid-cols-2">
            <AccountBalanceCard name="KB 국민ONE 통장" balance="1,100,000원" status="226,500원 부족" remaining="1,326,500원" isShort />
            <AccountBalanceCard name="신한 주거래 통장" balance="620,000원" status="충분" remaining="567,300원" />
          </div>
        </FeatureCard>

        <FeatureCard
          icon={Users}
          title="혼자 써도, 가족과 함께 써도 딱 맞게"
          description="개인·공동 가계부를 따로 나눌 필요 없어요. 혼자 쓰다 필요할 때 링크 하나로 가족을 초대하면 각자 쓴 내역과 정산이 한눈에 합산돼요."
          tone="text-brand-secondary ring-brand-secondary/15"
          className="bg-linear-to-br from-brand-secondary/10 via-muted/35 to-card ring-brand-secondary/15 md:col-span-5"
        >
          <div className="flex flex-col gap-2.5 rounded-2xl bg-card/95 p-4 text-xs shadow-xs ring-1 ring-inset ring-border/70">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-primary-tint/70 px-3 py-1 font-semibold text-primary">
                <span className="size-2 rounded-full bg-primary" />
                영수 · 소유자
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 font-semibold text-foreground">
                <span className="size-2 rounded-full bg-brand-secondary" />
                영숙 · 관리자
              </span>
            </div>
            <span className="text-[11px] font-medium text-muted-foreground tabular-nums">우리집 가계부 · 함께 기록 중</span>
          </div>
        </FeatureCard>
      </div>
    </div>
  </section>
);

const AccountBalanceCard = ({ name, balance, status, remaining, isShort = false }: { name: string; balance: string; status: string; remaining: string; isShort?: boolean }) => (
  <div className={`space-y-2 rounded-2xl border bg-card p-3.5 shadow-xs tabular-nums ${isShort ? 'border-destructive/35' : 'border-border'}`}>
    <p className="font-bold text-foreground">{name}</p>
    <div className="space-y-1 border-t border-border/70 pt-2">
      <div className="flex items-center justify-between gap-1.5">
        <span className="inline-flex items-center gap-1 text-muted-foreground">
          <span>현재 잔액</span>
          <Badge size="sm" variant={isShort ? 'destructive' : 'positive'} className="font-bold">
            {status}
          </Badge>
        </span>
        <span className="font-semibold text-foreground">{balance}</span>
      </div>
      <div className="flex items-baseline justify-between gap-1.5">
        <span className="text-muted-foreground">11월 남은 납부액</span>
        <span className={`font-extrabold ${isShort ? 'text-destructive' : 'text-primary'}`}>{remaining}</span>
      </div>
    </div>
  </div>
);
