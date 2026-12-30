'use client';

import { Button, Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, NoticeBox } from '@repo/ui-core';
import { AlignLeft, Copy, Download, ExternalLink, MoreVertical, PlusSquare, Share, Smartphone } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { getInAppBrowserLabel, type InAppBrowserKind, type PwaInstallMode, type PwaPlatform } from '../model/pwa-install';

type PwaInstallGuideDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: PwaInstallMode;
  platform: PwaPlatform;
  inAppBrowser: InAppBrowserKind;
  isIosChrome: boolean;
  installing: boolean;
  canOpenKakaoExternal: boolean;
  onTriggerNativeInstall: () => void;
  onOpenExternalBrowser: () => void;
  onCopyUrl: () => void;
};

const InlineButtonIcon = ({ children, label }: { children: ReactNode; label: string }) => (
  <span aria-label={label} className="mx-0.5 inline-flex size-6 items-center justify-center rounded-md border border-border bg-card align-middle text-primary shadow-2xs">
    {children}
  </span>
);

const StepItem = ({ step, title, description }: { step: number; title: ReactNode; description: ReactNode }) => (
  <li className="flex items-start gap-3">
    <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-primary-tint text-xs font-bold text-primary">{step}</span>
    <div className="min-w-0 flex-1 space-y-1">
      <p className="text-sm leading-snug font-semibold text-foreground break-keep">{title}</p>
      <p className="text-xs leading-relaxed text-muted-foreground break-keep">{description}</p>
    </div>
  </li>
);

