'use client';

import { Button, Card, CardContent } from '@repo/ui-core';
import { ChevronRight, Download, Smartphone } from 'lucide-react';
import { useState } from 'react';

import { usePwaInstall } from '../model/usePwaInstall';

import { PwaInstallGuideDialog } from './PwaInstallGuideDialog';

type PwaInstallMenuButtonProps = {
  variant?: 'card' | 'sheet' | 'sidebar' | 'sidebar-compact';
  onBeforeOpen?: () => void;
};

export const PwaInstallMenuButton = ({ variant = 'card', onBeforeOpen }: PwaInstallMenuButtonProps) => {
  const { mode, platform, inAppBrowser, isIosChrome, installing, canOpenKakaoExternal, canShowMenuEntry, triggerNativeInstall, openExternalBrowser, copyCurrentUrl } = usePwaInstall();
  const [guideOpen, setGuideOpen] = useState(false);

  if (!canShowMenuEntry) return null;

  const isNative = mode === 'native-prompt';
  const isInApp = mode === 'in-app-browser';
  const isDesktop = platform === 'other';
  const menuTitle = isDesktop ? '앱으로 설치' : '홈 화면에 앱 추가';
  const cardDescription = isDesktop
    ? '바탕화면이나 독에서 별도 앱 창으로 빠르게 열어요.'
    : isInApp
      ? '외부 브라우저에서 열면 홈 화면에 추가할 수 있어요.'
      : '홈 화면 아이콘으로 주소창 없이 빠르게 열어요.';

  const handleOpen = async () => {
    if (isNative) {
      onBeforeOpen?.();
      const outcome = await triggerNativeInstall();
      if (outcome === 'unavailable') setGuideOpen(true);
      return;
    }
    setGuideOpen(true);
  };

  return (
    <>
      {variant === 'sidebar-compact' ? (
        <button
          type="button"
          aria-label={menuTitle}
          onClick={() => void handleOpen()}
          className="flex w-full cursor-pointer flex-col items-center justify-center gap-1 rounded-lg py-2 text-[11px] font-medium text-primary transition-colors hover:bg-sidebar-accent/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <Smartphone aria-hidden="true" className="size-5 shrink-0" />
          <span>앱 설치</span>
        </button>
      ) : variant === 'sidebar' ? (
        <button
          type="button"
          onClick={() => void handleOpen()}
          className="flex min-h-control-md cursor-pointer items-center gap-3 rounded-lg px-3.5 text-sm font-medium text-primary transition-colors hover:bg-sidebar-accent/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <Smartphone aria-hidden="true" className="size-5 shrink-0" />
          <span>{menuTitle}</span>
        </button>
      ) : variant === 'sheet' ? (
        <button
          type="button"
          onClick={() => void handleOpen()}
          className="group flex min-h-12 w-full cursor-pointer items-center justify-between gap-3 rounded-xl border border-primary/25 bg-linear-to-r from-primary-tint/75 via-primary-tint/35 to-card px-3.5 py-2.5 text-left transition-colors hover:border-primary/45 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <div className="flex min-w-0 items-center gap-3">
            <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-2xs">
              <Smartphone aria-hidden="true" className="size-4" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-xs font-bold text-primary">홈 화면에 앱 추가</span>
              <span className="block truncate text-[11px] text-muted-foreground">{isInApp ? '외부 브라우저로 열어 설치할 수 있어요' : '앱처럼 바로 열 수 있어요'}</span>
            </span>
          </div>
          <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-card px-2 py-0.5 text-[11px] font-bold text-primary ring-1 ring-inset ring-primary/20 transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
            <span>{isNative ? '설치' : '안내'}</span>
            <ChevronRight aria-hidden="true" className="size-3" />
          </span>
        </button>
      ) : (
        <Card>
          <CardContent className="flex-row items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary-tint text-primary">
                <Smartphone aria-hidden="true" className="size-4.5" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-bold text-foreground">{menuTitle}</p>
                <p className="text-xs text-muted-foreground break-keep">{cardDescription}</p>
              </div>
            </div>
            <Button type="button" variant="outline" size="sm" disabled={installing} onClick={() => void handleOpen()} className="shrink-0">
              {isNative ? (
                <>
                  <Download aria-hidden="true" className="size-3.5" />
                  설치
                </>
              ) : (
                '안내 보기'
              )}
            </Button>
          </CardContent>
        </Card>
      )}

      <PwaInstallGuideDialog
        open={guideOpen}
        onOpenChange={(nextOpen) => {
          setGuideOpen(nextOpen);
          if (!nextOpen) onBeforeOpen?.();
        }}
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
