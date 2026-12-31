import { FaqAccordion } from '@repo/ui-composition';
import { Badge } from '@repo/ui-core';
import { ArrowRight, ChevronLeft, Mail, Smartphone } from 'lucide-react';
import Link from 'next/link';

import { GUIDE_ARTICLES, GUIDE_GROUPS, GUIDES_TRUST_META, type GuideArticle, type GuideSlug } from '../model/guides-content';

import { GuideScreen } from './GuideScreen';
import { InstallGuide } from './InstallGuide';

import { BrandSymbol, BrandWordmark } from '@/shared/ui';
import { StickyCtaBar } from '@/widgets/sticky-cta-bar';

const relatedGuides: Record<GuideSlug, GuideSlug[]> = {
  install: ['no-bank-link-budget', 'ai-assistant'],
  'no-bank-link-budget': ['assets', 'monthly-budget', 'account-expense', 'card-setup', 'install'],
  assets: ['card-setup', 'balances', 'monthly-budget'],
  'card-setup': ['monthly-budget', 'card-search', 'card-performance'],
  'card-search': ['card-setup', 'card-performance'],
  'monthly-budget': ['expense', 'account-expense', 'categories', 'income'],
  'account-expense': ['balances', 'monthly-summary', 'expense'],
  expense: ['card-budget', 'monthly-summary', 'data-integrity-vs-auto-input'],
  income: ['monthly-budget', 'fixed-income'],
  categories: ['monthly-budget', 'ai-rules'],
  'fixed-income': ['next-month', 'income'],
  'fixed-expenses': ['next-month', 'card-budget'],
  'card-budget': ['balances', 'expense', 'card-setup'],
  'card-performance': ['card-benefits', 'card-setup'],
  'card-benefits': ['card-performance', 'data-integrity-vs-auto-input'],
  installments: ['installment-prepayment', 'card-budget', 'card-setup'],
  'installment-prepayment': ['installments', 'card-budget', 'balances'],
  'split-bill': ['card-budget', 'balances'],
  'monthly-summary': ['balances', 'monthly-budget', 'expense'],
  balances: ['card-budget', 'data-integrity-vs-auto-input'],
  'next-month': ['monthly-budget', 'fixed-income', 'fixed-expenses'],
  'data-integrity-vs-auto-input': ['card-benefits', 'expense', 'ai-assistant'],
  'family-records': ['shared-ledger', 'assets'],
  'shared-ledger': ['private-assets', 'family-records', 'ai-credits'],
  'private-assets': ['shared-ledger', 'balances'],
  'ai-assistant': ['ai-voice', 'ai-rules', 'excel-import', 'ai-credits'],
  'ai-voice': ['ai-assistant', 'excel-import', 'ai-credits'],
  'excel-import': ['data-integrity-vs-auto-input', 'ai-assistant', 'ai-rules'],
  'ai-rules': ['ai-assistant', 'categories'],
  'ai-credits': ['ai-assistant', 'shared-ledger']
};

