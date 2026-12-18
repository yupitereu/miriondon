'use client';

import { ProfileAvatar, SummaryHeroCard } from '@repo/ui-composition';
import { Badge, Button } from '@repo/ui-core';
import { ArrowDown } from 'lucide-react';

import type { GuideSlug } from '@/previews/guides/guides-content';
import { CardPerformanceCard, type CardPerformanceItem } from '@/shared/CardPerformanceCard';
import { CategoryIcon } from '@/shared/CategoryIcon';
import { MiniCardPlate } from '@/shared/MiniCardPlate';

const DEMO_PERFORMANCE_CARD: CardPerformanceItem = {
  id: 'guide-demo-card',
  name: '생활비 카드 예시',
  issuer: '신한카드',
  last4: '4821',
  kind: 'credit',
  totalAmount: 270000,
  meta: '결제일 14일 · 예정 지출 55,000원 포함',
  tiers: [
    { step: 1, threshold: 300000, benefits: [{ name: '월 할인 한도', limit: '10,000원' }] },
    { step: 2, threshold: 500000, benefits: [{ name: '월 할인 한도', limit: '20,000원' }] },
    { step: 3, threshold: 1000000, benefits: [{ name: '월 할인 한도', limit: '30,000원' }] }
  ],
  rules: [
    {
      id: 'monthly',
      title: '12월 예상 실적',
      periodCaption: '12월 1일~31일 · 1월 혜택 기준',
      currentAmount: 270000,
      tiers: [
        { step: 1, threshold: 300000, benefits: [{ name: '생활 할인', limit: '10,000원' }] },
        { step: 2, threshold: 500000, benefits: [{ name: '생활 할인', limit: '20,000원' }] },
        { step: 3, threshold: 1000000, benefits: [{ name: '생활 할인', limit: '30,000원' }] }
      ]
    },
    {
      id: 'annual',
      title: '연간 실적',
      periodCaption: '2026.01.01~2026.12.31',
      currentAmount: 4250000,
      tiers: [{ step: 1, threshold: 6000000, benefits: [{ name: '연회비 캐시백', limit: '15,000원' }] }]
    }
  ]
};

const CardBudgetVisual = () => (
  <div className="space-y-3 rounded-2xl border border-border bg-card/95 p-3.5 shadow-xs sm:p-4">
    <div className="flex flex-wrap items-center justify-between gap-1 border-b border-border pb-3 text-sm font-bold">
      <span>이번 달 카드값 · 3건</span>
      <span>80,000원</span>
    </div>
    <dl className="space-y-3 text-sm tabular-nums">
      <div className="flex flex-wrap items-center justify-between gap-1 text-muted-foreground">
        <dt className="flex items-center gap-2">
          <Badge size="sm" variant="positive">
            납부 대기
          </Badge>
          주유비
        </dt>
        <dd>30,000원</dd>
      </div>
      {[
        { name: '마트 장보기', amount: '32,000원' },
        { name: '저녁 식사', amount: '18,000원' }
      ].map(({ name, amount }) => (
        <div key={name} className="flex flex-wrap items-center justify-between gap-1">
          <dt className="flex items-center gap-2">
            <Badge size="sm" variant="wine">
              납부 준비 필요
            </Badge>
            {name}
          </dt>
          <dd>{amount}</dd>
        </div>
      ))}
      <div className="flex flex-wrap items-center justify-between gap-1 rounded-xl bg-primary-tint px-3 py-3 font-bold text-primary">
        <dt>더 옮길 금액 · 2건</dt>
        <dd className="text-lg">50,000원</dd>
      </div>
    </dl>
  </div>
);

