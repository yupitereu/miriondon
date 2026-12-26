import { Badge } from '@repo/ui-core';

import { renderLandingNumbers } from './landing-numbers';

const PAIN_POINTS = [
  {
    tag: '잔액 착시',
    problem: '통장에 200만원 있는데, 다음 달 카드값과 자동이체가 130만원…',
    solution: '지출마다 납부 준비·대기·완료로 나눠 챙기니, 결제 계좌에 옮길 돈과 진짜 남은 예산이 바로 갈려요.'
  },
  {
    tag: '할부·실적 왜곡',
    problem: '할부 선결제하면 남은 회차가 꼬이고, 카드사별 실적 기준도 제각각이에요.',
    solution: '카드사별 이용기간·선결제 방식과 전월·3개월·연간 다중 실적 조건을 그대로 반영해 자동 집계해요.'
  },
  {
    tag: '대납·입력 피로',
    problem: '모임비·경비를 대신 내면 월 생활비가 망가지고, 매번 수동 입력도 번거로워요.',
    solution: '내 몫과 받을 돈을 나눠 순생활비만 정산하고, 카드 내역·급여명세서 파일은 AI가 검토용 초안으로 정리해요.'
  }
];

export const LandingPainPoints = () => (
  <section className="bg-muted/35 py-16 sm:py-24">
    <div className="mx-auto w-full max-w-5xl px-4 sm:px-6">
      <div className="mx-auto max-w-3xl space-y-2 text-center">
        <p className="text-xs font-bold tracking-wide text-primary">자동 연동 가계부로도 왜 돈이 안 맞을까요?</p>
        <h2 className="text-2xl font-extrabold tracking-tight text-foreground break-keep sm:text-3xl">
          <span className="inline-block">기록만으로는 풀리지 않는</span> <span className="inline-block">{renderLandingNumbers('3가지 정산 문제')}</span>
        </h2>
      </div>

      <div className="mt-10 grid grid-cols-1 gap-4 md:grid-cols-3">
        {PAIN_POINTS.map((point) => (
          <article key={point.tag} className="flex flex-col justify-between gap-5 rounded-3xl bg-card p-6 shadow-[0_10px_32px_-20px_rgba(15,23,42,0.16)] ring-1 ring-inset ring-border/70">
            <div className="space-y-3">
              <Badge variant="wine" className="font-bold">
                {point.tag}
              </Badge>
              <p className="text-[15px] font-bold leading-snug text-foreground break-keep">“{renderLandingNumbers(point.problem)}”</p>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground break-keep sm:text-[13px]">{renderLandingNumbers(point.solution)}</p>
          </article>
        ))}
      </div>
    </div>
  </section>
);
