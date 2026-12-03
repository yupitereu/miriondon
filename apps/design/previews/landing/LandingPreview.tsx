'use client';

import { Badge, Button, cn } from '@repo/ui-core';
import { ArrowRight, BarChart3, Check, ChevronDown, CreditCard, FileSpreadsheet, HandCoins, Landmark, Lock, ShieldCheck, Sparkles, Trash2, Users, Wallet } from 'lucide-react';
import Link from 'next/link';
import { useSyncExternalStore } from 'react';

import { MiriondonSymbol, MiriondonWordmark } from '@/shared/BrandLogo';

const subscribeNoop = () => () => {};
const getClientSearch = () => window.location.search;
const getServerSearch = () => '';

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
] as const;

const START_STEPS = [
  {
    step: '01',
    title: '가계부 이름 · 아이콘',
    description: '우리집 가계부, 개인 생활비 등 원하는 이름과 아이콘만 골라요.'
  },
  {
    step: '02',
    title: '혼자 또는 함께 쓰기',
    description: '혼자 쓰면 바로 넘어가고, 가족·배우자는 링크 하나로 간편하게 초대해요.'
  },
  {
    step: '03',
    title: '생활비 계좌 1개 등록',
    description: '주로 쓰는 계좌나 현금 1개만 넣으면 끝! 카드·예산은 시작 후 차근차근 설정해요.'
  }
] as const;

const SECURITY_ITEMS = [
  {
    icon: ShieldCheck,
    title: '은행·카드 비밀번호 요구 없음',
    description: '공동인증서나 계좌 스크래핑 없이, 내가 올린 기록만으로 안전하게 관리해요.'
  },
  {
    icon: Lock,
    title: '금융 기록 암호화 보관',
    description: '계좌·거래 등 민감한 정보는 전송 구간과 저장소 모두 암호화해 보호해요.'
  },
  {
    icon: Trash2,
    title: '업로드 파일 즉시 파기',
    description: 'AI 정리에 사용한 영수증·명세서·카드사 원본 파일은 분석 직후 서버에 남기지 않아요.'
  }
] as const;

const FAQ_ITEMS = [
  {
    q: '은행이나 카드사를 직접 연동해야 시작할 수 있나요?',
    a: '아니요. 금융 인증서나 계좌 비밀번호 연동 없이, 생활비 계좌 이름과 잔액만 가볍게 입력해 1분 만에 시작할 수 있어요. 거래 내역은 영수증·급여명세서 파일 업로드, 결제 문자, 카드사 이용내역 가져오기 중 편한 방식을 쓰시면 돼요.'
  },
  {
    q: '혼자 써도 되나요? 가족이나 부부만 쓰는 서비스인가요?',
    a: '혼자 쓰셔도 완전히 편하게 설계되어 있어요. 개인·공동 가계부를 따로 나누지 않아서 혼자 시작해 쓰다가 나중에 필요할 때 언제든 가족·배우자를 초대할 수 있어요.'
  },
  {
    q: '월 중간에 시작하면 기존 잔액 맞추기가 복잡하지 않나요?',
    a: '복잡하지 않아요. 현재 생활비 계좌 잔액을 입력하면 예정된 카드값과 고정지출을 고려해 첫 달 시작 이월금을 자동으로 역산해 맞춰드려요.'
  },
  {
    q: '신용카드가 여러 장이고 실적 기준도 제각각인데 관리되나요?',
    a: '네. 전월 1일~말일은 물론 직전 3·6·12개월 합산, 월평균, 발급일·기준월·연간 실적까지 지원하며 한 카드에 여러 실적 기준이 있어도 함께 추적할 수 있어요.'
  },
  {
    q: '외화 계좌나 금·투자 자산도 함께 관리할 수 있나요?',
    a: '네. 현금·예적금·투자·대출은 물론 외화 계좌·외화 현금·금 자산도 기준 환율과 시세로 환산해 순자산 현황에서 한눈에 볼 수 있어요.'
  }
] as const;