const GuideHeader = ({ isDetail }: { isDetail: boolean }) => (
  <header className="sticky top-0 z-20 border-b border-border bg-card/95 backdrop-blur-sm">
    <div className="mx-auto flex h-14 w-full max-w-[1168px] items-center justify-between gap-3 px-4 sm:px-6">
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
          작성·검토 <strong className="font-semibold text-foreground">{author}</strong>
        </span>
        <span className="tabular-nums">
          최근 수정일 <strong className="font-semibold text-foreground">{updatedAt}</strong>
        </span>
      </div>
      <a href={`mailto:${GUIDES_TRUST_META.contactEmail}`} className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-primary transition-colors hover:underline">
        <Mail aria-hidden="true" className="size-3.5 shrink-0" />
        <span>{GUIDES_TRUST_META.contactEmail}</span>
      </a>
    </div>

    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-xs leading-relaxed text-muted-foreground break-keep">가이드의 금액과 인물은 설명을 위한 예시예요.</p>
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
const firstSteps = [
  ['no-bank-link-budget', '첫 통장 등록'],
  ['assets', '결제 통장 추가'],
  ['card-setup', '카드 연결'],
  ['monthly-budget', '이번 달 예산'],
  ['expense', '첫 지출 기록'],
  ['monthly-summary', '남은 생활비 확인']
] as const satisfies readonly [GuideSlug, string][];
export const GuidesHubView = () => (
  <div className="min-h-dvh bg-background text-foreground">
    <GuideHeader isDetail={false} />

    <main className="mx-auto w-full max-w-[1168px] space-y-6 px-4 pt-6 pb-[calc(7rem+env(safe-area-inset-bottom))] sm:px-6 sm:pt-8">
      <section className="rounded-3xl bg-linear-to-br from-primary-tint to-positive-tint/50 p-6 break-keep sm:p-9">
        <Badge variant="wine">미리온돈 사용 가이드</Badge>
        <h1 className="mt-4 text-2xl font-extrabold tracking-tight sm:text-4xl">첫 가계부, 이렇게 시작하세요</h1>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground sm:text-base">신용카드를 쓰는 경우의 순서예요. 한 통장에서 바로 결제한다면 2번은 건너뛰세요.</p>
        <ol className="my-6 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {firstSteps.map(([slug, name], index) => (
            <li key={slug}>
              <Link href={`/guides/${slug}`} className="flex h-full items-center gap-3 rounded-xl bg-card p-4 text-sm font-bold shadow-sm hover:text-primary">
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground">{index + 1}</span>
                {name}
                <ArrowRight aria-hidden className="ml-auto size-4 shrink-0" />
              </Link>
            </li>
          ))}
        </ol>
        <div className="flex flex-wrap gap-x-6">
          <Link href="/guides/account-expense" className="inline-flex min-h-11 items-center gap-2 font-semibold text-primary hover:underline">
            카드 없이 지출 기록하기
            <ArrowRight className="size-4" aria-hidden />
          </Link>
          <Link href="/guides/install" className="inline-flex min-h-11 items-center gap-2 font-semibold text-primary hover:underline">
            <Smartphone className="size-4" aria-hidden />홈 화면에 앱으로 설치하기
            <ArrowRight className="size-4" aria-hidden />
          </Link>
        </div>
      </section>
      <nav aria-label="주제별 바로 가기" className="flex flex-wrap gap-2">
        {GUIDE_GROUPS.map(({ name }, index) => (
          <a key={name} href={`#topic-${index + 1}`} className="inline-flex min-h-11 items-center rounded-full border border-border px-4 text-sm font-semibold hover:bg-muted">
            {name}
          </a>
        ))}
      </nav>
      {GUIDE_GROUPS.map(({ name, articles }, index) => (
        <section key={name} id={`topic-${index + 1}`} className="scroll-mt-20 py-3">
          <h2 className="mb-4 text-xl font-extrabold tracking-tight">{name}</h2>
          <div className="grid gap-3 md:grid-cols-2">
            {articles.map((article) => (
              <Link
                key={article.slug}
                href={`/guides/${article.slug}`}
                className="group flex items-center gap-4 rounded-2xl border border-border bg-card p-5 break-keep shadow-2xs hover:border-primary/40"
              >
                <div className="flex-1">
                  <h3 className="font-bold group-hover:text-primary">{article.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{article.summary}</p>
                </div>
                <ArrowRight className="size-4 shrink-0 text-primary" aria-hidden />
              </Link>
            ))}
          </div>
        </section>
      ))}
      <GuideTrustFooter updatedAt={GUIDES_TRUST_META.updatedAt} author={GUIDES_TRUST_META.author} />
    </main>
    <StickyCtaBar demoLocation="guides_hub_sticky_demo" ctaLocation="guides_hub_sticky" />
  </div>
);

/**
 * 개별 기능 가이드 상세 및 화면별 튜토리얼 화면입니다.
 */
