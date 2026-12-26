import { FaqAccordion } from '@repo/ui-composition';
import { Badge, Button, Tabs, TabsContent, TabsList, TabsTrigger, cn } from '@repo/ui-core';
import { ArrowRight, Calculator, CalendarDays, ChevronLeft, ListChecks, Mail, ShieldCheck, Sparkles, Split, Users } from 'lucide-react';
import Link from 'next/link';

import { GUIDE_ARTICLES, GUIDES_TRUST_META, type GuideArticle, type GuideSlug } from '../model/guides-content';

import { GuideStepUiPreview } from './GuideStepUiPreview';
import { GuideVisualMockup } from './GuideVisualMockup';

import { BrandSymbol, BrandWordmark } from '@/shared/ui';

const GUIDE_CARD_VISUALS: Record<
  GuideSlug,
  {
    icon: typeof Calculator;
    gradientClass: string;
    iconToneClass: string;
    kpiLabel: string;
    kpiValue: string;
  }
> = {
  'card-budget': {
    icon: Calculator,
    gradientClass: 'from-primary-tint/65 via-primary-tint/20 to-card border-primary/20',
    iconToneClass: 'bg-primary-tint text-primary',
    kpiLabel: '이용기간·공휴일 출금일 · 3단계 납부',
    kpiValue: '남은 2건만 50,000원 옮기기'
  },
  installments: {
    icon: ListChecks,
    gradientClass: 'from-warning-tint/50 via-warning-tint/15 to-card border-warning/25',
    iconToneClass: 'bg-warning-tint text-warning',
    kpiLabel: '카드사별 4가지 선결제 · 확보금 차감',
    kpiValue: '선결제 후 회차 자동 재계산'
  },
  'fixed-expenses': {
    icon: CalendarDays,
    gradientClass: 'from-positive-tint/55 via-positive-tint/15 to-card border-positive/20',
    iconToneClass: 'bg-positive-tint text-positive',
    kpiLabel: '할인 · 실적 · 준비금 계좌 · 월 선생성',
    kpiValue: '남은 생활비 1,030,000원 선차감'
  },
  'card-performance': {
    icon: ShieldCheck,
    gradientClass: 'from-income-tint/65 via-income-tint/20 to-card border-income/20',
    iconToneClass: 'bg-income-tint text-income',
    kpiLabel: '다중 기간·할인 기준 · 받은 혜택 집계',
    kpiValue: '할인 12,000원 · 적립 3,200P'
  },
  'shared-ledger': {
    icon: Users,
    gradientClass: 'from-primary-tint/65 via-primary-tint/20 to-card border-primary/20',
    iconToneClass: 'bg-primary-tint text-primary',
    kpiLabel: '미참여 가족 자산 · 비공개 공동 관리',
    kpiValue: '우리 집 생활비 150,000원'
  },
  'split-bill': {
    icon: Split,
    gradientClass: 'from-positive-tint/55 via-positive-tint/15 to-card border-positive/20',
    iconToneClass: 'bg-positive-tint text-positive',
    kpiLabel: '다중 카테고리 1원 단위 차감 정산',
    kpiValue: '내 순생활비 30,000원 · 받을 돈 90,000원'
  },
  'ai-assistant': {
    icon: Sparkles,
    gradientClass: 'from-income-tint/65 via-income-tint/20 to-card border-income/20',
    iconToneClass: 'bg-income-tint text-income',
    kpiLabel: '파일 파싱 · 50여 종 작업 · 개인/공통 규칙',
    kpiValue: '서버 검증·검토 후 한 번에 실행'
  },
  'no-bank-link-budget': {
    icon: ShieldCheck,
    gradientClass: 'from-primary-tint/55 via-muted/20 to-card border-primary/20',
    iconToneClass: 'bg-primary-tint text-primary',
    kpiLabel: '비밀번호 무수집 · KMS 키 분리',
    kpiValue: '금액·잔액·거래·계좌 개별 암호화'
  },
  'data-integrity-vs-auto-input': {
    icon: ListChecks,
    gradientClass: 'from-positive-tint/55 via-positive-tint/15 to-card border-positive/20',
    iconToneClass: 'bg-positive-tint text-positive',
    kpiLabel: '확인 후 확정 · 잔액 즉시 반영',
    kpiValue: '오차·중복 없는 데이터 정합성'
  }
};

