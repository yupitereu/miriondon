import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

const guides: Record<string, [string, string]> = {
  why: ['ai-assistant', '꿀이에게 카드 내역 보내고 검토해서 저장하기'],
  cardDemo: ['data-integrity-vs-auto-input', '빠진 지출 찾고 중복 없이 수정하기'],
  remember: ['ai-rules', '꿀이가 참고할 우리 집 분류 기준 저장하기'],
  funds: ['card-budget', '신용카드값 옮기고 납부 상태 바꾸기'],
  cashCheck: ['balances', '통장 잔액과 앞으로 빠질 돈 확인하기'],
  split: ['split-bill', '친구별로 나누고 받은 돈만 회수 처리하기'],
  cards: ['card-search', '검색에 없는 카드 찾기'],
  performance: ['card-performance', '카드 실적과 적용 혜택 확인하기'],
  benefits: ['card-benefits', '할인과 적립을 한 거래에 기록하기'],
  installments: ['installments', '할부 등록하고 월별로 나갈 돈 확인하기'],
  family: ['family-records', '혼자서 가족 통장과 지출 관리하기'],
  sharedFamily: ['shared-ledger', '부부·가족을 공동 가계부에 초대하기'],
  pricing: ['ai-credits', '플랜과 남은 AI 크레딧 확인하기'],
  security: ['no-bank-link-budget', '빈 가계부 만들고 첫 통장 등록하기']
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