export const LandingPreview = () => {
  const search = useSyncExternalStore(subscribeNoop, getClientSearch, getServerSearch);

  const buildHref = (pathname: string) => (search ? `${pathname}${search}` : pathname);
  const authHref = buildHref('/preview/auth');
  const termsHref = buildHref('/preview/terms');
  const privacyHref = buildHref('/preview/privacy');

  return (
    <div className="min-h-dvh bg-background text-foreground">
      {/* 상단 고정 네비게이션 */}
      <header className="sticky top-0 z-30 border-b border-border/60 bg-background/80 backdrop-blur-lg">
        <div className="mx-auto flex h-14 w-full max-w-5xl items-center justify-between gap-3 px-4 sm:h-16 sm:px-6">
          <Link href={buildHref('/preview/landing')} className="flex shrink-0 items-center gap-2">
            <MiriondonSymbol className="size-7 shrink-0 sm:size-8" />
            <MiriondonWordmark size="sm" className="text-lg sm:text-xl" />
          </Link>

          <nav aria-label="랜딩 섹션 이동" className="hidden items-center gap-7 text-sm font-medium text-muted-foreground md:flex">
            <a href="#features" className="transition-colors hover:text-foreground">
              핵심 기능
            </a>
            <a href="#how-to-start" className="transition-colors hover:text-foreground">
              시작 방법
            </a>
            <a href="#security" className="transition-colors hover:text-foreground">
              보안
            </a>
            <a href="#faq" className="transition-colors hover:text-foreground">
              자주 묻는 질문
            </a>
          </nav>

          <div className="flex items-center gap-2">
            <Button asChild variant="ghost" size="sm">
              <Link href={authHref}>로그인</Link>
            </Button>
          </div>
        </div>
      </header>

      <main>
        {/* 1. 히어로 섹션 */}
        <section className="relative overflow-hidden">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 left-1/2 h-[420px] w-[760px] -translate-x-1/2 rounded-full bg-gradient-to-tr from-primary/12 via-primary-tint/55 to-brand-secondary/10 blur-3xl"
          />

          <div className="relative mx-auto grid w-full max-w-5xl grid-cols-1 items-center gap-10 px-4 pt-12 pb-16 sm:px-6 sm:pt-16 sm:pb-24 md:grid-cols-[0.8fr_1.2fr] md:gap-6 lg:grid-cols-[1.06fr_0.94fr] lg:gap-14 lg:pt-24 lg:pb-28">
            <div className="space-y-6">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-primary-tint/90 px-3.5 py-1.5 text-xs font-semibold text-primary ring-1 ring-inset ring-primary/15">
                <CreditCard aria-hidden="true" className="size-3.5" />
                신용카드를 체크카드처럼 쓰는 가계부
              </span>

              <h1 className="text-[32px] font-extrabold leading-[1.18] tracking-[-0.03em] text-foreground break-keep sm:text-[42px] lg:text-[46px]">
                나갈 돈 <span className="text-primary">미리</span> 뺀,
                <br />
                <span className="text-brand-secondary">온</span>전한 내 <span className="text-brand-secondary">돈</span>
              </h1>

              <p className="max-w-md text-[15px] leading-[1.65] text-muted-foreground break-keep sm:text-base">
                통장 잔액에 속지 마세요. 쓴 카드값·할부·고정지출을 미리 떼어 두고, 지금 마음 편히 써도 되는 진짜 남은 예산만 보여드려요.
              </p>

              <ul className="flex flex-col gap-2 pt-1 text-xs font-medium text-muted-foreground sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-5 md:flex-col md:items-start lg:flex-row lg:items-center">
                <li className="inline-flex items-center gap-1.5">
                  <span className="inline-flex size-4 items-center justify-center rounded-full bg-primary/10 text-primary">
                    <Check aria-hidden="true" className="size-2.5" />
                  </span>
                  계좌 1개만 등록하면 바로 시작
                </li>
                <li className="inline-flex items-center gap-1.5">
                  <span className="inline-flex size-4 items-center justify-center rounded-full bg-primary/10 text-primary">
                    <Check aria-hidden="true" className="size-2.5" />
                  </span>
                  공인인증서·연동 불필요
                </li>
                <li className="inline-flex items-center gap-1.5">
                  <span className="inline-flex size-4 items-center justify-center rounded-full bg-primary/10 text-primary">
                    <Check aria-hidden="true" className="size-2.5" />
                  </span>
                  혼자 · 가족 모두 무료
                </li>
              </ul>
            </div>

            {/* 히어로 제품 프리뷰 카드 */}
            <div className="relative">
              <div aria-hidden="true" className="pointer-events-none absolute -inset-3 rounded-[28px] bg-gradient-to-br from-primary/15 via-transparent to-brand-secondary/15 blur-xl" />
              <div className="relative flex flex-col gap-3 rounded-3xl border border-border/80 bg-card/95 p-4 shadow-[0_24px_60px_-24px_rgba(106,41,82,0.22)] backdrop-blur-sm sm:p-5">
                <div className="rounded-2xl bg-gradient-to-br from-[hsl(var(--hero-from))] to-[hsl(var(--hero-to))] p-5 text-hero-foreground shadow-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-hero-foreground">남은 생활비</span>
                  </div>
                  <p className="mt-1.5 text-2xl font-extrabold tracking-tight text-hero-foreground tabular-nums sm:text-3xl">1,420,000원</p>
                  <dl className="mt-4 grid grid-cols-1 gap-2 border-t border-hero-foreground/20 pt-3 text-[11px] tabular-nums sm:grid-cols-3 sm:gap-2.5">
                    <div className="flex items-baseline justify-between gap-2 sm:block">
                      <dt className="text-hero-foreground/80">수입</dt>
                      <dd className="font-bold text-hero-foreground sm:mt-0.5">4,200,000원</dd>
                    </div>
                    <div className="flex items-baseline justify-between gap-2 sm:block sm:border-l sm:border-hero-foreground/20 sm:pl-2.5">
                      <dt className="text-hero-foreground/80 break-keep">예산</dt>
                      <dd className="font-bold text-hero-foreground sm:mt-0.5">4,380,000원</dd>
                    </div>
                    <div className="flex items-baseline justify-between gap-2 sm:block sm:border-l sm:border-hero-foreground/20 sm:pl-2.5">
                      <dt className="text-hero-foreground/80 break-keep">지출</dt>
                      <dd className="font-bold text-hero-foreground sm:mt-0.5">2,960,000원</dd>
                    </div>
                  </dl>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div className="rounded-2xl bg-muted/55 p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-muted-foreground">결제 계좌 송금 예정</span>
                      <Badge size="sm" variant="positive">
                        준비 완료
                      </Badge>
                    </div>
                    <p className="mt-1.5 text-lg font-extrabold tracking-tight text-foreground tabular-nums">482,300원</p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">KB국민ONE 통장 · 매월 14일</p>
                  </div>

                  <div className="rounded-2xl bg-muted/55 p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-muted-foreground">이번 달 카드 실적</span>
                      <span className="text-[11px] font-bold text-primary tabular-nums">96%</span>
                    </div>
                    <p className="mt-1.5 text-lg font-extrabold tracking-tight text-foreground tabular-nums">480,000원</p>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-background">
                      <div className="h-full w-[92%] rounded-full bg-primary" />
                    </div>
                    <p className="mt-1 text-[10px] text-muted-foreground tabular-nums">1단계까지 20,000원 남음</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 2. 공감 문제 제기 */}
        <section className="bg-muted/35 py-16 sm:py-24">
          <div className="mx-auto w-full max-w-5xl px-4 sm:px-6">
            <div className="mx-auto max-w-xl space-y-2 text-center">
              <p className="text-xs font-bold tracking-wide text-primary">왜 매달 통장이 빠듯할까요?</p>
              <h2 className="text-2xl font-extrabold tracking-[-0.025em] text-foreground break-keep sm:text-3xl">
                기존 가계부가 놓치고 있던
                <br className="sm:hidden" /> 3가지 고민
              </h2>
            </div>

            <div className="mt-10 grid grid-cols-1 gap-4 md:grid-cols-3">
              {PAIN_POINTS.map((item) => (
                <article key={item.tag} className="flex flex-col justify-between gap-5 rounded-3xl bg-card p-6 shadow-[0_10px_32px_-20px_rgba(15,23,42,0.16)] ring-1 ring-inset ring-border/70">
                  <div className="space-y-3">
                    <Badge variant="wine" className="font-bold">
                      {item.tag}
                    </Badge>
                    <p className="text-[15px] font-bold leading-snug text-foreground break-keep">“{item.problem}”</p>
                  </div>
                  <p className="text-xs leading-relaxed text-muted-foreground break-keep sm:text-[13px]">{item.solution}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* 3. 핵심 강점: 비대칭 벤토 그리드 (7:5 → 5:7 → 12) */}
        <section id="features" className="scroll-mt-16 py-20 sm:py-28">
          <div className="mx-auto w-full max-w-5xl space-y-12 px-4 sm:px-6">
            <div className="mx-auto max-w-xl space-y-2 text-center">
              <p className="text-xs font-bold tracking-wide text-primary">핵심 기능</p>
              <h2 className="text-2xl font-extrabold tracking-[-0.025em] text-foreground break-keep sm:text-[34px] sm:leading-tight">기록은 가볍게, 돈 관리는 빈틈없이</h2>
              <p className="text-sm text-muted-foreground break-keep sm:text-[15px]">복잡한 가계부 규칙을 외울 필요 없어요. 미리온돈이 흐름을 잡아드려요.</p>
            </div>

            <div className="grid grid-cols-1 gap-5 md:grid-cols-12">
              {/* 강점 1 (7컬럼 · 납부 준비) */}
              <article className="flex flex-col justify-between gap-6 rounded-3xl bg-gradient-to-br from-primary-tint/65 via-primary-tint/25 to-card p-6 ring-1 ring-inset ring-primary/15 sm:p-7 md:col-span-7">
                <div className="space-y-2.5">
                  <span className="inline-flex size-10 items-center justify-center rounded-2xl bg-card text-primary shadow-xs ring-1 ring-inset ring-primary/15">
                    <Wallet aria-hidden="true" className="size-5" />
                  </span>
                  <h3 className="text-xl font-extrabold tracking-tight text-foreground break-keep">신용카드를 체크카드처럼</h3>
                  <p className="max-w-md text-xs leading-relaxed text-muted-foreground break-keep sm:text-sm">
                    신용카드 지출을 기록하면, 나갈 돈을 결제 계좌 몫으로 미리 떼어 둬요. 결제일마다 카드값 폭탄을 맞을 일이 사라져요.
                  </p>
                </div>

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
              </article>

              {/* 강점 2 (5컬럼 · AI 간편 입력) */}
              <article className="flex flex-col justify-between gap-6 rounded-3xl bg-gradient-to-br from-income-tint/75 via-income-tint/30 to-card p-6 ring-1 ring-inset ring-income/15 sm:p-7 md:col-span-5">
                <div className="space-y-2.5">
                  <span className="inline-flex size-10 items-center justify-center rounded-2xl bg-card text-income shadow-xs ring-1 ring-inset ring-income/15">
                    <Sparkles aria-hidden="true" className="size-5" />
                  </span>
                  <h3 className="text-xl font-extrabold tracking-tight text-foreground break-keep">영수증·명세서·카드 파일까지 AI로 10초 정리</h3>
                  <p className="text-xs leading-relaxed text-muted-foreground break-keep sm:text-sm">
                    영수증·결제 캡처, 급여명세서 PDF, 카드사 이용내역 파일을 올리면 AI가 날짜·금액·지급·공제·할부까지 자동으로 채워드려요.
                  </p>
                </div>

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
              </article>

              {/* 강점 3 (5컬럼 · 1/N 정산) */}
              <article className="flex flex-col justify-between gap-6 rounded-3xl bg-gradient-to-br from-positive-tint/55 via-positive-tint/20 to-card p-6 ring-1 ring-inset ring-positive/15 sm:p-7 md:col-span-5">
                <div className="space-y-2.5">
                  <span className="inline-flex size-10 items-center justify-center rounded-2xl bg-card text-positive shadow-xs ring-1 ring-inset ring-positive/15">
                    <HandCoins aria-hidden="true" className="size-5" />
                  </span>
                  <h3 className="text-xl font-extrabold tracking-tight text-foreground break-keep">대신 결제하고 받을 돈, 1/N 정산으로 깔끔하게</h3>
                  <p className="text-xs leading-relaxed text-muted-foreground break-keep sm:text-sm">
                    모임 N빵·가족 대신 결제·경비 선결제 시 내 몫과 받을 돈을 나눠 기록하세요. 돌려받아도 수입 통계를 왜곡하지 않아요.
                  </p>
                </div>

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
              </article>

              {/* 강점 4 (7컬럼 · 카드 실적 & 할부) */}
              <article className="flex flex-col justify-between gap-6 rounded-3xl bg-gradient-to-br from-warning-tint/45 via-warning-tint/15 to-card p-6 ring-1 ring-inset ring-warning/20 sm:p-7 md:col-span-7">
                <div className="space-y-2.5">
                  <span className="inline-flex size-10 items-center justify-center rounded-2xl bg-card text-warning shadow-xs ring-1 ring-inset ring-warning/20">
                    <BarChart3 aria-hidden="true" className="size-5" />
                  </span>
                  <h3 className="text-xl font-extrabold tracking-tight text-foreground break-keep">복잡한 카드 실적과 할부도 한 번에</h3>
                  <p className="max-w-md text-xs leading-relaxed text-muted-foreground break-keep sm:text-sm">
                    전월 실적은 물론 직전 3·6·12개월 합산·월평균·연간 실적까지 다중 기준으로 추적하고, 할부 청구 예정표도 매달 자동 반영해요.
                  </p>
                </div>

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
                      {[
                        { step: 1, pct: 100, achieved: true },
                        { step: 2, pct: 48, achieved: false },
                        { step: 3, pct: 0, achieved: false }
                      ].map((seg, index, list) => (
                        <div key={seg.step} className="relative flex-1">
                          <div className={`h-1.5 w-full overflow-hidden bg-muted ${index === 0 ? 'rounded-l-full' : ''} ${index === list.length - 1 ? 'rounded-r-full' : ''}`}>
                            <div className="h-full bg-primary" style={{ width: `${seg.pct}%` }} />
                          </div>
                          <span
                            aria-hidden="true"
                            className={`absolute top-1/2 right-0 z-10 size-2 -translate-y-1/2 translate-x-1/2 rounded-full ${seg.achieved ? 'bg-primary' : 'border border-border-strong bg-card'}`}
                          />
                        </div>
                      ))}
                    </div>
                    <div className="flex w-full text-[10px] tabular-nums">
                      <span className="flex-1 text-right font-semibold text-positive">50만</span>
                      <span className="flex-1 text-right text-muted-foreground">100만</span>
                      <span className="flex-1 text-right text-muted-foreground">150만</span>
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
              </article>

              {/* 강점 5 (7컬럼 · 계좌별 납부 예정 & 잔액 부족 감지) */}
              <article className="flex flex-col justify-between gap-6 rounded-3xl bg-gradient-to-br from-expense-tint/75 via-expense-tint/30 to-card p-6 ring-1 ring-inset ring-expense/15 sm:p-7 md:col-span-7">
                <div className="space-y-2.5">
                  <span className="inline-flex size-10 items-center justify-center rounded-2xl bg-card text-expense shadow-xs ring-1 ring-inset ring-expense/15">
                    <Landmark aria-hidden="true" className="size-5" />
                  </span>
                  <h3 className="text-xl font-extrabold tracking-tight text-foreground break-keep">출금 전 계좌 잔액 부족도 미리 체크</h3>
                  <p className="max-w-md text-xs leading-relaxed text-muted-foreground break-keep sm:text-sm">
                    카드값과 자동이체 예정액을 계좌별로 모아 현재 잔액과 비교해 드려요. 결제일 전에 모자란 금액을 바로 확인할 수 있어요.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-2.5 text-xs lg:grid-cols-2">
                  <div className="space-y-2 rounded-2xl border border-destructive/35 bg-card p-3.5 shadow-xs tabular-nums">
                    <p className="font-bold text-foreground">KB 국민ONE 통장</p>
                    <div className="space-y-1 border-t border-border/70 pt-2">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="inline-flex items-center gap-1 text-muted-foreground">
                          <span>현재 잔액</span>
                          <Badge size="sm" variant="destructive" className="font-bold">
                            226,500원 부족
                          </Badge>
                        </span>
                        <span className="font-semibold text-foreground">1,100,000원</span>
                      </div>
                      <div className="flex items-baseline justify-between gap-1.5">
                        <span className="text-muted-foreground">11월 남은 납부액</span>
                        <span className="font-extrabold text-destructive">1,326,500원</span>
                      </div>
                    </div>
                  </div>
                  <div className="space-y-2 rounded-2xl border border-border bg-card p-3.5 shadow-xs tabular-nums">
                    <p className="font-bold text-foreground">신한 주거래 통장</p>
                    <div className="space-y-1 border-t border-border/70 pt-2">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="inline-flex items-center gap-1 text-muted-foreground">
                          <span>현재 잔액</span>
                          <Badge size="sm" variant="positive" className="font-bold">
                            충분
                          </Badge>
                        </span>
                        <span className="font-semibold text-foreground">620,000원</span>
                      </div>
                      <div className="flex items-baseline justify-between gap-1.5">
                        <span className="text-muted-foreground">11월 남은 납부액</span>
                        <span className="font-extrabold text-primary">567,300원</span>
                      </div>
                    </div>
                  </div>
                </div>
              </article>

              {/* 강점 6 (5컬럼 · 함께 쓰는 가계부) */}
              <article className="flex flex-col justify-between gap-6 rounded-3xl bg-gradient-to-br from-brand-secondary/10 via-muted/35 to-card p-6 ring-1 ring-inset ring-brand-secondary/15 sm:p-7 md:col-span-5">
                <div className="space-y-2.5">
                  <span className="inline-flex size-10 items-center justify-center rounded-2xl bg-card text-brand-secondary shadow-xs ring-1 ring-inset ring-brand-secondary/15">
                    <Users aria-hidden="true" className="size-5" />
                  </span>
                  <h3 className="text-xl font-extrabold tracking-tight text-foreground break-keep">혼자 써도, 가족과 함께 써도 딱 맞게</h3>
                  <p className="text-xs leading-relaxed text-muted-foreground break-keep sm:text-sm">
                    개인·공동 가계부를 따로 나눌 필요 없어요. 혼자 쓰다 필요할 때 링크 하나로 가족을 초대하면 각자 쓴 내역과 정산이 한눈에 합산돼요.
                  </p>
                </div>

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
              </article>
            </div>
          </div>
        </section>

        {/* 4. 1분 시작 */}
        <section id="how-to-start" className="scroll-mt-16 bg-muted/35 py-20 sm:py-24">
          <div className="mx-auto w-full max-w-5xl space-y-12 px-4 sm:px-6">
            <div className="mx-auto max-w-xl space-y-2 text-center">
              <p className="text-xs font-bold tracking-wide text-primary">1분 시작</p>
              <h2 className="text-2xl font-extrabold tracking-[-0.025em] text-foreground break-keep sm:text-3xl">처음부터 다 입력하지 않아도 괜찮아요</h2>
              <p className="text-sm text-muted-foreground break-keep">생활비 계좌 1개만 등록하면 바로 시작하고, 카드와 예산은 쓰면서 천천히 추가할 수 있어요.</p>
            </div>

            <ol className="relative grid grid-cols-1 md:grid-cols-3 md:gap-6">
              <div aria-hidden="true" className="pointer-events-none absolute top-5 right-16 left-16 hidden border-t border-dashed border-primary/25 md:block" />
              {START_STEPS.map((item, index) => {
                const hasNext = index < START_STEPS.length - 1;
                return (
                  <li key={item.step} className={cn('relative flex flex-row items-start gap-3.5 md:flex-col md:items-center md:gap-3 md:text-center', hasNext && 'pb-6 md:pb-0')}>
                    {hasNext ? <span aria-hidden="true" className="pointer-events-none absolute top-10 bottom-0 left-5 border-l border-dashed border-primary/25 md:hidden" /> : null}
                    <span className="relative z-10 inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-card text-xs font-extrabold text-primary shadow-sm ring-1 ring-inset ring-primary/20 tabular-nums">
                      {item.step}
                    </span>
                    <div className={cn('space-y-1 pt-0.5 md:pt-0', hasNext && 'min-h-[3.75rem] md:min-h-0')}>
                      <h3 className="text-base font-bold text-foreground break-keep">{item.title}</h3>
                      <p className="max-w-xs text-xs leading-relaxed text-muted-foreground break-keep sm:text-[13px]">{item.description}</p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        </section>

        {/* 5. 보안 및 안심 설계 */}
        <section id="security" className="scroll-mt-16 py-20 sm:py-24">
          <div className="mx-auto w-full max-w-5xl px-4 sm:px-6">
            <div className="overflow-hidden rounded-3xl bg-gradient-to-br from-[#2B1926] via-[#3A1E32] to-[#1F2D3D] p-6 text-white shadow-[0_24px_60px_-28px_rgba(43,25,38,0.55)] sm:p-10">
              <div className="max-w-xl space-y-2">
                <p className="text-xs font-semibold tracking-wide text-white/70">보안 · 개인정보</p>
                <h2 className="text-2xl font-extrabold tracking-[-0.02em] break-keep sm:text-3xl">소중한 금융 기록, 안심하고 맡기세요</h2>
              </div>

              <div className="mt-8 grid grid-cols-1 gap-5 border-t border-white/15 pt-7 md:grid-cols-3 md:gap-6 md:pt-8">
                {SECURITY_ITEMS.map(({ icon: Icon, title, description }) => (
                  <div key={title} className="flex flex-row items-start gap-3.5 md:flex-col md:gap-3">
                    <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-white/10 text-white ring-1 ring-inset ring-white/15">
                      <Icon aria-hidden="true" className="size-4.5" />
                    </span>
                    <div className="space-y-1">
                      <h3 className="text-sm font-bold text-white break-keep sm:text-base">{title}</h3>
                      <p className="text-xs leading-relaxed text-white/75 break-keep sm:text-[13px]">{description}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* 6. 자주 묻는 질문 */}
        <section id="faq" className="scroll-mt-16 pb-20 sm:pb-24">
          <div className="mx-auto w-full max-w-3xl space-y-8 px-4 sm:px-6">
            <div className="space-y-2 text-center">
              <p className="text-xs font-bold tracking-wide text-primary">FAQ</p>
              <h2 className="text-2xl font-extrabold tracking-[-0.025em] text-foreground break-keep sm:text-3xl">자주 묻는 질문</h2>
            </div>

            <div className="divide-y divide-border/80 border-y border-border/80">
              {FAQ_ITEMS.map((item) => (
                <details key={item.q} className="group py-4 sm:py-5">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-sm font-bold text-foreground break-keep sm:text-[15px] [&::-webkit-details-marker]:hidden">
                    <span>{item.q}</span>
                    <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
                  </summary>
                  <p className="mt-3 pr-6 text-xs leading-relaxed text-muted-foreground break-keep sm:text-sm">{item.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
      </main>

      {/* 푸터 */}
      <footer className="border-t border-border/70 bg-background pt-8 pb-36 md:pb-32">
        <div className="mx-auto flex w-full max-w-5xl flex-col items-center justify-between gap-4 px-4 text-xs text-muted-foreground sm:flex-row sm:px-6">
          <div className="flex items-center gap-2">
            <MiriondonSymbol className="size-5 shrink-0" />
            <MiriondonWordmark size="sm" className="text-sm" />
            <span className="text-muted-foreground/70">· 나갈 돈 미리 뺀 온전한 내 돈</span>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-5">
            <Link href={termsHref} className="transition-colors hover:text-foreground">
              이용약관
            </Link>
            <Link href={privacyHref} className="font-medium text-foreground transition-colors hover:text-primary">
              개인정보 처리방침
            </Link>
            <a href="mailto:yupitereu@gmail.com" className="transition-colors hover:text-foreground">
              문의하기
            </a>
          </div>
        </div>
      </footer>

      {/* 전 해상도 풀폭 하단 고정 CTA 바 */}
      <div className="fixed inset-x-0 bottom-0 z-30 bg-background py-4 shadow-[0_-8px_16px_4px_hsl(var(--background))] md:py-5">
        <div className="mx-auto flex w-full max-w-5xl flex-col gap-2.5 px-4 sm:px-6 md:flex-row md:items-center md:justify-between md:gap-6">
          <div className="text-center md:text-left">
            <p className="text-xs font-bold text-foreground break-keep sm:text-sm md:text-base">
              통장 잔액에 속지 않는 가계부, <span className="text-primary">오늘 시작해 보세요</span>
            </p>
            <p className="mt-0.5 hidden text-xs text-muted-foreground md:block">계좌 1개만 등록하면 1분 만에 바로 시작할 수 있어요.</p>
          </div>
          <Button asChild size="lg" className="h-12 w-full shrink-0 rounded-xl px-7 text-[15px] font-bold shadow-[0_8px_24px_-8px_hsl(var(--primary)/0.6)] md:w-auto md:px-8">
            <Link href={authHref}>
              무료로 시작하기
              <ArrowRight aria-hidden="true" className="size-4" />
            </Link>
          </Button>
        </div>
      </div>
    </div>
  );
};