export const GuideDetailView = ({ article }: { article: GuideArticle }) => {
  const install = article.slug === 'install';
  const related = relatedGuides[article.slug];
  const otherGuides = related.map((slug) => GUIDE_ARTICLES.find((item) => item.slug === slug)).filter((item) => item !== undefined);
  const next = otherGuides[0];

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <GuideHeader isDetail />

      <main className="mx-auto w-full max-w-[1168px] px-4 pt-8 pb-[calc(7rem+env(safe-area-inset-bottom))] sm:px-6 sm:pt-12">
        <article className="space-y-10 break-keep [overflow-wrap:anywhere] sm:space-y-14">
          <header className="max-w-3xl">
            <p className="mb-3 text-sm font-bold text-primary">{article.badge}</p>
            <h1 className="text-[27px] leading-[1.3] font-extrabold tracking-tight text-balance lg:text-4xl">{article.title}</h1>
            <p className="mt-4 text-base leading-relaxed text-muted-foreground">{article.tldr}</p>
          </header>
          {install ? (
            <InstallGuide />
          ) : (
            <>
              <nav aria-label="사용 순서" className="rounded-2xl bg-muted/50 p-5">
                <h2 className="font-bold">원하는 단계로 바로 가기</h2>
                <ol className="mt-2 grid sm:grid-cols-2">
                  {article.tutorialSteps.map((step, index) => (
                    <li key={step.title}>
                      <a className="flex min-h-11 items-center gap-3 py-2 text-sm font-semibold hover:underline" href={`#step-${index + 1}`}>
                        <span className="text-positive">{index + 1}</span>
                        {step.title}
                      </a>
                    </li>
                  ))}
                </ol>
                <p className="mt-3 text-sm text-muted-foreground">
                  휴대폰 화면을 기준으로 설명해요. PC에서는 왼쪽 메뉴에서 같은 이름을 찾으세요. 빨간 번호는 누르거나 확인할 곳이에요. 화면을 누르면 전체가 보여요.
                </p>
                {['ai-assistant', 'excel-import'].includes(article.slug) && (
                  <p className="mt-2 text-sm text-muted-foreground">꿀이의 분석 답변은 예시예요. 검토와 저장 과정은 테스트 가계부에서 직접 진행했어요.</p>
                )}
                {article.slug === 'ai-voice' && (
                  <p className="mt-2 text-sm text-muted-foreground">테스트 가계부에서 녹음과 전송 과정을 캡처했어요. 음성 변환 문장과 꿀이 답변은 예시예요.</p>
                )}
              </nav>
              <ol className="divide-y divide-border">
                {article.tutorialSteps.map((step, index) => (
                  <li id={`step-${index + 1}`} key={step.title} className="grid scroll-mt-20 items-start gap-6 py-9 first:pt-0 md:grid-cols-[minmax(0,1fr)_minmax(300px,380px)] md:gap-12">
                    <div className="min-w-0 space-y-4 md:sticky md:top-24">
                      <p className="text-sm font-bold text-positive">{step.menuPath}</p>
                      <h2 className="text-xl font-bold tracking-tight sm:text-2xl">
                        {index + 1}. {step.title}
                      </h2>
                      <ul className="list-disc space-y-3 pl-4 leading-relaxed marker:text-primary">
                        {step.instructions.map((line) => (
                          <li key={line} className="pl-1">
                            {line}
                          </li>
                        ))}
                      </ul>
                      <p className="rounded-xl bg-positive-tint/50 p-4 text-sm leading-relaxed">
                        <b className="mb-1 block text-positive">확인할 점</b>
                        {step.check}
                      </p>
                    </div>
                    <GuideScreen title={step.title} screen={step.screen} targets={step.targets} />
                  </li>
                ))}
              </ol>
            </>
          )}
          {next && (
            <Link href={`/guides/${next.slug}`} className="flex items-center gap-4 rounded-2xl bg-primary-tint px-5 py-6 text-primary hover:underline">
              <div>
                <span className="text-sm font-semibold">이어서 해보기</span>
                <strong className="mt-1 block text-lg">{next.title}</strong>
              </div>
              <ArrowRight aria-hidden className="ml-auto size-5 shrink-0" />
            </Link>
          )}
          <section>
            <h2 className="mb-4 text-xl font-bold tracking-tight sm:text-2xl">자주 묻는 질문</h2>
            <FaqAccordion key={article.slug} items={article.faqs} />
          </section>
        </article>
        <nav aria-label="관련 가이드" className="mt-10 flex flex-wrap items-center gap-x-5 border-t border-border pt-5">
          <h2 className="text-sm font-bold">관련 가이드</h2>
          {otherGuides.slice(1).map((item) => (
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
      <StickyCtaBar demoLocation="guide_detail_sticky_demo" ctaLocation="guide_detail_sticky" />
    </div>
  );
};