const GuideHeader = ({ isDetail }: { isDetail: boolean }) => (
  <header className="sticky top-0 z-20 border-b border-border bg-card/95 backdrop-blur-sm">
    <div className="mx-auto flex h-14 w-full max-w-[1000px] items-center justify-between gap-3 px-4 sm:px-6">
      <Link
        href={isDetail ? '/guides' : '/'}
        className="inline-flex min-h-11 cursor-pointer items-center gap-1 rounded-md px-2 -ml-2 text-xs font-semibold text-muted-foreground transition-colors hover:bg-accent hover:text-foreground sm:text-sm"
      >
        <ChevronLeft aria-hidden="true" className="size-4 shrink-0" />
        <span>{isDetail ? '가이드 목록' : '홈으로'}</span>
      </Link>

      <Link href="/" className="flex min-h-11 cursor-pointer items-center gap-2">
        <BrandSymbol className="size-6 shrink-0" />
        <BrandWordmark size="sm" />
      </Link>
    </div>
  </header>
);

const GuideTrustFooter = ({ updatedAt, author }: { updatedAt: string; author: string }) => (
  <footer className="space-y-3 rounded-2xl border border-border bg-card p-5">
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3 text-xs text-muted-foreground">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <span>
          작성·검토: <strong className="font-semibold text-foreground">{author}</strong>
        </span>
        <span className="tabular-nums">
          최근 수정일: <strong className="font-semibold text-foreground">{updatedAt}</strong>
        </span>
      </div>
      <a href={`mailto:${GUIDES_TRUST_META.contactEmail}`} className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-primary transition-colors hover:underline">
        <Mail aria-hidden="true" className="size-3.5 shrink-0" />
        <span>{GUIDES_TRUST_META.contactEmail}</span>
      </a>
    </div>

    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-xs leading-relaxed text-muted-foreground break-keep">미리온돈의 실제 동작 기준으로 작성되며, 기능 변경 시 수정일과 함께 갱신됩니다.</p>
      <div className="flex flex-wrap items-center gap-4 text-xs font-medium">
        <Link href="/terms" className="inline-flex min-h-11 items-center text-muted-foreground transition-colors hover:text-foreground">
          이용약관
        </Link>
        <Link href="/privacy" className="inline-flex min-h-11 items-center text-foreground transition-colors hover:text-primary">
          개인정보 처리방침
        </Link>
      </div>
    </div>
  </footer>
);

/**
 * 검색 유입 및 신규 사용자 안내용 기능별 가이드 허브 화면입니다.
 */
export const GuidesHubView = () => (
  <div className="min-h-dvh bg-background text-foreground">
    <GuideHeader isDetail={false} />

    <main className="mx-auto w-full max-w-[1000px] space-y-6 px-4 py-6 sm:px-6 sm:py-8">
      <section className="relative overflow-hidden rounded-3xl border border-primary/15 bg-linear-to-br from-primary-tint/70 via-card to-positive-tint/30 p-6 sm:p-8">
        <div className="max-w-2xl space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="wine">기능 가이드 · 튜토리얼</Badge>
            <span className="text-xs font-medium text-muted-foreground tabular-nums">업데이트 {GUIDES_TRUST_META.updatedAt}</span>
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight text-foreground break-keep sm:text-3xl">
            카드값·할부·순생활비 정산 규칙,
            <br />
            <span className="text-primary">{GUIDE_ARTICLES.length}가지 핵심 가이드</span>
          </h1>
          <p className="text-xs leading-relaxed text-muted-foreground break-keep sm:text-sm">
            랜딩에서 축약된 카드사별 선결제 계산, 공휴일 반영 출금일, 다중 카테고리 1/N 차감, 미참여 가족·비공개 자산 분리, 필드 암호화 구조까지 실제 금액 예시로 확인하세요.
          </p>
        </div>
      </section>

      <section aria-label="가이드 목록" className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {GUIDE_ARTICLES.map((article, index) => {
          const visual = GUIDE_CARD_VISUALS[article.slug];
          const Icon = visual.icon;
          const isFeaturedLast = GUIDE_ARTICLES.length % 2 === 1 && index === GUIDE_ARTICLES.length - 1;

          return (
            <Link
              key={article.slug}
              href={`/guides/${article.slug}`}
              className={cn(
                'group flex min-w-0 cursor-pointer flex-col justify-between gap-4 rounded-2xl border bg-linear-to-br p-5 transition-all hover:shadow-sm sm:p-6',
                visual.gradientClass,
                isFeaturedLast && 'md:col-span-2'
              )}
            >
              <div className="space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <Badge variant="neutral">{article.badge}</Badge>
                  <span className={cn('inline-flex size-9 shrink-0 items-center justify-center rounded-xl', visual.iconToneClass)}>
                    <Icon aria-hidden="true" className="size-4.5" />
                  </span>
                </div>

                <div className="space-y-1.5">
                  <h2 className="text-base font-extrabold leading-snug text-foreground break-keep transition-colors group-hover:text-primary sm:text-lg">{article.title}</h2>
                  <p className="text-xs leading-relaxed text-muted-foreground break-keep sm:text-[13px]">{article.summary}</p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-card/90 px-3.5 py-2.5 text-xs ring-1 ring-inset ring-border/70">
                  <span className="text-muted-foreground break-keep">{visual.kpiLabel}</span>
                  <span className="font-extrabold text-foreground tabular-nums">{visual.kpiValue}</span>
                </div>
              </div>

              <div className="flex items-center justify-between pt-1 text-xs font-bold text-primary">
                <span>{article.slug === 'ai-assistant' ? '파일·대화 활용 보기' : '정산 방법 보기'}</span>
                <ArrowRight aria-hidden="true" className="size-4 transition-transform group-hover:translate-x-0.5" />
              </div>
            </Link>
          );
        })}
      </section>

      <GuideTrustFooter updatedAt={GUIDES_TRUST_META.updatedAt} author={GUIDES_TRUST_META.author} />
    </main>
  </div>
);