const InstallmentsVisual = () => (
  <div className="space-y-3 rounded-2xl border border-border bg-card/95 p-3.5 shadow-xs sm:p-4">
    <div className="space-y-2.5 rounded-xl border border-border/80 bg-card p-3.5">
      <div className="flex items-center gap-2.5">
        <MiniCardPlate issuer="현대카드" last4="9921" kind="credit" size="sm" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-bold text-foreground">노트북 구매</span>
            <Badge size="sm" variant="wine">
              2/3회차
            </Badge>
          </div>
          <p className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">생활비 카드 예시 · 총 600,000원 (무이자)</p>
        </div>
        <div className="text-right tabular-nums">
          <p className="text-sm font-extrabold text-expense">200,000원</p>
          <p className="text-[10px] text-muted-foreground">이번 달 청구</p>
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 border-t border-border/70 pt-2.5">
        <span className="text-[11px] text-muted-foreground tabular-nums">남은 원금 400,000원</span>
        <Button type="button" size="sm" variant="outline" tabIndex={-1} className="pointer-events-none h-7 px-2.5 text-[11px]">
          선결제
        </Button>
      </div>
    </div>

    <div className="grid grid-cols-3 gap-2 text-center text-xs tabular-nums">
      <div className="rounded-lg bg-muted p-2">
        1월 · 납부 완료<p className="mt-1 font-bold">20만원</p>
      </div>
      <div className="rounded-lg bg-primary-tint p-2 text-primary">
        2월 · 이번 달<p className="mt-1 font-bold">20만원</p>
      </div>
      <div className="rounded-lg bg-muted p-2">
        3월 · 마지막<p className="mt-1 font-bold">20만원</p>
      </div>
    </div>
  </div>
);
const FixedExpensesVisual = () => (
  <div className="space-y-3 rounded-2xl border border-border bg-card p-4 shadow-xs">
    <SummaryHeroCard
      density="compact"
      radius="2xl"
      padding="spacious"
      title="남은 생활비"
      titleAs="span"
      value="1,030,000원"
      items={[
        { label: '이번 달 예산', value: '1,500,000원' },
        { label: '예정된 고정 지출', value: '−470,000원' }
      ]}
    />
    <dl className="space-y-2 px-1 text-sm tabular-nums">
      <div className="flex justify-between">
        <dt>매월 10일 · 통신비</dt>
        <dd>50,000원</dd>
      </div>
      <div className="flex justify-between">
        <dt>매월 25일 · 월세</dt>
        <dd>420,000원</dd>
      </div>
    </dl>
  </div>
);
const CardPerformanceVisual = () => (
  <div className="rounded-2xl border border-border bg-card/95 p-3.5 shadow-xs sm:p-4">
    <CardPerformanceCard card={DEMO_PERFORMANCE_CARD} />
  </div>
);

const SharedLedgerVisual = () => (
  <div className="space-y-3 rounded-2xl border border-border bg-card/95 p-3.5 shadow-xs sm:p-4">
    <div className="flex items-center justify-between gap-2 rounded-xl bg-muted/40 px-3 py-2.5">
      <div className="flex items-center gap-2">
        <div className="flex -space-x-1.5">
          <ProfileAvatar name="민지" color="wine" className="size-7 ring-2 ring-card" />
          <ProfileAvatar name="준호" color="indigo" className="size-7 ring-2 ring-card" />
        </div>
        <div className="text-xs">
          <p className="font-bold text-foreground">우리집 가계부</p>
          <p className="text-[11px] text-muted-foreground">구성원 2명 참여 중</p>
        </div>
      </div>
      <Badge size="sm" variant="positive">
        공동 관리
      </Badge>
    </div>

    <dl className="space-y-3 px-2 text-sm tabular-nums">
      <div className="flex justify-between">
        <dt>민지 · 장보기</dt>
        <dd>80,000원</dd>
      </div>
      <div className="flex justify-between">
        <dt>준호 · 외식</dt>
        <dd>40,000원</dd>
      </div>
      <div className="flex justify-between border-t border-border pt-3 font-bold text-primary">
        <dt>이번 달 지출</dt>
        <dd>120,000원</dd>
      </div>
    </dl>
  </div>
);
const SplitBillVisual = () => (
  <div className="rounded-2xl bg-card p-3 shadow-xs">
    <div className="space-y-2 rounded-xl border border-border/80 bg-card p-3">
      <div className="flex items-center gap-2.5">
        <CategoryIcon iconKey="utensils" withChip size="sm" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-bold text-foreground">11.22 모임 저녁 대신 결제</p>
          <p className="text-[11px] text-muted-foreground">신한카드 · 4인 1/N 정산</p>
        </div>
        <span className="shrink-0 text-sm font-extrabold text-foreground tabular-nums">120,000원</span>
      </div>

      <dl className="space-y-1 border-t border-border pt-2 text-xs tabular-nums">
        <div className="flex justify-between">
          <dt>민지</dt>
          <dd>20,000원</dd>
        </div>
        <div className="flex justify-between">
          <dt>준호</dt>
          <dd>40,000원</dd>
        </div>
        <div className="flex justify-between">
          <dt>지수</dt>
          <dd>30,000원</dd>
        </div>
      </dl>
      <div className="flex justify-center">
        <ArrowDown aria-hidden="true" className="size-3.5 text-muted-foreground" />
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-lg bg-muted/45 px-2.5 py-2">
          <span className="block text-[10px] text-muted-foreground">내 몫</span>
          <span className="mt-0.5 block text-sm font-extrabold text-expense tabular-nums">30,000원</span>
        </div>
        <div className="rounded-lg bg-primary-tint/55 px-2.5 py-2">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[10px] text-primary">받을 돈 합계</span>
            <Badge size="sm" variant="warning">
              미회수
            </Badge>
          </div>
          <span className="mt-0.5 block text-sm font-extrabold text-primary tabular-nums">90,000원</span>
        </div>
      </div>
    </div>
  </div>
);

