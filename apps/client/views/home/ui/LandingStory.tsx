import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

const guides: Record<string, [string, string]> = {
  why: ['ai-assistant', '캡처와 파일로 AI 가계부 쓰는 법'],
  cardDemo: ['data-integrity-vs-auto-input', '카드 내역 중복과 누락 확인하기'],
  funds: ['card-budget', '신용카드 결제일에 맞춰 카드값 준비하기'],
  cashCheck: ['fixed-expenses', '월세와 통신비를 고정 지출로 등록하기'],
  split: ['split-bill', '더치페이 후 친구별로 받을 돈 기록하기'],
  performance: ['card-performance', '신용카드 전월 실적과 혜택 확인하기'],
  installments: ['installments', '할부 등록과 월별 청구액 확인 방법'],
  sharedFamily: ['shared-ledger', '부부 공동 가계부에 가족 초대하기'],
  security: ['no-bank-link-budget', '계좌 연동 없이 가계부 시작하기']
};

const backgrounds = {
  clear: 'bg-transparent',
  plain: 'bg-white dark:bg-background',
  mint: 'bg-positive-tint/35 dark:bg-positive-tint/60',
  lavender: 'bg-primary-tint/35 dark:bg-primary-tint/55'
};

type StoryProps = {
  id: string;
  tone?: keyof typeof backgrounds;
  eyebrow: string;
  title: ReactNode;
  children: ReactNode;
  example: ReactNode;
  centered?: boolean;
  reverse?: boolean;
  grouped?: boolean;
};

export const LandingStory = ({ id, tone = 'plain', eyebrow, title, children, example, centered = false, reverse = false, grouped = false }: StoryProps) => (
  <section id={id} className={`scroll-mt-16 ${grouped ? 'py-10 lg:py-14' : 'py-16 sm:py-20 lg:py-[105px]'} ${backgrounds[tone]}`}>
    <div className={`mx-auto w-[min(1120px,90%)] ${centered ? 'space-y-10' : 'grid items-center gap-y-9 lg:grid-cols-2 lg:gap-x-[7%]'}`}>
      <div className={`min-w-0 break-keep ${centered ? 'text-center' : 'max-lg:mx-auto max-lg:w-full max-lg:max-w-2xl'}`}>
        <span className="mb-4 block text-base font-bold text-positive">{eyebrow}</span>
        <h2 className="text-balance text-[clamp(1.5rem,7.2vw,2.5rem)] font-extrabold leading-[1.25] tracking-[-0.052em] lg:text-[clamp(2rem,3.3vw,2.75rem)]">{title}</h2>
        <div className="mt-5 space-y-3.5 text-base [&>p]:text-balance [&_small]:text-balance leading-[1.75] tracking-[-0.018em] text-muted-foreground sm:text-[17px] [&_strong]:font-bold [&_strong]:text-foreground [&_b]:text-foreground [&_small]:block [&_small]:text-sm">
          {children}
        </div>
        {guides[id] && (
          <Link className="mt-3 inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-primary underline-offset-4 hover:underline" href={`/guides/${guides[id][0]}`}>
            {guides[id][1]}
            <ChevronRight aria-hidden className="size-4 shrink-0" />
          </Link>
        )}
      </div>
      <div
        className={`min-w-0 [&_p]:break-keep [&_p]:text-balance [&_small]:break-keep [&_small]:text-balance [&_[role=note]>div]:text-balance max-lg:mx-auto max-lg:w-full ${reverse ? 'lg:col-start-1 lg:row-start-1' : ''} ${centered ? 'mx-auto max-w-3xl' : 'max-lg:max-w-2xl'}`}
      >
        {example}
      </div>
    </div>
  </section>
);