/**
 * 개별 기능 가이드 상세 및 4단계 튜토리얼 화면입니다.
 */
export const GuideDetailView = ({ article }: { article: GuideArticle }) => {
  const isChat = article.slug === 'ai-assistant';
  const rows = article.calculationRows;
  const otherGuides = GUIDE_ARTICLES.filter((item) => item.slug !== article.slug);

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <GuideHeader isDetail />

      <main className="mx-auto w-full max-w-[1000px] px-4 py-8 sm:px-6 sm:py-12">
        <article className="space-y-10 break-keep [overflow-wrap:anywhere] sm:space-y-14">
          <header className="grid items-center gap-6 md:grid-cols-2 lg:gap-12">
            <div>
              <p className="mb-3 text-sm font-bold text-primary">{article.badge}</p>
              <h1 className="text-[27px] leading-[1.3] font-extrabold tracking-tight text-balance lg:text-4xl">{article.title}</h1>
              <p className="mt-4 max-w-md text-base leading-relaxed text-muted-foreground">{article.tldr}</p>
            </div>
            <div inert className="min-w-0">
              <GuideVisualMockup slug={article.slug} />
            </div>
          </header>
          {rows &&
            (() => {
              const isCalculation = rows.some((row) => Boolean(row.operator));
              return (
                <section className="rounded-2xl bg-primary-tint/50 px-4 py-5 sm:p-6">
                  <h2 className="text-lg font-bold tracking-tight sm:text-xl">{article.calculationTitle}</h2>
                  {isCalculation ? (
                    <dl className="my-4 flex flex-col gap-2 md:flex-row md:items-stretch">
                      {rows.map((row, index) => {
                        const result = index === rows.length - 1;
                        return (
                          <div
                            key={row.label}
                            className={cn(
                              'relative flex flex-1 flex-wrap items-center justify-between gap-1 py-1 pl-5 md:flex-col md:justify-center md:text-center',
                              result && 'border-t border-primary/20 pt-3 text-primary md:border-0 md:pt-1'
                            )}
                          >
                            <dt className="text-sm">
                              {row.operator && <span className="absolute top-1/2 left-0 -translate-y-1/2 text-lg font-medium text-muted-foreground">{row.operator}</span>}
                              {row.label}
                            </dt>
                            <dd className={cn('ml-auto font-bold tabular-nums md:ml-0', result ? 'text-xl lg:text-2xl' : 'text-base lg:text-lg')}>{row.amount}</dd>
                          </div>
                        );
                      })}
                    </dl>
                  ) : (
                    <dl className="my-4 grid grid-cols-1 divide-y divide-primary/15 md:grid-cols-2 md:gap-x-8 md:divide-y-0">
                      {rows.map((row) => (
                        <div key={row.label} className="flex flex-col gap-0.5 py-3 first:pt-1 last:pb-1 md:border-t md:border-primary/15 md:py-3.5">
                          <dt className="text-xs font-medium text-muted-foreground">{row.label}</dt>
                          <dd className="text-sm font-bold text-foreground sm:text-[15px]">{row.amount}</dd>
                        </div>
                      ))}
                    </dl>
                  )}
                  <p className="text-sm leading-relaxed text-muted-foreground">{article.calculationCaption}</p>
                </section>
              );
            })()}
          <section>
            <h2 className="mb-5 text-xl font-bold tracking-tight sm:text-2xl">{isChat ? '꿀이에게 이렇게 말해 보세요' : '미리온돈 사용법'}</h2>
            <Tabs key={article.slug} orientation="vertical" defaultValue={article.tutorialSteps[0]?.step} className="grid items-center gap-4 md:grid-cols-[2fr_3fr] md:gap-10">
              <TabsList aria-label={isChat ? '대화 예시' : '사용 단계'} className="flex-col items-stretch">
                {article.tutorialSteps.map((item) => (
                  <TabsTrigger key={item.step} value={item.step} className="min-h-12 cursor-pointer justify-start gap-3 whitespace-normal text-left">
                    {isChat ? <Sparkles className="size-4 shrink-0 text-primary" aria-hidden="true" /> : <span className="font-bold text-primary tabular-nums">{item.step}</span>}
                    {item.title}
                  </TabsTrigger>
                ))}
              </TabsList>
              {article.tutorialSteps.map((item) => (
                <TabsContent key={item.step} value={item.step} className="mt-0 min-w-0 space-y-3">
                  <p className="text-sm font-semibold text-primary">{item.menuPath}</p>
                  <p className="text-base leading-relaxed">{item.description}</p>
                  {item.dialogue ? (
                    <div className="space-y-3 text-sm leading-relaxed">
                      <p className="ml-auto w-fit max-w-[90%] rounded-2xl rounded-tr-sm bg-primary px-4 py-3 text-primary-foreground">
                        <span className="sr-only">나 </span>
                        {item.dialogue.request}
                      </p>
                      <p className="w-fit max-w-[90%] rounded-2xl rounded-tl-sm bg-muted px-4 py-3">
                        <span className="sr-only">꿀이 </span>
                        {item.dialogue.reply}
                      </p>
                    </div>
                  ) : (
                    <div inert>
                      <GuideStepUiPreview slug={article.slug} step={item.step} />
                    </div>
                  )}
                </TabsContent>
              ))}
            </Tabs>
          </section>
          <section>
            <h2 className="mb-4 text-xl font-bold tracking-tight sm:text-2xl">자주 묻는 질문</h2>
            <FaqAccordion key={article.slug} items={article.faqs} />
          </section>
          <div className="text-center">
            <Button asChild size="lg">
              <Link href={'/auth'}>
                무료로 시작하기
                <ArrowRight aria-hidden="true" className="size-4" />
              </Link>
            </Button>
          </div>
        </article>
        <nav aria-label="관련 가이드" className="mt-10 flex flex-wrap items-center gap-x-5 border-t border-border pt-5">
          <h2 className="text-sm font-bold">관련 가이드</h2>
          {otherGuides.map((item) => (
            <Link key={item.slug} href={`/guides/${item.slug}`} className="flex min-h-11 items-center gap-1 text-sm hover:underline">
              {item.shortTitle}
              <ArrowRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
            </Link>
          ))}
        </nav>
        <footer className="mt-10 flex flex-wrap items-center gap-x-5 border-t border-border pt-4 text-sm text-muted-foreground">
          <span>
            {article.author} · <time dateTime={article.updatedAt}>{article.updatedAt}</time> 수정
          </span>
          <a className="inline-flex min-h-11 items-center hover:underline" href={`mailto:${GUIDES_TRUST_META.contactEmail}`}>
            {GUIDES_TRUST_META.contactEmail}
          </a>
          <Link className="inline-flex min-h-11 items-center hover:underline" href="/terms">
            이용약관
          </Link>
          <Link className="inline-flex min-h-11 items-center hover:underline" href="/privacy">
            개인정보 처리방침
          </Link>
        </footer>
      </main>
    </div>
  );
};
