import { Badge } from '@repo/ui-core';
import { ArrowRight, ArrowUp, CheckCircle2, FileSpreadsheet, Image as ImageIcon, Paperclip, ShieldCheck, SlidersHorizontal, Sparkles } from 'lucide-react';
import Link from 'next/link';

import { renderLandingNumbers } from './landing-numbers';

const AI_HIGHLIGHTS = [
  {
    icon: FileSpreadsheet,
    title: '명세서 일괄 정리 · 중복 제외',
    description: '카드 앱 이용내역·네이버 결제 캡처부터 CSV·급여명세서·영수증까지 한 번에 정리해요.'
  },
  {
    icon: SlidersHorizontal,
    title: '카드 정보 탐색 · 가계부 작업 실행',
    description: '까다로운 카드 실적·혜택을 찾아 채우고, 납부 전환·선결제·1/N 회수까지 준비해요.'
  },
  {
    icon: CheckCircle2,
    title: '고정 거래 탐지 · 내 규칙 기억',
    description: '빠진 고정 지출 후보를 찾고, 개인·공통 분류 규칙을 기억해 일관되게 정리해요.'
  },
  {
    icon: ShieldCheck,
    title: '승인 전 절대 미반영',
    description: '권한과 비공개 자산은 서버가 검증하며, 변경 전후를 확인한 뒤에만 저장해요.'
  }
] as const;

