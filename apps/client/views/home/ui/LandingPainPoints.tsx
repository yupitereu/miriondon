import { Badge } from '@repo/ui-core';

const PAIN_POINTS = [
  {
    tag: '잔액 착시',
    problem: '통장에 200만원 있는데, 다음 달 카드값이 130만원…',
    solution: '쓴 카드값을 바로 떼어 두니, 지금 마음 편히 써도 되는 돈만 정확히 보여요.'
  },
  {
    tag: '복잡한 실적',
    problem: '카드마다 전월·직전 3개월·연간 실적, 할부까지 너무 헷갈려요.',
    solution: '다중 실적 기간과 월별 할부 청구 예정표까지 한곳에서 자동 집계해요.'
  },
  {
    tag: '입력 귀찮음',
    problem: '가계부 매번 손으로 적기 귀찮아서 3일 만에 포기해요.',
    solution: '영수증·급여명세서 파일이나 카드사 이용내역 업로드 한 번이면 AI가 초안을 채워드려요.'
  }
];

export const LandingPainPoints = () => (
  <section className="bg-muted/35 py-16 sm:py-24">
    <div className="mx-auto w-full max-w-5xl px-4 sm:px-6">
      <div className="mx-auto max-w-xl space-y-2 text-center">
        <p className="text-xs font-bold tracking-wide text-primary">왜 매달 통장이 빠듯할까요?</p>
        <h2 className="text-2xl font-extrabold tracking-tight text-foreground break-keep sm:text-3xl">
          기존 가계부가 놓치고 있던
          <br className="sm:hidden" /> 3가지 고민
        </h2>
      </div>

      <div className="mt-10 grid grid-cols-1 gap-4 md:grid-cols-3">
        {PAIN_POINTS.map((point) => (
          <article key={point.tag} className="flex flex-col justify-between gap-5 rounded-3xl bg-card p-6 shadow-[0_10px_32px_-20px_rgba(15,23,42,0.16)] ring-1 ring-inset ring-border/70">
            <div className="space-y-3">
              <Badge variant="wine" className="font-bold">
                {point.tag}
              </Badge>
              <p className="text-[15px] font-bold leading-snug text-foreground break-keep">“{point.problem}”</p>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground break-keep sm:text-[13px]">{point.solution}</p>
          </article>
        ))}
      </div>
    </div>
  </section>
);
