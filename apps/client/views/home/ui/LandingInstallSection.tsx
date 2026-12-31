'use client';

import { Button } from '@repo/ui-core';
import { ChevronRight, Download, Monitor, Smartphone, Tablet } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { useState } from 'react';

import { LandingNotice } from './LandingNotice';
import { LandingStory } from './LandingStory';

import { usePwaInstall } from '@/features/pwa-install';

const devices = [
  { key: 'ios', title: '아이폰·아이패드', browser: 'Safari · Chrome', icon: Tablet },
  { key: 'android', title: '안드로이드', browser: 'Chrome', icon: Smartphone },
  { key: 'desktop', title: 'PC', browser: 'Chrome', icon: Monitor }
];

const MultiDeviceShowcase = () => (
  <div aria-hidden="true" className="mx-auto w-full max-w-[780px] select-none tabular-nums">
    <div className="relative mx-auto flex flex-col items-center gap-4 sm:block sm:h-[340px]">
      {/* PC frame */}
      <div className="w-full max-w-[540px] overflow-hidden rounded-2xl border border-border-strong/70 bg-background shadow-xl sm:absolute sm:top-0 sm:left-0 sm:w-[520px]">
        <div className="flex items-center gap-1.5 border-b border-border bg-muted/60 px-3.5 py-2">
          <span className="size-2.5 rounded-full bg-muted-foreground/35" />
          <span className="size-2.5 rounded-full bg-muted-foreground/35" />
          <span className="size-2.5 rounded-full bg-muted-foreground/35" />
          <span className="ml-3 rounded-md bg-background px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground ring-1 ring-border">miriondon.com</span>
        </div>
        <div className="grid grid-cols-[96px_1fr] gap-3 p-3.5 sm:h-[268px] sm:grid-cols-[112px_1fr]">
          <div className="flex flex-col gap-1.5 rounded-xl bg-muted/45 p-2.5 text-[11px] font-semibold text-muted-foreground">
            <span className="rounded-md bg-primary-tint px-2 py-1 text-primary">월별 결산</span>
            <span className="px-2 py-1">납부 관리</span>
            <span className="px-2 py-1">지출 내역</span>
            <span className="px-2 py-1">자산 현황</span>
            <span className="px-2 py-1">AI 비서</span>
          </div>
          <div className="flex flex-col gap-2.5">
            <div className="rounded-xl bg-primary-solid px-4 py-3 text-white">
              <span className="block text-[11px] text-white/80">12월 남은 생활비</span>
              <span className="mt-0.5 block text-2xl font-extrabold tracking-tight">1,420,000원</span>
              <div className="mt-2.5 grid grid-cols-3 gap-2 border-t border-white/15 pt-2 text-[10px]">
                <div>
                  <span className="block text-white/70">수입</span>
                  <span className="font-bold">4,200,000원</span>
                </div>
                <div>
                  <span className="block text-white/70">예산</span>
                  <span className="font-bold">4,380,000원</span>
                </div>
                <div>
                  <span className="block text-white/70">지출</span>
                  <span className="font-bold">2,960,000원</span>
                </div>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-xl border border-border bg-card px-3 py-2.5">
                <span className="block text-[10px] font-medium text-muted-foreground">결제 통장으로 옮길 돈</span>
                <span className="mt-0.5 block text-sm font-extrabold text-foreground">482,300원</span>
              </div>
              <div className="rounded-xl border border-border bg-card px-3 py-2.5">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="font-medium text-muted-foreground">카드 실적</span>
                  <span className="font-bold text-positive">96%</span>
                </div>
                <span className="mt-0.5 block text-sm font-extrabold text-foreground">480,000원</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Tablet & Phone row on mobile, overlapping right side on sm+ */}
      <div className="flex w-full max-w-[360px] items-end justify-center gap-3 sm:contents">
        {/* Tablet frame */}
        <div className="flex h-[220px] w-[190px] flex-col overflow-hidden rounded-2xl border-2 border-border-strong/80 bg-background p-2 shadow-2xl sm:absolute sm:right-[76px] sm:bottom-0 sm:h-[236px] sm:w-[220px]">
          <div className="flex flex-1 flex-col gap-2 rounded-xl bg-card p-3 ring-1 ring-border/70">
            <div className="flex items-center justify-between text-[10px] font-bold text-foreground">
              <span>미리온돈</span>
              <span className="rounded bg-primary-tint px-1.5 py-0.5 text-[9px] text-primary">iPad</span>
            </div>
            <div className="rounded-lg bg-primary-solid px-2.5 py-2 text-white">
              <span className="block text-[9px] text-white/75">남은 생활비</span>
              <span className="block text-base font-extrabold leading-tight">1,420,000원</span>
            </div>
            <div className="rounded-lg border border-border bg-background px-2.5 py-2">
              <span className="block text-[9px] text-muted-foreground">결제 통장으로 옮길 돈</span>
              <span className="block text-xs font-extrabold text-foreground">482,300원</span>
            </div>
            <div className="rounded-lg border border-border bg-background px-2.5 py-2">
              <span className="block text-[9px] text-muted-foreground">이번 달 카드 실적</span>
              <span className="block text-xs font-extrabold text-foreground">480,000원</span>
            </div>
          </div>
        </div>

        {/* Phone frame */}
        <div className="flex h-[214px] w-[112px] flex-col overflow-hidden rounded-[22px] border-2 border-border-strong bg-background p-1.5 shadow-2xl sm:absolute sm:right-0 sm:bottom-0 sm:h-[224px] sm:w-[116px]">
          <span className="mx-auto mb-1.5 h-1 w-8 rounded-full bg-muted-foreground/35" />
          <div className="flex flex-1 flex-col gap-1.5 rounded-2xl bg-card p-2 ring-1 ring-border/70">
            <div className="rounded-lg bg-primary-solid px-2 py-2 text-white">
              <span className="block text-[8px] text-white/75">남은 생활비</span>
              <span className="block text-xs font-extrabold leading-tight">1,420,000원</span>
            </div>
            <div className="rounded-md bg-muted/60 px-2 py-1.5">
              <span className="block text-[8px] text-muted-foreground">옮길 카드값</span>
              <span className="block text-[10px] font-bold text-foreground">482,300원</span>
            </div>
            <div className="rounded-md bg-positive-tint/65 px-2 py-1.5">
              <span className="block text-[8px] text-muted-foreground">카드 실적</span>
              <span className="block text-[10px] font-bold text-positive">96%</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
);

