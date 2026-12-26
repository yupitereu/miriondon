import { ProfileAvatar, SummaryHeroCard } from '@repo/ui-composition';
import { Badge, Button } from '@repo/ui-core';
import { ArrowDown, ArrowUp, Lock, Paperclip } from 'lucide-react';

import type { GuideSlug } from '../model/guides-content';

import { CardPerformanceCard, MiniCardPlate, type CardPerformanceItem } from '@/entities/card';
import { CategoryIcon } from '@/entities/ledger';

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
              납부 준비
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
            <Badge size="sm" variant="neutral">
              균등 분할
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
        <span className="text-[11px] text-muted-foreground tabular-nums">남은 원금 400,000원 · 4가지 선결제 방식 지원</span>
        <Button type="button" size="sm" variant="outline" tabIndex={-1} className="pointer-events-none h-7 px-2.5 text-[11px]">
          선결제
        </Button>
      </div>
    </div>

    <div className="grid grid-cols-3 gap-2 text-center text-xs tabular-nums">
      <div className="rounded-lg bg-muted p-2">
        1월 · 납부 완료<p className="mt-1 font-bold">200,000원</p>
      </div>
      <div className="rounded-lg bg-primary-tint p-2 text-primary">
        2월 · 이번 달<p className="mt-1 font-bold">200,000원</p>
      </div>
      <div className="rounded-lg bg-muted p-2">
        3월 · 마지막<p className="mt-1 font-bold">200,000원</p>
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
  <div className="space-y-2.5 rounded-2xl border border-border bg-card/95 p-3.5 shadow-xs sm:p-4">
    <CardPerformanceCard card={DEMO_PERFORMANCE_CARD} />
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-border bg-muted/35 px-3 py-2 text-xs tabular-nums">
      <span className="font-semibold text-muted-foreground">이번 달 받은 혜택</span>
      <span className="inline-flex items-center gap-2">
        <span className="inline-flex items-baseline gap-1">
          <span className="text-[11px] text-muted-foreground">할인</span>
          <strong className="font-bold text-positive">12,000원</strong>
        </span>
        <span aria-hidden="true" className="text-border-strong">
          ·
        </span>
        <span className="inline-flex items-baseline gap-1">
          <span className="text-[11px] text-muted-foreground">적립</span>
          <strong className="font-bold text-primary">3,200P</strong>
        </span>
      </span>
    </div>
  </div>
);