export const LandingAiSection = () => (
  <section id="ai-assistant" className="scroll-mt-16 border-y border-border/60 bg-linear-to-b from-income-tint/35 via-background to-background py-20 sm:py-24">
    <div className="mx-auto w-full max-w-5xl px-4 sm:px-6">
      <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-[1.05fr_0.95fr] lg:gap-12">
        <div className="space-y-6">
          <div className="space-y-3">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-income-tint px-3 py-1 text-xs font-bold text-income ring-1 ring-inset ring-income/20">
              <Sparkles aria-hidden="true" className="size-3.5" />
              AI 비서 꿀이
            </span>
            <h2 className="text-2xl font-extrabold tracking-tight text-foreground break-keep sm:text-[32px] sm:leading-tight">
              수동 입력 부담은 덜고,
              <br />
              정산 정합성은 지키는 실행형 AI
            </h2>
            <p className="max-w-lg text-sm leading-relaxed text-muted-foreground break-keep sm:text-[15px]">
              자동 연동 없이도 오래 쓸 수 있도록, 파일 일괄 파싱부터 납부·할부 선결제·규칙 기억까지 꿀이가 초안을 만들고 사용자가 확인 후 한 번에 실행해요.
            </p>
          </div>

          <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {AI_HIGHLIGHTS.map(({ icon: Icon, title, description }) => (
              <li key={title} className="space-y-1.5 rounded-2xl border border-border/70 bg-card/90 p-4 shadow-xs">
                <div className="flex items-center gap-2">
                  <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg bg-income-tint text-income">
                    <Icon aria-hidden="true" className="size-4" />
                  </span>
                  <h3 className="text-xs font-bold leading-snug text-foreground break-keep sm:text-[13px]">{title}</h3>
                </div>
                <p className="text-xs leading-relaxed text-muted-foreground break-keep">{renderLandingNumbers(description)}</p>
              </li>
            ))}
          </ul>

          <div>
            <Link href="/guides/ai-assistant" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-bold text-primary transition-colors hover:underline">
              <span>AI 비서 꿀이 활용 가이드 보기</span>
              <ArrowRight aria-hidden="true" className="size-4" />
            </Link>
          </div>
        </div>

        <div className="rounded-3xl border border-income/20 bg-card p-5 shadow-[0_20px_50px_-28px_rgba(15,23,42,0.2)] sm:p-6">
          <div className="flex items-center justify-between gap-2 border-b border-border/70 pb-3.5">
            <div className="flex items-center gap-2.5">
              <img src="/kkuli.webp" alt="" className="size-9 object-contain" />
              <div>
                <p className="text-sm font-bold text-foreground">AI 비서 꿀이</p>
                <p className="text-[11px] text-muted-foreground">검토 게이트 적용 · 승인 전 미저장</p>
              </div>
            </div>
            <Badge size="sm" variant="warning">
              검토 대기
            </Badge>
          </div>

          <div className="mt-4 space-y-3 text-xs">
            <div className="ml-auto max-w-[92%] space-y-2 rounded-2xl rounded-tr-sm bg-primary px-3.5 py-2.5 text-primary-foreground">
              <div aria-hidden="true" className="w-44 overflow-hidden rounded-xl border border-white/20 bg-card text-[10px] text-foreground shadow-sm">
                <div className="flex items-center justify-between border-b border-border/70 bg-muted/60 px-2.5 py-1.5">
                  <span className="font-bold text-foreground">카드 이용내역</span>
                  <span className="text-[9px] text-muted-foreground tabular-nums">11월 승인</span>
                </div>
                <div className="divide-y divide-border/60 px-2.5 tabular-nums">
                  <div className="flex items-center justify-between py-1.5">
                    <span className="truncate font-medium">스타벅스</span>
                    <span className="font-bold">6,500원</span>
                  </div>
                  <div className="flex items-center justify-between py-1.5">
                    <span className="truncate font-medium">GS25 편의점</span>
                    <span className="font-bold">4,200원</span>
                  </div>
                  <div className="flex items-center justify-between py-1.5">
                    <span className="truncate font-medium">쿠팡</span>
                    <span className="font-bold">32,900원</span>
                  </div>
                </div>
                <div className="flex items-center gap-1 border-t border-border/60 bg-muted/35 px-2.5 py-1 text-[9px] text-muted-foreground">
                  <ImageIcon className="size-2.5 shrink-0" />
                  <span className="truncate">이용내역 캡처 · 14건</span>
                </div>
              </div>
              <p className="leading-relaxed break-keep">중복 빼고 지출 정리해 주고, KB국민ONE 통장 납부 준비 건은 납부 대기로 바꿀 준비해 줘.</p>
            </div>

            <div className="space-y-3 rounded-2xl rounded-tl-sm bg-muted/65 p-3.5 ring-1 ring-inset ring-border/70">
              <p className="font-semibold text-foreground break-keep">{renderLandingNumbers('2건의 검토 카드를 준비했어요. 아직 장부에 반영되지 않았어요.')}</p>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 rounded-xl bg-card px-3 py-2.5 ring-1 ring-inset ring-border/70">
                  <div className="min-w-0">
                    <p className="font-bold text-foreground">지출 초안 일괄 등록</p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">{renderLandingNumbers('기존 거래와 겹치는 1건 자동 제외')}</p>
                  </div>
                  <Badge size="sm" variant="positive" className="shrink-0 tabular-nums">
                    {renderLandingNumbers('14건 준비')}
                  </Badge>
                </div>

                <div className="flex items-center justify-between gap-2 rounded-xl bg-card px-3 py-2.5 ring-1 ring-inset ring-border/70">
                  <div className="min-w-0">
                    <p className="font-bold text-foreground">납부 상태 전환 · KB국민ONE</p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">{renderLandingNumbers('납부 준비 → 납부 대기 · 50,000원')}</p>
                  </div>
                  <Badge size="sm" variant="wine" className="shrink-0">
                    변경 전후 확인
                  </Badge>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-2.5 text-[11px] text-muted-foreground">
                <span>개인·공통 꿀이 규칙 자동 적용</span>
                <span className="font-bold text-primary">검토 후 한 번에 반영</span>
              </div>
            </div>

            <div aria-hidden="true" className="flex items-center gap-2 rounded-xl border border-border/80 bg-background px-3 py-2">
              <span className="truncate text-muted-foreground">대화하듯 요청하거나 캡처·파일을 첨부하세요</span>
              <span className="ml-auto inline-flex size-7 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                <Paperclip aria-hidden="true" className="size-3.5" />
              </span>
              <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                <ArrowUp aria-hidden="true" className="size-3.5" />
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  </section>
);