type InstallOutcome = 'accepted' | 'dismissed' | 'unavailable';

export const LandingInstallSection = () => {
  const { mode, installing, triggerNativeInstall } = usePwaInstall();
  const [outcome, setOutcome] = useState<InstallOutcome | null>(null);
  const installed = mode === 'installed' || outcome === 'accepted';
  return (
    <>
      <LandingStory
        id="devices"
        tone="plain"
        centered
        eyebrow="PC · 아이패드 · 모바일 모두 무료"
        title={
          <>
            밖에서는 폰으로 가볍게 적고,
            <br />
            집에서는 PC로 넓게 정리하세요.
          </>
        }
        example={<MultiDeviceShowcase />}
      >
        <p>
          별도 PC 앱 설치나 유료 결제 없이, 브라우저만 열면 <strong>같은 가계부가 모든 기기에 실시간으로 이어져요.</strong>
        </p>
      </LandingStory>
      <LandingStory
        id="install"
        tone="lavender"
        eyebrow="홈 화면에 미리온돈 추가하기"
        title={
          <>
            매번 웹으로 접속하기 불편한데,
            <br />
            앱으로 설치할 수 있나요?
          </>
        }
        example={
          <div className="mx-auto max-w-md rounded-3xl border border-border bg-card p-5 shadow-sm sm:p-7">
            <div className="mb-4 flex items-center gap-4">
              <Image src="/icons/apple-touch-icon.png" width={64} height={64} alt="" className="rounded-2xl shadow-sm" />
              <div>
                <h3 className="text-xl font-bold">미리온돈</h3>
                <p className="text-sm text-muted-foreground">기기별 설치 방법</p>
              </div>
            </div>
          {installed ? (
            <div className="mb-3">
              <LandingNotice complete>이 기기에 미리온돈을 설치했어요. 홈 화면이나 앱 목록에서 바로 열 수 있어요.</LandingNotice>
            </div>
          ) : mode === 'native-prompt' ? (
            <Button type="button" className="mb-3 w-full" disabled={installing} onClick={async () => setOutcome(await triggerNativeInstall())}>
              <Download aria-hidden />이 기기에 설치하기
            </Button>
          ) : outcome === 'dismissed' ? (
            <div className="mb-3">
              <LandingNotice>설치를 취소했어요. 다시 설치하려면 아래에서 기기별 안내를 확인해 주세요.</LandingNotice>
            </div>
          ) : outcome === 'unavailable' ? (
            <div className="mb-3">
              <LandingNotice>설치 창을 열지 못했어요. 아래에서 기기를 선택해 주세요.</LandingNotice>
            </div>
          ) : null}
          {mode === 'in-app-browser' && (
            <Link href="/guides/install#external" className="mb-3 block font-bold text-primary underline">
              외부 브라우저에서 여는 방법
            </Link>
          )}
          <div className="divide-y divide-border border-t border-border">
            {devices.map(({ key, title, browser, icon: Icon }) => (
              <Link key={key} href={`/guides/install#${key}`} className="flex min-h-16 items-center gap-3 rounded-sm font-semibold hover:text-primary hover:underline">
                <Icon className="size-5 text-positive" aria-hidden />
                {title}
                <span className="text-sm font-normal text-muted-foreground">{browser}</span>
                <ChevronRight className="ml-auto size-5" aria-hidden />
              </Link>
            ))}
          </div>
        </div>
      }
    >
      <p>
        <strong>네. 홈 화면에 추가하면 아이콘 한 번으로 열 수 있어요.</strong>
      </p>
      <p>앱스토어에서 찾을 필요 없어요. 지금 쓰는 브라우저에서 미리온돈을 설치하고, 같은 계정으로 기존 가계부를 이어서 쓰세요.</p>
      <p>
        <Link href="/guides/install" className="font-semibold text-primary underline underline-offset-4">
          설치 버튼이 안 보이나요?
        </Link>
      </p>
    </LandingStory>
    </>
  );
};