export const PwaInstallGuideDialog = ({
  open,
  onOpenChange,
  mode,
  platform,
  inAppBrowser,
  isIosChrome,
  installing,
  canOpenKakaoExternal,
  onTriggerNativeInstall,
  onOpenExternalBrowser,
  onCopyUrl
}: PwaInstallGuideDialogProps) => {
  const browserLabel = getInAppBrowserLabel(inAppBrowser);
  const externalBrowserName = platform === 'ios' ? 'Safari' : 'Chrome';

  const title = mode === 'in-app-browser' ? `${externalBrowserName}에서 열어 홈 화면에 추가해요` : '미리온돈을 앱처럼 홈 화면에 추가해요';
  const description =
    mode === 'in-app-browser'
      ? `${browserLabel} 앱 안에서는 홈 화면 추가가 제한돼요. 외부 브라우저로 열면 바로 설치할 수 있어요.`
      : '홈 화면에 아이콘을 추가하면 주소창 없이 전체 화면으로 빠르게 열 수 있어요.';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] max-w-[420px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary-tint text-primary">
              <Smartphone aria-hidden="true" className="size-4" />
            </span>
            <span className="break-keep">{title}</span>
          </DialogTitle>
          <DialogDescription className="break-keep">{description}</DialogDescription>
        </DialogHeader>

        <DialogBody className="gap-4">
          {mode === 'in-app-browser' ? (
            <>
              <NoticeBox variant="warning">
                현재 <strong>{browserLabel} 인앱 브라우저</strong>로 접속해 있어요. {externalBrowserName}에서 열면 홈 화면에 바로 추가할 수 있어요.
              </NoticeBox>
              <ol className="space-y-3 rounded-xl border border-border bg-muted/30 p-4">
                {canOpenKakaoExternal ? (
                  <>
                    <StepItem step={1} title="아래 '외부 브라우저로 열기' 버튼을 눌러 주세요" description="Chrome 또는 기본 브라우저로 현재 화면이 바로 열려요." />
                    <StepItem
                      step={2}
                      title="열린 브라우저에서 '홈 화면에 추가'를 선택해요"
                      description={
                        <>
                          설치 배너 또는 오른쪽 위 메뉴{' '}
                          <InlineButtonIcon label="메뉴 아이콘">
                            <MoreVertical aria-hidden="true" className="size-3.5" />
                          </InlineButtonIcon>{' '}
                          에서 앱처럼 설치할 수 있어요.
                        </>
                      }
                    />
                  </>
                ) : (
                  <>
                    <StepItem
                      step={1}
                      title={
                        inAppBrowser === 'kakao' ? (
                          <>
                            오른쪽 아래 메뉴{' '}
                            <InlineButtonIcon label="메뉴 아이콘">
                              <MoreVertical aria-hidden="true" className="size-3.5" />
                            </InlineButtonIcon>{' '}
                            또는 공유{' '}
                            <InlineButtonIcon label="공유 아이콘">
                              <Share aria-hidden="true" className="size-3.5" />
                            </InlineButtonIcon>{' '}
                            버튼을 눌러 주세요
                          </>
                        ) : (
                          <>
                            화면의 메뉴{' '}
                            <InlineButtonIcon label="메뉴 아이콘">
                              <MoreVertical aria-hidden="true" className="size-3.5" />
                            </InlineButtonIcon>{' '}
                            또는 공유{' '}
                            <InlineButtonIcon label="공유 아이콘">
                              <Share aria-hidden="true" className="size-3.5" />
                            </InlineButtonIcon>{' '}
                            버튼을 눌러 주세요
                          </>
                        )
                      }
                      description={`메뉴에서 '${platform === 'ios' ? 'Safari로 열기' : '다른 브라우저로 열기'}'를 선택해 주세요.`}
                    />
                    <StepItem
                      step={2}
                      title={`${externalBrowserName}에서 홈 화면에 추가해 주세요`}
                      description={
                        platform === 'ios' ? (
                          <>
                            Safari 주소창 옆 메뉴{' '}
                            <InlineButtonIcon label="메뉴 아이콘">
                              <AlignLeft aria-hidden="true" className="size-3.5" />
                            </InlineButtonIcon>{' '}
                            → 공유{' '}
                            <InlineButtonIcon label="공유 아이콘">
                              <Share aria-hidden="true" className="size-3.5" />
                            </InlineButtonIcon>{' '}
                            →{' '}
                            <InlineButtonIcon label="홈 화면에 추가 아이콘">
                              <PlusSquare aria-hidden="true" className="size-3.5" />
                            </InlineButtonIcon>{' '}
                            &apos;홈 화면에 추가&apos;를 누르면 완료돼요.
                          </>
                        ) : (
                          <>
                            오른쪽 위 메뉴{' '}
                            <InlineButtonIcon label="메뉴 아이콘">
                              <MoreVertical aria-hidden="true" className="size-3.5" />
                            </InlineButtonIcon>{' '}
                            → &apos;앱 설치&apos; 또는 &apos;홈 화면에 추가&apos;를 눌러 주세요.
                          </>
                        )
                      }
                    />
                  </>
                )}
              </ol>
            </>
          ) : mode === 'ios-guide' ? (
            <ol className="space-y-3 rounded-xl border border-border bg-muted/30 p-4">
              <StepItem
                step={1}
                title={
                  isIosChrome ? (
                    <>
                      Chrome의 공유{' '}
                      <InlineButtonIcon label="공유 아이콘">
                        <Share aria-hidden="true" className="size-3.5" />
                      </InlineButtonIcon>{' '}
                      버튼을 눌러 주세요
                    </>
                  ) : (
                    <>
                      Safari 주소창 옆 메뉴{' '}
                      <InlineButtonIcon label="메뉴 아이콘">
                        <AlignLeft aria-hidden="true" className="size-3.5" />
                      </InlineButtonIcon>{' '}
                      → 공유{' '}
                      <InlineButtonIcon label="공유 아이콘">
                        <Share aria-hidden="true" className="size-3.5" />
                      </InlineButtonIcon>{' '}
                      버튼을 눌러 주세요
                    </>
                  )
                }
                description={
                  isIosChrome
                    ? '화면 상단(왼쪽·오른쪽)이나 주소창 옆에 있는 네모 위 화살표 아이콘이에요.'
                    : 'URL 왼쪽의 세 줄 버튼을 누르면 공유가 나와요. 이전 iOS는 화면 하단 가운데에 공유 버튼이 바로 보여요.'
                }
              />
              <StepItem
                step={2}
                title={
                  <>
                    <InlineButtonIcon label="홈 화면에 추가 아이콘">
                      <PlusSquare aria-hidden="true" className="size-3.5" />
                    </InlineButtonIcon>{' '}
                    &apos;홈 화면에 추가&apos;를 선택해 주세요
                  </>
                }
                description="공유 시트를 아래로 조금 내리면 찾을 수 있어요."
              />
              <StepItem step={3} title="오른쪽 위 '추가'를 누르면 완료돼요" description="홈 화면에 미리온돈 아이콘이 생겨 바로 열 수 있어요." />
            </ol>
          ) : mode === 'android-guide' ? (
            <ol className="space-y-3 rounded-xl border border-border bg-muted/30 p-4">
              <StepItem
                step={1}
                title={
                  <>
                    브라우저 오른쪽 위 메뉴{' '}
                    <InlineButtonIcon label="메뉴 아이콘">
                      <MoreVertical aria-hidden="true" className="size-3.5" />
                    </InlineButtonIcon>{' '}
                    버튼을 눌러 주세요
                  </>
                }
                description="Chrome 또는 삼성 인터넷 주소창 옆 메뉴 버튼이에요."
              />
              <StepItem
                step={2}
                title={
                  <>
                    <InlineButtonIcon label="설치 아이콘">
                      <Download aria-hidden="true" className="size-3.5" />
                    </InlineButtonIcon>{' '}
                    &apos;앱 설치&apos; 또는 &apos;홈 화면에 추가&apos;를 선택해 주세요
                  </>
                }
                description="Chrome 버전에 따라 ‘설치 및 바로가기 만들기 → 설치’로 표시돼요. 삼성 인터넷에서는 ‘현재 페이지 추가 → 홈 화면’을 찾으세요."
              />
              <StepItem step={3} title="'설치'를 누르면 홈 화면에 추가돼요" description="홈 화면 아이콘으로 주소창 없이 바로 사용할 수 있어요." />
            </ol>
          ) : (
            <div className="flex items-start gap-3 rounded-xl border border-border bg-muted/30 p-4 text-xs leading-relaxed text-muted-foreground">
              <PlusSquare aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" />
              <p className="break-keep">아래 버튼을 누르면 브라우저 설치 창이 열려요. 설치 후 홈 화면의 미리온돈 아이콘으로 바로 진입할 수 있어요.</p>
            </div>
          )}
        </DialogBody>

        <DialogFooter className="flex-col gap-2 sm:flex-col">
          {mode === 'in-app-browser' ? (
            <>
              {canOpenKakaoExternal ? (
                <Button type="button" className="w-full" onClick={onOpenExternalBrowser}>
                  <ExternalLink aria-hidden="true" className="size-4" />
                  외부 브라우저로 열기
                </Button>
              ) : null}
              <Button type="button" variant={canOpenKakaoExternal ? 'outline' : 'default'} className="w-full" onClick={onCopyUrl}>
                <Copy aria-hidden="true" className="size-4" />
                현재 링크 복사하기
              </Button>
            </>
          ) : mode === 'native-prompt' ? (
            <Button type="button" className="w-full" disabled={installing} onClick={onTriggerNativeInstall}>
              <Download aria-hidden="true" className="size-4" />
              {installing ? '설치 창 여는 중...' : '홈 화면에 설치하기'}
            </Button>
          ) : (
            <Button type="button" className="w-full" onClick={() => onOpenChange(false)}>
              확인했어요
            </Button>
          )}
          <Link
            className="inline-flex min-h-11 items-center justify-center text-sm font-semibold text-primary underline underline-offset-4"
            href={`/guides/install#${mode === 'in-app-browser' ? 'external' : platform === 'other' ? 'desktop' : platform}`}
            onClick={() => onOpenChange(false)}
          >
            설치가 안 되나요? 기기별 방법 보기
          </Link>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
