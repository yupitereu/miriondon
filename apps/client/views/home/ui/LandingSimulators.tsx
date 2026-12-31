'use client';

import { Accordion, AccordionContent, AccordionItem, AccordionTrigger, Badge, Button, Card, CardContent, cn } from '@repo/ui-core';
import { BookText, ChevronDown } from 'lucide-react';
import { useState, type ReactNode } from 'react';

import { LandingNotice } from './LandingNotice';

import { CardPerformanceCard, MiniCardPlate } from '@/entities/card';
import { formatWon } from '@/shared/lib';

const cardName = '미리 생활카드';
const benefitGuide = [
  {
    title: '카페 · 주유 10% 청구 할인',
    description: '전월 이용 실적 30만 원 이상 시 국내 커피전문점·주유소 결제 금액의 10%를 청구 할인해요.',
    details: [
      { label: '적용 업종', value: '커피전문점, 국내 주유소(LPG 제외)' },
      { label: '월 통합 한도', value: '1단계 1만 원 · 2단계 2만 원 · 3단계 3만 원' },
      { label: '이용 조건', value: '건당 5,000원 이상 결제 시 적용' }
    ]
  },
  {
    title: '마트 1% ~ 2% 포인트 적립',
    description: '전월 실적 구간에 따라 대형마트·슈퍼마켓 결제 금액의 1% ~ 2%를 포인트로 적립해요.',
    details: [
      { label: '적립률', value: '1단계 1% · 2단계 1.5% · 3단계 2% (월 최대 30,000P)' },
      { label: '제외 대상', value: '상품권·기프트카드 구매, 임대매장 결제' }
    ]
  },
  {
    title: '전월 실적 산정 기준',
    description: '전월 1일 ~ 말일 승인 금액을 기준으로 산정하며, 이동통신 요금 자동납부 금액이 실적에 포함돼요.',
    details: [
      { label: '실적 포함', value: '국내외 일시불·할부, 이동통신 요금 자동납부' },
      { label: '실적 제외', value: '국세·지방세, 공과금, 상품권, 단기카드대출' }
    ]
  }
];
const tiers = [
  {
    step: 1,
    threshold: 300_000,
    benefits: [
      { name: '카페 · 주유', limit: '10% 할인 (월 1만 원)' },
      { name: '마트', limit: '1% 적립' }
    ]
  },
  {
    step: 2,
    threshold: 600_000,
    benefits: [
      { name: '카페 · 주유', limit: '10% 할인 (월 2만 원)' },
      { name: '마트', limit: '1.5% 적립' }
    ]
  },
  {
    step: 3,
    threshold: 1_000_000,
    benefits: [
      { name: '카페 · 주유', limit: '10% 할인 (월 3만 원)' },
      { name: '마트', limit: '2% 적립' }
    ]
  }
];
const Preview = ({ children }: { children: ReactNode }) => (
  <Card>
    <CardContent className="space-y-3 p-4 text-sm tabular-nums">{children}</CardContent>
  </Card>
);
const Amount = ({ label, value, highlight = false }: { label: string; value: number | string; highlight?: boolean }) => (
  <div className={cn('flex flex-wrap items-center justify-between gap-2', highlight && 'border-t border-border pt-3 font-semibold text-primary')}>
    <span>{label}</span>
    <strong>{typeof value === 'number' ? formatWon(value) : value}</strong>
  </div>
);

