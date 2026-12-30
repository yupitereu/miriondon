'use client';

import { Button } from '@repo/ui-core';
import { Download, ExternalLink, Smartphone, X } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';

import { usePwaInstall } from '../model/usePwaInstall';

import { PwaInstallGuideDialog } from './PwaInstallGuideDialog';

export const PwaInstallBanner = () => {
  const { mode, platform, inAppBrowser, isIosChrome, installing, canOpenKakaoExternal, canShowBanner, dismissed, dismiss, triggerNativeInstall, openExternalBrowser, copyCurrentUrl } = usePwaInstall();
  const [guideOpen, setGuideOpen] = useState(false);

  if (mode === 'unsupported' && !dismissed)
    return (
      <div role="region" aria-label="앱 설치 안내" className="flex items-center gap-2 rounded-xl border border-primary/20 bg-primary-tint/60 px-3 py-2 md:hidden">
        <Smartphone aria-hidden className="size-4 shrink-0 text-primary" />
        <Link href="/guides/install" className="flex min-h-9 flex-1 items-center text-sm font-semibold text-primary">
          홈 화면에 앱 추가하는 방법
        </Link>
        <button type="button" onClick={dismiss} aria-label="오늘 하루 앱 설치 안내 닫기" className="inline-flex size-9 items-center justify-center">
          <X aria-hidden className="size-4" />
        </button>
      </div>
    );
  if (!canShowBanner) return null;

  const isInApp = mode === 'in-app-browser';
  const isNative = mode === 'native-prompt';

  const handlePrimaryAction = async () => {
    if (isNative) {
      const outcome = await triggerNativeInstall();
      if (outcome === 'unavailable') setGuideOpen(true);
      return;
    }
    setGuideOpen(true);
  };

  return (
    <>
      <div role="region" aria-label="앱 설치 안내" className="flex items-center justify-between gap-2.5 rounded-xl border border-primary/20 bg-primary-tint/60 px-3.5 py-2.5 text-foreground">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <Smartphone aria-hidden="true" className="size-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-xs leading-snug font-bold text-foreground break-keep">{isInApp ? '외부 브라우저로 열어 주세요' : '홈 화면에 추가해 보세요'}</p>
            <p className="text-[11px] leading-snug text-muted-foreground break-keep">{isInApp ? '외부 브라우저에서 앱처럼 추가해요' : '앱처럼 사용할 수 있어요'}</p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <Button type="button" size="sm" disabled={installing} onClick={() => void handlePrimaryAction()} className="h-8 px-2.5 text-xs">
            {isNative ? (
              <>
                <Download aria-hidden="true" className="size-3.5" />
                설치
              </>
            ) : isInApp ? (
              <>
                <ExternalLink aria-hidden="true" className="size-3.5" />
                열기 안내
              </>
            ) : (
              '방법 보기'
            )}
          </Button>
          <button
            type="button"
            aria-label="오늘 하루 앱 설치 안내 닫기"
            onClick={dismiss}
            className="inline-flex size-8 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-background/70 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <X aria-hidden="true" className="size-4" />
          </button>
        </div>
      </div>

      <PwaInstallGuideDialog
        open={guideOpen}
        onOpenChange={setGuideOpen}
        mode={mode}
        platform={platform}
        inAppBrowser={inAppBrowser}
        isIosChrome={isIosChrome}
        installing={installing}
        canOpenKakaoExternal={canOpenKakaoExternal}
        onTriggerNativeInstall={() => void triggerNativeInstall()}
        onOpenExternalBrowser={openExternalBrowser}
        onCopyUrl={() => void copyCurrentUrl()}
      />
    </>
  );
};