const AiAssistantVisual = () => (
  <div className="space-y-3 rounded-2xl border border-border bg-card p-4 text-sm leading-relaxed shadow-xs">
    <div className="flex items-center gap-2 font-bold">
      <img src="/kkuli.webp" alt="" className="size-8 object-contain" />
      AI 비서 꿀이 · 대화 예시
    </div>
    <p className="ml-auto w-fit max-w-[90%] rounded-2xl rounded-tr-sm bg-primary px-3 py-2 text-primary-foreground">이번 달에 식비로 얼마 썼어?</p>
    <p className="w-fit rounded-2xl rounded-tl-sm bg-muted px-3 py-2">지금까지 식비로 15만원을 썼어요.</p>
    <p className="ml-auto w-fit max-w-[90%] rounded-2xl rounded-tr-sm bg-primary px-3 py-2 text-primary-foreground">아, 오늘 점심값도 적어 줘.</p>
    <p className="w-fit rounded-2xl rounded-tl-sm bg-muted px-3 py-2">어디에서 얼마를 쓰셨나요? 결제수단도 알려 주세요.</p>
  </div>
);
const NoBankLinkBudgetVisual = () => (
  <div className="space-y-3 rounded-2xl border border-border bg-card p-4 text-xs shadow-xs">
    <div className="flex items-center justify-between gap-2 border-b border-border/70 pb-2.5">
      <span className="font-bold text-foreground">방식 한눈에 비교</span>
      <Badge size="sm" variant="wine">
        비연동 · 선차감형
      </Badge>
    </div>

    <div className="grid grid-cols-2 gap-2.5">
      <div className="space-y-1.5 rounded-xl bg-muted/45 p-3">
        <p className="font-bold text-muted-foreground">자동 연동형 앱</p>
        <p className="text-[11px] leading-relaxed text-muted-foreground break-keep">· 공동인증서·계좌 연동 필요</p>
        <p className="text-[11px] leading-relaxed text-muted-foreground break-keep">· 결제 승인 실시간 수집</p>
        <p className="text-[11px] leading-relaxed text-muted-foreground break-keep">· 결제일 기준 지출 체감</p>
      </div>
      <div className="space-y-1.5 rounded-xl border border-primary/25 bg-primary-tint/35 p-3">
        <p className="font-bold text-primary">미리온돈</p>
        <p className="text-[11px] leading-relaxed text-foreground break-keep">· 계좌 비밀번호 연동 불필요</p>
        <p className="text-[11px] leading-relaxed text-foreground break-keep">· 카드값·할부 즉시 선차감</p>
        <p className="text-[11px] leading-relaxed text-foreground break-keep">· 파일·AI 대화로 확인 후 저장</p>
      </div>
    </div>
  </div>
);

export const GuideVisualMockup = ({ slug }: { slug: GuideSlug }) => {
  switch (slug) {
    case 'card-budget':
      return <CardBudgetVisual />;
    case 'fixed-expenses':
      return <FixedExpensesVisual />;
    case 'installments':
      return <InstallmentsVisual />;
    case 'card-performance':
      return <CardPerformanceVisual />;
    case 'shared-ledger':
      return <SharedLedgerVisual />;
    case 'split-bill':
      return <SplitBillVisual />;
    case 'ai-assistant':
      return <AiAssistantVisual />;
    case 'no-bank-link-budget':
      return <NoBankLinkBudgetVisual />;
  }
};