const AccountPreview = ({ name, balance, due, children }: { name: string; balance: number; due: number; children: ReactNode }) => {
  const shortage = due > balance;
  return (
    <AccordionItem value={name} className={cn('overflow-hidden rounded-xl border', shortage ? 'border-destructive/35 bg-destructive-tint/15' : 'border-border bg-card shadow-2xs')}>
      <AccordionTrigger hideChevron className="group/account flex w-full flex-col items-stretch gap-3 p-3 hover:no-underline sm:p-4">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={cn(
              'inline-flex size-7 items-center justify-center rounded-lg ring-1 ring-inset',
              shortage ? 'bg-destructive-tint text-destructive ring-destructive/20' : 'bg-primary-tint text-primary ring-primary/15'
            )}
          >
            <BookText aria-hidden className="size-3.5" />
          </span>
          <b className="text-sm">{name}</b>
          <Badge size="sm" variant={shortage ? 'destructive' : 'positive'}>
            {shortage ? formatWon(due - balance) + ' 부족' : '충분'}
          </Badge>
          <ChevronDown aria-hidden className="ml-auto size-4 text-muted-foreground transition-transform group-data-[state=open]/account:rotate-180" />
        </div>
        <dl className="grid grid-cols-2 gap-2 rounded-lg bg-muted/40 px-2 py-2.5 text-xs text-muted-foreground">
          <div className="text-left">
            <dt>현재 잔액</dt>
            <dd className="text-sm text-foreground">
              <strong>{formatWon(balance)}</strong>
            </dd>
          </div>
          <div className="border-l border-border/70 text-right">
            <dt>출금 예정액</dt>
            <dd className={cn('text-sm', shortage ? 'text-destructive' : 'text-primary')}>
              <strong>{formatWon(due)}</strong>
            </dd>
          </div>
        </dl>
        <div className={cn('flex flex-wrap items-center justify-between gap-2 px-2 text-sm font-semibold', shortage ? 'text-destructive' : 'text-primary')}>
          <span>출금 후 남을 돈</span>
          <strong className="text-lg tabular-nums">{formatWon(balance - due)}</strong>
        </div>
      </AccordionTrigger>
      <AccordionContent className="px-3 pb-3 sm:px-4">
        <div className="space-y-2 border-t border-border pt-3 text-xs">{children}</div>
      </AccordionContent>
    </AccordionItem>
  );
};

export const LandingAccountBalanceSimulator = () => {
  const [moved, setMoved] = useState(false);
  const market = 60_000;
  const rent = 400_000;
  const transfer = moved ? market : 0;
  // 이체한 금액은 잔액에서 이미 빠졌으므로 남은 이체 예정액만 더한다.
  const pending = market - transfer;
  const livingBalance = 800_000 - transfer;
  const livingDue = rent + pending;
  return (
    <Preview>
      <h3 className="font-bold">결제일 전에 통장 잔액 확인하기</h3>
      <Accordion type="multiple" defaultValue={['결제 통장', '생활비 통장']} className="space-y-3">
        <AccountPreview name="결제 통장" balance={200_000 + transfer} due={200_000 + market}>
          <p className="font-bold">미리 생활카드 · 결제 예정 내역</p>
          <Amount label="기존 카드 사용액" value={200000} />
          <Amount label="마트에서 추가로 쓴 돈" value={market} />
        </AccountPreview>
        <AccountPreview name="생활비 통장" balance={livingBalance} due={livingDue}>
          <Amount label="월세 출금 예정" value={rent} />
          {pending > 0 && <Amount label="결제 통장으로 옮길 마트값" value={pending} />}
        </AccountPreview>
      </Accordion>
      <LandingNotice complete={moved}>
        {moved ? (
          <>
            <strong>카드값 26만 원</strong>을 모두 준비했어요.
          </>
        ) : (
          <>
            마트에서 쓴 <strong>6만 원</strong>만 생활비 통장에서 결제 통장으로 옮기면 돼요.
          </>
        )}
      </LandingNotice>
      <Button className="w-full" type="button" onClick={() => setMoved(!moved)}>
        {moved ? '이체 예시 되돌리기' : '결제 통장에 6만 원 옮겨 보기'}
      </Button>
      <p className="text-xs text-muted-foreground">가계부에 기록한 잔액으로 계산한 예시예요. 실제 송금은 은행 앱에서 직접 해 주세요.</p>
    </Preview>
  );
};

export const LandingCardSearchSimulator = () => (
  <Preview>
    <div className="flex items-center gap-3">
      <MiniCardPlate issuer="미리카드" last4="1234" color="ocean" orientation="vertical" />
      <div>
        <Badge variant="neutral">AI 검색 결과 · 가상 카드 예시</Badge>
        <p className="mt-1 font-bold">{cardName}</p>
      </div>
    </div>
    <Amount label="전월 실적" value="30만 원 이상" highlight />
    <Amount label="카페 · 주유" value="10% 할인" />
    <Amount label="마트" value="1% 적립" />
    <p className="text-xs leading-relaxed text-muted-foreground">상품명이 목록에 없다면 ‘AI로 더 찾기’를 누르세요. 찾은 조건을 확인한 뒤 등록하면 돼요. AI 크레딧은 들지 않아요.</p>
  </Preview>
);