const SharedLedgerVisual = () => (
  <div className="space-y-3 rounded-2xl border border-border bg-card/95 p-3.5 shadow-xs sm:p-4">
    <div className="flex items-center justify-between gap-2 rounded-xl bg-muted/40 px-3 py-2.5">
      <div className="flex items-center gap-2">
        <div className="flex -space-x-1.5">
          <ProfileAvatar name="민지" color="wine" className="size-7 ring-2 ring-card" />
          <ProfileAvatar name="준호" color="indigo" className="size-7 ring-2 ring-card" />
          <ProfileAvatar name="하은" variant="non-member" className="size-7 ring-2 ring-card" />
        </div>
        <div className="text-xs">
          <p className="font-bold text-foreground">우리집 가계부</p>
          <p className="text-[11px] text-muted-foreground">참여 2명 · 미참여 1명</p>
        </div>
      </div>
      <Badge size="sm" variant="positive">
        가족 · 공동 관리
      </Badge>
    </div>

    <dl className="space-y-2.5 px-2 text-sm tabular-nums">
      <div className="flex justify-between">
        <dt>민지(소유자) · 장보기</dt>
        <dd>80,000원</dd>
      </div>
      <div className="flex justify-between">
        <dt>준호(공동 관리) · 외식</dt>
        <dd>40,000원</dd>
      </div>
      <div className="flex justify-between">
        <dt>하은(미참여) · 교통·학원</dt>
        <dd>30,000원</dd>
      </div>
      <div className="flex justify-between border-t border-border pt-2.5 font-bold text-primary">
        <dt>이번 달 지출</dt>
        <dd>150,000원</dd>
      </div>
    </dl>

    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2 rounded-xl border border-border/70 bg-muted/35 px-3 py-2 text-xs">
        <span className="font-semibold text-foreground">하은 주택청약 · 체크카드</span>
        <Badge size="sm" variant="positive">
          초대 없이 관리
        </Badge>
      </div>
      <div className="flex items-center justify-between gap-2 rounded-xl border border-border/70 bg-muted/35 px-3 py-2 text-xs">
        <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
          <Lock aria-hidden="true" className="size-3.5 text-muted-foreground" />
          민지 개인 투자 계좌
        </span>
        <Badge size="sm" variant="neutral">
          비공개 · 본인만 열람
        </Badge>
      </div>
    </div>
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
    <div className="flex items-center justify-between gap-2 font-bold">
      <span className="flex items-center gap-2">
        <img src="/kkuli.webp" alt="" className="size-8 object-contain" />
        AI 비서 꿀이 · 실행·검토 예시
      </span>
      <Badge size="sm" variant="warning">
        승인 전 미반영
      </Badge>
    </div>
    <p className="ml-auto w-fit max-w-[92%] rounded-2xl rounded-tr-sm bg-primary px-3 py-2 text-xs text-primary-foreground sm:text-sm">
      11월_카드이용내역.csv 정리해 주고, 최근 3개월 내역에서 빠진 고정 지출 후보도 찾아 줘.
    </p>
    <div className="space-y-2 rounded-2xl rounded-tl-sm bg-muted px-3.5 py-2.5 text-xs sm:text-sm">
      <p className="font-semibold text-foreground">지출 14건(중복 1건 제외)과 고정 지출 후보 2건을 준비했어요. 검토 화면에서 확인 후 한 번에 반영하세요.</p>
      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
        <Badge size="sm" variant="neutral">
          결제 캡처 · CSV · 영수증 · 급여명세서
        </Badge>
        <Badge size="sm" variant="neutral">
          납부·선결제·1/N 회수
        </Badge>
        <Badge size="sm" variant="positive">
          개인·공통 규칙 기억
        </Badge>
      </div>
    </div>
    <div aria-hidden="true" className="flex items-center gap-2 rounded-xl border border-border/80 bg-background px-3 py-2 text-xs">
      <span className="truncate text-muted-foreground">대화하듯 요청하거나 파일을 첨부하세요</span>
      <span className="ml-auto inline-flex size-7 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
        <Paperclip aria-hidden="true" className="size-3.5" />
      </span>
      <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
        <ArrowUp aria-hidden="true" className="size-3.5" />
      </span>
    </div>
  </div>
);
const NoBankLinkBudgetVisual = () => (
  <div className="space-y-3 rounded-2xl border border-border bg-card p-4 text-xs shadow-xs">
    <div className="flex items-center justify-between gap-2 border-b border-border/70 pb-2.5">
      <span className="font-bold text-foreground">미리온돈 보안·암호화</span>
      <Badge size="sm" variant="wine">
        필드 암호화
      </Badge>
    </div>

    <div className="grid grid-cols-2 gap-2.5">
      <div className="space-y-1.5 rounded-xl bg-muted/45 p-3">
        <p className="font-bold text-muted-foreground">금융 자격증명</p>
        <p className="text-[11px] leading-relaxed text-muted-foreground break-keep">· 은행 비밀번호 무수집</p>
        <p className="text-[11px] leading-relaxed text-muted-foreground break-keep">· 공동인증서 연동 없음</p>
        <p className="text-[11px] leading-relaxed text-muted-foreground break-keep">· 비공개 자산 열람 차단</p>
      </div>
      <div className="space-y-1.5 rounded-xl border border-primary/25 bg-primary-tint/35 p-3">
        <p className="font-bold text-primary">저장 데이터 보호</p>
        <p className="text-[11px] leading-relaxed text-foreground break-keep">· 금액·잔액·예산·거래명 암호화</p>
        <p className="text-[11px] leading-relaxed text-foreground break-keep">· 자산·카드·개인정보 개별 보호</p>
        <p className="text-[11px] leading-relaxed text-foreground break-keep">· KMS 분리 · AAD 위·변조 검증</p>
      </div>
    </div>
  </div>
);

const DataIntegrityVisual = () => (
  <div className="space-y-3 rounded-2xl border border-border bg-card p-4 text-xs shadow-xs">
    <div className="flex items-center justify-between gap-2 border-b border-border/70 pb-2.5">
      <span className="font-bold text-foreground">자동 수집 vs 확인 후 확정</span>
      <Badge size="sm" variant="positive">
        데이터 정합성
      </Badge>
    </div>

    <div className="grid grid-cols-2 gap-2.5">
      <div className="space-y-1.5 rounded-xl bg-muted/45 p-3">
        <p className="font-bold text-muted-foreground">알림·단축어 자동 입력</p>
        <p className="text-[11px] leading-relaxed text-muted-foreground break-keep">· 할인·포인트 차액 오차</p>
        <p className="text-[11px] leading-relaxed text-muted-foreground break-keep">· 취소 누락·중복 적재</p>
        <p className="text-[11px] leading-relaxed text-muted-foreground break-keep">· 실사용자·분류 정보 누락</p>
      </div>
      <div className="space-y-1.5 rounded-xl border border-positive/25 bg-positive-tint/35 p-3">
        <p className="font-bold text-positive">미리온돈</p>
        <p className="text-[11px] leading-relaxed text-foreground break-keep">· 실결제액 검토 후 확정</p>
        <p className="text-[11px] leading-relaxed text-foreground break-keep">· 중복 후보 사전 제외</p>
        <p className="text-[11px] leading-relaxed text-foreground break-keep">· 상태 변경 시 잔액 반영</p>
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
    case 'data-integrity-vs-auto-input':
      return <DataIntegrityVisual />;
  }
};
