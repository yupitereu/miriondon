'use client';

import { Badge, cn } from '@repo/ui-core';
import { CheckCircle2, ChevronLeft, Mail } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useSyncExternalStore } from 'react';

import { LEGAL_OPERATOR, PRIVACY_DOCUMENT, TERMS_DOCUMENT, type LegalDocKind } from '@/previews/legal/legal-content';
import { MiriondonSymbol, MiriondonWordmark } from '@/shared/BrandLogo';

const subscribeNoop = () => () => {};
const getClientSearch = () => window.location.search;
const getServerSearch = () => '';
const buildPreservedHref = (path: string, search: string) => (search ? `${path}${search}` : path);

export const LegalDocumentPreview = ({ kind }: { kind: LegalDocKind }) => {
  const router = useRouter();
  const search = useSyncExternalStore(subscribeNoop, getClientSearch, getServerSearch);
  const doc = kind === 'terms' ? TERMS_DOCUMENT : PRIVACY_DOCUMENT;

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <header className="sticky top-0 z-20 border-b border-border bg-card/95 backdrop-blur-sm">
        <div className="mx-auto flex h-14 w-full max-w-[820px] items-center justify-between gap-3 px-4 sm:px-6">
          <button
            type="button"
            onClick={() => router.back()}
            aria-label="뒤로가기"
            className="inline-flex min-h-10 items-center gap-1.5 rounded-md px-2 -ml-2 text-xs font-semibold text-muted-foreground transition-colors hover:bg-accent hover:text-foreground sm:text-sm"
          >
            <ChevronLeft aria-hidden="true" className="size-5" />
          </button>

          <Link href={buildPreservedHref('/preview/auth', search)} className="flex items-center gap-2">
            <MiriondonSymbol className="size-6 shrink-0" />
            <MiriondonWordmark size="sm" />
          </Link>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[820px] space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        {/* 문서 전환 탭 */}
        <nav aria-label="약관 문서 전환" className="grid grid-cols-2 gap-1 rounded-xl border border-border bg-muted/40 p-1">
          {(
            [
              { key: 'terms', label: '이용약관', path: '/preview/terms' },
              { key: 'privacy', label: '개인정보 처리방침', path: '/preview/privacy' }
            ] as const
          ).map((tab) => {
            const active = kind === tab.key;
            return (
              <Link
                key={tab.key}
                href={buildPreservedHref(tab.path, search)}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex min-h-9 items-center justify-center rounded-lg px-3 py-2 text-xs font-bold transition-colors sm:text-sm',
                  active ? 'bg-card text-primary shadow-xs ring-1 ring-border' : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {tab.label}
              </Link>
            );
          })}
        </nav>

        {/* 문서 헤더 + 핵심 요약 */}
        <section className="space-y-4 rounded-2xl border border-border bg-card p-5 sm:p-7">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="wine">미리온돈</Badge>
              <span className="text-xs font-medium text-muted-foreground">{doc.effectiveDate}</span>
            </div>
            <h1 className="text-xl font-extrabold tracking-tight text-foreground sm:text-2xl">{doc.title}</h1>
            <p className="text-xs leading-relaxed text-muted-foreground break-keep sm:text-sm">{doc.intro}</p>
          </div>

          <div className="rounded-xl border border-primary/20 bg-primary-tint/55 p-4">
            <p className="text-xs font-bold text-primary">핵심 요약</p>
            <ul className="mt-2 space-y-1.5">
              {doc.highlights.map((item) => (
                <li key={item} className="flex items-start gap-2 text-xs leading-relaxed text-foreground break-keep">
                  <CheckCircle2 aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-primary" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* 목차 */}
          <div className="border-t border-border pt-4">
            <p className="mb-2 text-xs font-bold text-muted-foreground">목차</p>
            <div className="flex flex-wrap gap-1.5">
              {doc.sections.map((section) => (
                <a
                  key={section.id}
                  href={`#${section.id}`}
                  className="inline-flex min-h-7 items-center rounded-full border border-border bg-muted/35 px-2.5 py-1 text-[11px] font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:bg-primary-tint/50 hover:text-primary"
                >
                  {section.title}
                </a>
              ))}
            </div>
          </div>
        </section>

        {/* 본문 조항 */}
        <article className="space-y-4">
          {doc.sections.map((section) => (
            <section key={section.id} id={section.id} className="scroll-mt-20 space-y-3 rounded-2xl border border-border bg-card p-5 sm:p-6">
              <h2 className="text-sm font-bold text-foreground sm:text-base">{section.title}</h2>

              {section.paragraphs?.map((paragraph) => (
                <p key={paragraph} className="text-xs leading-relaxed text-muted-foreground break-keep sm:text-[13px]">
                  {paragraph}
                </p>
              ))}

              {section.table ? (
                <div className="overflow-x-auto rounded-xl border border-border">
                  <table className="w-full min-w-[480px] border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-border bg-muted/45">
                        {section.table.headers.map((header) => (
                          <th key={header} className="px-3 py-2.5 font-bold text-foreground whitespace-nowrap">
                            {header}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border bg-card">
                      {section.table.rows.map((row, rowIndex) => (
                        <tr key={`${section.id}-row-${rowIndex}`}>
                          {row.map((cell, cellIndex) => (
                            <td
                              key={`${section.id}-cell-${rowIndex}-${cellIndex}`}
                              className={cn('px-3 py-2.5 align-top leading-relaxed break-keep', cellIndex === 0 ? 'font-semibold text-foreground whitespace-nowrap' : 'text-muted-foreground')}
                            >
                              {cell}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}

              {section.bullets ? (
                <ul className="space-y-2 text-xs leading-relaxed text-muted-foreground break-keep sm:text-[13px]">
                  {section.bullets.map((bullet) => (
                    <li key={bullet} className="flex items-start gap-2">
                      <span aria-hidden="true" className="mt-2 size-1 shrink-0 rounded-full bg-primary/70" />
                      <span>{bullet}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
            </section>
          ))}
        </article>

        {/* 사업자 · 문의처 푸터 */}
        <footer className="rounded-2xl border border-border bg-muted/35 p-5 text-xs text-muted-foreground">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-0.5">
              <p className="font-bold text-foreground">{LEGAL_OPERATOR.serviceName} 운영자 정보</p>
              <p>운영 주체: {LEGAL_OPERATOR.entity}</p>
            </div>
            <a
              href={`mailto:${LEGAL_OPERATOR.email}`}
              className="inline-flex min-h-9 items-center gap-1.5 self-start rounded-lg border border-border bg-card px-3 py-1.5 font-semibold text-foreground transition-colors hover:border-primary/40 hover:text-primary sm:self-center"
            >
              <Mail aria-hidden="true" className="size-3.5 text-primary" />
              <span>{LEGAL_OPERATOR.email}</span>
            </a>
          </div>
        </footer>
      </main>
    </div>
  );
};