export const LandingCardPerformanceSimulator = () => {
  const [planned, setPlanned] = useState(true);
  const current = 215_000;
  const upcoming = 55_000;
  const excludedGiftCard = 100_000;
  const total = planned ? current + upcoming : current;
  const cardSpend = total + excludedGiftCard;
  return (
    <div className="space-y-4">
      <div role="group" aria-label="통신비 결제 전후 실적 비교" className="grid grid-cols-2 gap-1 rounded-2xl bg-card/80 p-1 shadow-sm ring-1 ring-border">
        {['현재 실적', '통신비 결제 후 예상 실적'].map((label, index) => {
          const forecast = index === 1;
          return (
            <Button
              key={label}
              type="button"
              aria-pressed={planned === forecast}
              variant={planned === forecast ? 'primary' : 'ghost'}
              className="h-auto min-w-0 flex-col gap-1 rounded-xl px-1 py-3 text-center whitespace-normal tabular-nums"
              onClick={() => setPlanned(forecast)}
            >
              <span className="text-xs break-keep sm:text-sm">{label}</span>
              <span className="text-lg font-extrabold">{formatWon(forecast ? current + upcoming : current)}</span>
            </Button>
          );
        })}
      </div>
      <CardPerformanceCard
        isExample
        card={{
          id: 'landing-example',
          name: cardName,
          issuer: '미리카드',
          last4: '1234',
          plateColor: 'ocean',
          plateOrientation: 'vertical',
          meta: '전월 실적 기준 · 가상 카드 예시',
          totalAmount: total,
          tiers,
          benefitGuide
        }}
        period={{ month: 1, previousMonth: 12, previousAmount: 310000 }}
        stateLabel={planned ? '예상 실적' : '현재 실적'}
        paymentSummary={
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3 text-xs tabular-nums">
            <span className="text-muted-foreground">
              총 결제 금액 <strong className="font-semibold text-foreground">{formatWon(cardSpend)}</strong>
            </span>
            <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
              <Badge variant="warning" size="sm">
                실적 제외
              </Badge>
              <span>상품권 {formatWon(excludedGiftCard)}</span>
            </span>
          </div>
        }
        performanceDetails={
          <section className="flex flex-col gap-2">
            <h3 className="text-sm font-bold text-foreground">1월 실적 반영 지출</h3>
            <ul className="divide-y divide-border/60 overflow-hidden rounded-xl border border-border bg-card px-3.5 text-xs tabular-nums">
              <li className="flex items-center justify-between gap-2 py-2.5">
                <span className="font-medium text-foreground">마트 장보기</span>
                <span className="font-semibold text-foreground">{formatWon(120_000)}</span>
              </li>
              <li className="flex items-center justify-between gap-2 py-2.5">
                <span className="font-medium text-foreground">카페 · 식사</span>
                <span className="font-semibold text-foreground">{formatWon(95_000)}</span>
              </li>
              {planned ? (
                <li className="flex items-center justify-between gap-2 py-2.5">
                  <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                    <span>통신비</span>
                    <Badge variant="neutral" size="sm">
                      예정
                    </Badge>
                  </span>
                  <span className="font-semibold text-foreground">{formatWon(upcoming)}</span>
                </li>
              ) : null}
              <li className="flex items-center justify-between gap-2 py-2.5 text-muted-foreground">
                <span className="inline-flex items-center gap-1.5">
                  <span>상품권</span>
                  <Badge variant="warning" size="sm">
                    실적 제외
                  </Badge>
                </span>
                <span className="font-medium line-through">{formatWon(excludedGiftCard)}</span>
              </li>
              <li className="flex items-center justify-between gap-2 py-2.5">
                <span className="font-bold text-foreground">인정 실적 합계</span>
                <strong className="font-extrabold text-primary">{formatWon(total)}</strong>
              </li>
            </ul>
            <p className="text-xs leading-relaxed text-muted-foreground">
              상품권·세금·무이자 할부 같은 실적 제외 항목은 총 결제 금액({formatWon(cardSpend)})에는 포함되지만 인정 실적 합계에서는 빠져요.
            </p>
          </section>
        }
      />
      <p className="text-xs leading-relaxed text-muted-foreground">
        실적 제외 항목(상품권·세금·무이자 할부 등)과 할인 거래 인정 기준(승인액 전체 / 할인 후 결제액 / 제외)을 거래별로 구분할 수 있어요.
      </p>
    </div>
  );
};

