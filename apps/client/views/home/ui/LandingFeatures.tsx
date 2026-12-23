import { Badge } from '@repo/ui-core';
import { ArrowRight, ArrowUp, BarChart3, HandCoins, Landmark, MessageCircle, Paperclip, Sparkles, Users, Wallet, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

type FeatureCardProps = {
  icon: LucideIcon;
  title: string;
  description: string;
  guideHref: string;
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
        <Link href={guideHref} className="inline-flex min-h-11 items-center gap-1 text-xs font-bold text-primary transition-colors hover:underline">
          <span>가이드 보기</span>
          <ArrowRight aria-hidden="true" className="size-3.5" />
        </Link>
      </div>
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
          title="카드값, 결제일 전에 미리 준비"
          description="지출마다 납부 상태와 금액을 보여주고, 아직 준비되지 않은 카드값만 결제 계좌로 옮길 금액에 합산해요. 결제일마다 카드값 폭탄을 맞을 일이 사라져요."
          guideHref="/guides/card-budget"
          tone="text-primary ring-primary/15"
          className="bg-linear-to-br from-primary-tint/65 via-primary-tint/25 to-card ring-primary/15 md:col-span-7"
        >
          <div className="space-y-2.5 rounded-2xl bg-card/95 p-4 text-xs shadow-xs ring-1 ring-inset ring-border/70">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="font-semibold text-foreground">KB국민ONE 통장 · 카드 결제 계좌</p>
                <p className="mt-1 text-muted-foreground">다음 결제일 · 12월 14일</p>
              </div>
            </div>
            <div className="space-y-2 border-t border-border/70 pt-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="min-w-0 flex-1 break-keep font-medium text-foreground">11.20 통신요금</span>
                <Badge size="sm" variant="positive">
                  납부 대기
                </Badge>
                <span className="ml-auto shrink-0 font-semibold text-foreground tabular-nums">55,000원</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="min-w-0 flex-1 break-keep font-medium text-foreground">11.21 병원 진료</span>
                <Badge size="sm" variant="positive">
                  납부 대기
                </Badge>
                <span className="ml-auto shrink-0 font-semibold text-foreground tabular-nums">64,000원</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="min-w-0 flex-1 break-keep font-medium text-foreground">11.22 온라인 쇼핑</span>
                <Badge size="sm" variant="positive">
                  납부 대기
                </Badge>
                <span className="ml-auto shrink-0 font-semibold text-foreground tabular-nums">482,300원</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="min-w-0 flex-1 break-keep font-medium text-foreground">11.24 마트 장보기</span>
                <Badge size="sm" variant="wine">
                  납부 준비
                </Badge>
                <span className="ml-auto shrink-0 font-semibold text-foreground tabular-nums">32,000원</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="min-w-0 flex-1 break-keep font-medium text-foreground">11.25 주유</span>
                <Badge size="sm" variant="wine">
                  납부 준비
                </Badge>
                <span className="ml-auto shrink-0 font-semibold text-foreground tabular-nums">18,000원</span>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-2.5">
              <p className="font-semibold text-foreground">카드 결제 계좌로 옮길 금액</p>
              <span className="text-sm font-extrabold text-primary tabular-nums">50,000원</span>
            </div>
          </div>
        </FeatureCard>

        <FeatureCard
          icon={Sparkles}
          title="말로 입력하고, 확인 후 저장"
          description="AI 비서 꿀이와 대화하거나 캡처·영수증·카드 내역 파일을 첨부해 여러 건의 수입·지출을 한 번에 입력할 수 있어요. 가계부의 다양한 기능도 대화로 이용하고, 사용법도 편하게 물어보세요."
          guideHref="/guides/ai-assistant"
          tone="text-income ring-income/15"
          className="bg-linear-to-br from-income-tint/75 via-income-tint/30 to-card ring-income/15 md:col-span-5"
        >
          <div className="space-y-2 rounded-2xl bg-card/95 p-4 text-xs shadow-xs ring-1 ring-inset ring-border/70">
            <div className="flex items-center gap-2 border-b border-border/70 pb-2.5 text-foreground">
              <span className="flex size-7 items-center justify-center rounded-full bg-income-tint text-income">
                <MessageCircle aria-hidden="true" className="size-3.5" />
              </span>
              <span className="font-semibold">AI 비서 꿀이</span>
              <span className="ml-auto text-[11px] text-muted-foreground">대화 예시</span>
            </div>
            <div className="flex justify-end py-2">
              <p className="max-w-[92%] rounded-xl rounded-tr-sm bg-primary px-3 py-2.5 leading-relaxed text-primary-foreground break-keep">
                오늘 점심은 00순대국에서 국밥 먹었어. XX카드로 결제했으니까 지출 입력해줘.
              </p>
            </div>
            <div className="flex items-center gap-2 rounded-xl border border-border/70 bg-background px-3 py-2">
              <span className="text-muted-foreground">메시지 입력</span>
              <span className="ml-auto inline-flex size-7 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                <Paperclip aria-hidden="true" className="size-3.5" />
              </span>
              <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                <ArrowUp aria-hidden="true" className="size-3.5" />
              </span>
            </div>
          </div>
        </FeatureCard>

        <FeatureCard
          icon={HandCoins}
          title="대신 결제하고 받을 돈, 1/N 정산으로 깔끔하게"
          description="모임 N빵·가족 대신 결제·경비 선결제 시 내 몫과 받을 돈을 나눠 기록하세요. 돌려받아도 수입 통계를 왜곡하지 않아요."
          guideHref="/guides/split-bill"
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
          title="예정 지출까지 반영한 카드 실적 관리로 혜택 쏙쏙!"
          description="예정된 지출과 할부 청구액, 할인 거래의 실적 기준(승인액·실결제액·제외)까지 반영해 카드별 실적과 받은 할인·적립 혜택을 한곳에서 챙겨요. 전월은 물론 최근 3·6·12개월·연간 실적도 함께 확인할 수 있어요."
          guideHref="/guides/card-performance"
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
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-dashed border-border pt-2.5">
              <span className="font-semibold text-muted-foreground">이번 달 받은 혜택</span>
              <span className="inline-flex items-center gap-x-2 tabular-nums">
                <span className="inline-flex items-baseline gap-1 whitespace-nowrap">
                  <span className="text-[11px] font-medium text-muted-foreground">할인</span>
                  <span className="font-bold text-positive">12,000원</span>
                </span>
                <span className="text-border-strong" aria-hidden="true">
                  ·
                </span>
                <span className="inline-flex items-baseline gap-1 whitespace-nowrap">
                  <span className="text-[11px] font-medium text-muted-foreground">적립</span>
                  <span className="font-bold text-primary">3,200P</span>
                </span>
              </span>
            </div>
          </div>
        </FeatureCard>

        <FeatureCard
          icon={Landmark}
          title="출금 전 계좌 잔액 부족도 미리 체크"
          description="카드값과 자동이체 예정액을 계좌별로 모아 현재 잔액과 비교해 드려요. 결제일 전에 모자란 금액을 바로 확인할 수 있어요."
          guideHref="/guides/fixed-expenses"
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
          description="개인·공동 가계부를 따로 나눌 필요 없어요. 혼자 쓰다가 함께 관리하려면 가계부를 시작한 뒤 설정에서 플랜을 확인하고 가족을 초대하면 내역과 정산을 함께 볼 수 있어요."
          guideHref="/guides/shared-ledger"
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
