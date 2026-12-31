'use client';

import { Button } from '@repo/ui-core';
import { ChevronRight, Download, Monitor, Smartphone } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { useState } from 'react';

import { LandingNotice } from './LandingNotice';
import { LandingStory } from './LandingStory';

import { usePwaInstall } from '@/features/pwa-install';

const devices = [
  { key: 'ios', title: '아이폰·아이패드', browser: 'Safari · Chrome', icon: Smartphone },
  { key: 'android', title: '안드로이드', browser: 'Chrome', icon: Smartphone },
  { key: 'desktop', title: 'PC', browser: 'Chrome', icon: Monitor }
];

type InstallOutcome = 'accepted' | 'dismissed' | 'unavailable';

export const LandingInstallSection = () => {
  const { mode, installing, triggerNativeInstall } = usePwaInstall();
  const [outcome, setOutcome] = useState<InstallOutcome | null>(null);
  const installed = mode === 'installed' || outcome === 'accepted';
  return (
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
  );
};