export const LandingCardBenefitSimulator = () => (
  <Preview>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="font-bold">{cardName} · 1월 받은 혜택</h3>
      <Badge variant="neutral">가상 카드 예시</Badge>
    </div>
    <div className="grid grid-cols-2 gap-2.5">
      <div className="rounded-xl bg-primary-tint/45 px-3.5 py-3">
        <p className="text-xs font-semibold text-muted-foreground">이번 달 받은 할인</p>
        <strong className="mt-1 block text-lg font-extrabold text-primary">8,000원</strong>
      </div>
      <div className="rounded-xl bg-positive-tint/45 px-3.5 py-3">
        <p className="text-xs font-semibold text-muted-foreground">이번 달 적립 포인트</p>
        <strong className="mt-1 block text-lg font-extrabold text-positive">1,200P</strong>
      </div>
    </div>
    <div className="border-t border-border pt-3">
      <p className="mb-1.5 text-xs font-bold text-muted-foreground">거래처별 합산</p>
      <ul className="divide-y divide-border/70">
        <li className="flex items-center justify-between gap-2 py-2">
          <span className="flex items-center gap-1.5">
            <span className="font-medium text-foreground">동네카페</span>
            <span className="text-xs text-muted-foreground">3건</span>
          </span>
          <strong className="text-primary">3,000원 할인</strong>
        </li>
        <li className="flex items-center justify-between gap-2 py-2">
          <span className="flex items-center gap-1.5">
            <span className="font-medium text-foreground">우리주유소</span>
            <span className="text-xs text-muted-foreground">2건</span>
          </span>
          <strong className="text-primary">5,000원 할인</strong>
        </li>
        <li className="flex items-center justify-between gap-2 py-2">
          <span className="flex items-center gap-1.5">
            <span className="font-medium text-foreground">한집마트</span>
            <span className="text-xs text-muted-foreground">2건</span>
          </span>
          <strong className="text-positive">1,200P 적립</strong>
        </li>
      </ul>
    </div>
    <p className="text-xs text-muted-foreground">같은 거래처에서 여러 번 받은 혜택도 한 줄로 합산해요. 카페·주유 월 통합 한도가 1만 원이라면 2,000원 더 할인받을 수 있다는 걸 바로 확인할 수 있어요.</p>
  </Preview>
);

const installments = [
  { name: '노트북', monthly: 100_000, monthsLeft: 3, totalRounds: 6 },
  { name: '청소기', monthly: 30_000, monthsLeft: 2, totalRounds: 5 },
  { name: '운동화', monthly: 50_000, monthsLeft: 1, totalRounds: 3 }
];

const schedule = ['이번 달', '다음 달', '다다음 달'].map((label, index) => {
  const items = installments.filter((item) => item.monthsLeft > index);
  return { label, items, total: items.reduce((sum, item) => sum + item.monthly, 0) };
});

export const LandingInstallmentSimulator = () => (
  <Preview>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="font-bold">월별 할부금</h3>
      <Badge variant="neutral">무이자 할부 3건</Badge>
    </div>
    {schedule.map(({ label, items, total }, index) => (
      <div key={label} className="space-y-2 rounded-xl bg-muted/45 p-3">
        <div className="flex items-center justify-between gap-2 border-b border-border pb-2 font-bold">
          <span>{label}</span>
          <strong className="text-lg text-primary">{formatWon(total)}</strong>
        </div>
        {items.map((item) => (
          <div key={item.name} className="flex items-center justify-between gap-2 text-sm">
            <span className="flex items-center gap-1.5 whitespace-nowrap">
              {item.name}
              <Badge size="sm" variant="neutral">
                {item.totalRounds - item.monthsLeft + index + 1}/{item.totalRounds}회
              </Badge>
            </span>
            <span className="shrink-0">{formatWon(item.monthly)}</span>
          </div>
        ))}
      </div>
    ))}
    <Amount label="이번 달 포함 남은 할부금" value={schedule.reduce((sum, month) => sum + month.total, 0)} highlight />
    <LandingNotice>
      이번 달에 운동화 할부가 끝나서 <strong>다음 달엔 5만 원 덜 내요.</strong>
    </LandingNotice>
  </Preview>
);
