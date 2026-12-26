import { SummaryHeroCard } from '@repo/ui-composition';
import { Badge } from '@repo/ui-core';
import { Check, CreditCard } from 'lucide-react';

import { renderLandingNumbers } from './landing-numbers';

const HERO_PROMISES = ['금융 연동·인증서 없이 시작', '카드사별 이용기간·선결제 계산', '혼자 무료로 시작'];

const SUMMARY_ITEMS = [
  { label: '수입', value: '4,200,000원' },
  { label: '예산', value: '4,380,000원' },
  { label: '지출', value: '2,960,000원' }
];

export const LandingHero = () => (
  <section className="relative overflow-hidden">
    <div
      aria-hidden="true"
      className="pointer-events-none absolute -top-24 left-1/2 h-105 w-190 -translate-x-1/2 rounded-full bg-linear-to-tr from-primary/12 via-primary-tint/55 to-brand-secondary/10 blur-3xl"
    />

    <div className="relative mx-auto grid w-full max-w-5xl grid-cols-1 items-center gap-10 px-4 pt-12 pb-16 sm:px-6 sm:pt-16 sm:pb-24 md:grid-cols-[0.8fr_1.2fr] md:gap-6 lg:grid-cols-[1.06fr_0.94fr] lg:gap-14 lg:pt-24 lg:pb-28">
      <div className="space-y-6">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-primary-tint/90 px-3.5 py-1.5 text-xs font-semibold text-primary ring-1 ring-inset ring-primary/15">
          <CreditCard aria-hidden="true" className="size-3.5" />
          카드값·할부·순생활비를 맞추는 정산 가계부
        </span>

        <h1 className="text-[32px] font-extrabold leading-[1.18] tracking-[-0.03em] text-foreground break-keep sm:text-[42px] lg:text-[46px]">
          나갈 돈 <span className="text-primary">미리</span> 뺀,
          <br />
          <span className="text-brand-secondary">온</span>전한 내 <span className="text-brand-secondary">돈</span>
        </h1>

        <p className="max-w-md text-[15px] leading-[1.65] text-muted-foreground break-keep sm:text-base">
          통장 잔액에 속지 마세요. 카드 결제일·할부·고정지출·대납금까지 얽힌 흐름을 미리 계산해, 계좌에 옮길 돈과 지금 써도 되는 진짜 남은 예산만 보여줘요.
        </p>

        <ul className="flex flex-col gap-2 pt-1 text-xs font-medium text-muted-foreground sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-5 md:flex-col md:items-start lg:flex-row lg:items-center">
          {HERO_PROMISES.map((promise) => (
            <li key={promise} className="inline-flex items-center gap-1.5">
              <span className="inline-flex size-4 items-center justify-center rounded-full bg-primary/10 text-primary">
                <Check aria-hidden="true" className="size-2.5" />
              </span>
              {promise}
            </li>
          ))}
        </ul>
      </div>

      <div className="relative">
        <div aria-hidden="true" className="pointer-events-none absolute -inset-3 rounded-[28px] bg-linear-to-br from-primary/15 via-transparent to-brand-secondary/15 blur-xl" />
        <div className="relative flex flex-col gap-3 rounded-3xl border border-border/80 bg-card/95 p-4 shadow-[0_24px_60px_-24px_rgba(106,41,82,0.22)] backdrop-blur-sm sm:p-5">
          <SummaryHeroCard density="compact" radius="2xl" padding="spacious" title="남은 생활비" titleAs="span" value="1,420,000원" items={SUMMARY_ITEMS} className="shadow-sm" />

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div className="rounded-2xl bg-muted/55 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-muted-foreground">결제 계좌로 옮길 돈</span>
                <Badge size="sm" variant="wine">
                  납부 준비
                </Badge>
              </div>
              <p className="mt-1.5 text-lg font-extrabold tracking-tight text-foreground tabular-nums">482,300원</p>
              <p className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">{renderLandingNumbers('KB국민ONE 통장 · 12.14 출금')}</p>
            </div>

            <div className="rounded-2xl bg-muted/55 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-muted-foreground">이번 달 카드 실적</span>
                <span className="text-[11px] font-bold text-primary tabular-nums">{renderLandingNumbers('96%')}</span>
              </div>
              <p className="mt-1.5 text-lg font-extrabold tracking-tight text-foreground tabular-nums">480,000원</p>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-background">
                <div className="h-full w-[96%] rounded-full bg-primary" />
              </div>
              <p className="mt-1 text-[10px] text-muted-foreground tabular-nums">{renderLandingNumbers('1단계까지 20,000원 남음')}</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  </section>
);
