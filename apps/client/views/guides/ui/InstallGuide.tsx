'use client';

import { Button, cn } from '@repo/ui-core';
import { AlignLeft, AlertTriangle, Bookmark, ChevronDown, ChevronLeft, ChevronRight, Copy, Download, Ellipsis, EllipsisVertical, ExternalLink, Globe, History, Lock, Monitor, MonitorDown, Plus, PlusSquare, RotateCw, Share, Smartphone, Star } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';

import { usePwaInstall } from '@/features/pwa-install';
import { BrandSymbol } from '@/shared/ui';

type PlatformId = 'ios' | 'android' | 'desktop';

type Step = {
  title: string;
  text: string;
  visual: ReactNode;
};

const MockFrame = ({ label, children }: { label: string; children: ReactNode }) => (
  <figure aria-label={label} className="mx-auto w-full max-w-sm overflow-hidden rounded-2xl border border-border bg-muted/45 p-4 text-xs text-foreground shadow-2xs select-none">
    {children}
  </figure>
);

const HighlightPill = ({ className, children }: { className?: string; children: ReactNode }) => (
  <span className={cn('inline-flex items-center gap-1.5 rounded-lg bg-primary-tint px-2.5 py-1.5 font-bold text-primary ring-2 ring-primary', className)}>{children}</span>
);

const platforms: { id: PlatformId; name: string; icon: typeof Monitor; steps: Step[]; tip: string }[] = [
  {
    id: 'ios',
    name: '아이폰·아이패드 · Safari · Chrome',
    icon: Share,
    steps: [
      {
        title: '공유 메뉴 열기',
        text: 'Safari는 주소창 왼쪽의 세 줄 메뉴를 누른 뒤 ‘공유’를 선택하세요. Chrome은 주소창 왼쪽의 공유 아이콘을 바로 누르면 돼요.',
        visual: (
          <MockFrame label="아이폰 Safari와 Chrome 공유 메뉴 열기 예시">
            <div className="space-y-2.5">
              <div className="space-y-2 rounded-xl border border-border bg-card p-3">
                <p className="text-[11px] font-semibold text-muted-foreground">Safari · 주소창 왼쪽 메뉴 → 공유</p>
                <div className="flex items-center gap-2">
                  <ChevronLeft aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                  <div className="flex min-w-0 flex-1 items-center justify-between gap-2 rounded-full bg-muted/70 px-2.5 py-1.5">
                    <HighlightPill className="size-7 justify-center rounded-full p-0" aria-hidden="true">
                      <AlignLeft className="size-3.5" />
                    </HighlightPill>
                    <span className="truncate font-medium">miriondon.com</span>
                    <RotateCw aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
                  </div>
                </div>
                <div className="ml-6 flex items-center gap-2 rounded-lg bg-primary-tint px-2.5 py-1.5 font-bold text-primary ring-2 ring-primary">
                  <Share aria-hidden="true" className="size-3.5 shrink-0" />
                  <span>공유</span>
                </div>
              </div>
              <div className="rounded-xl border border-border bg-card p-3">
                <p className="mb-2 text-[11px] font-semibold text-muted-foreground">Chrome · 주소창 왼쪽</p>
                <div className="flex items-center gap-2">
                  <HighlightPill className="size-8 shrink-0 justify-center p-0" aria-hidden="true">
                    <Share className="size-4" />
                  </HighlightPill>
                  <div className="flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-full bg-muted/70 px-3 py-1.5">
                    <Lock aria-hidden="true" className="size-3 shrink-0 text-muted-foreground" />
                    <span className="truncate font-medium">miriondon.com</span>
                  </div>
                  <Ellipsis aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                </div>
              </div>
            </div>
          </MockFrame>
        )
      },
      {
        title: '‘더 보기’에서 ‘홈 화면에 추가’ 선택하기',
        text: '공유 창 아래의 ‘더 보기(∨)’를 누르거나 목록을 위로 올린 뒤 ‘홈 화면에 추가’를 선택하세요.',
        visual: (
          <MockFrame label="아이폰 공유 시트 더 보기 및 홈 화면에 추가 메뉴 예시">
            <div className="space-y-3 rounded-xl border border-border bg-card p-3">
              <div className="grid grid-cols-3 gap-2 border-b border-border pb-3 text-center text-[11px]">
                <div className="flex flex-col items-center gap-1 text-muted-foreground">
                  <span className="grid size-9 place-items-center rounded-full bg-muted">
                    <Copy aria-hidden="true" className="size-4" />
                  </span>
                  <span>복사</span>
                </div>
                <div className="flex flex-col items-center gap-1 text-muted-foreground">
                  <span className="grid size-9 place-items-center rounded-full bg-muted">
                    <Bookmark aria-hidden="true" className="size-4" />
                  </span>
                  <span>북마크에 추가</span>
                </div>
                <div className="flex flex-col items-center gap-1 font-bold text-primary">
                  <span className="grid size-9 place-items-center rounded-full bg-primary-tint ring-2 ring-primary">
                    <ChevronDown aria-hidden="true" className="size-4" />
                  </span>
                  <span>더 보기</span>
                </div>
              </div>
              <ul className="space-y-1">
                <li className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-muted-foreground">
                  <Star aria-hidden="true" className="size-3.5" />
                  <span>즐겨찾기에 추가</span>
                </li>
                <li className="flex items-center gap-2 rounded-lg bg-primary-tint px-2.5 py-2 font-bold text-primary ring-2 ring-primary">
                  <PlusSquare aria-hidden="true" className="size-4" />
                  <span>홈 화면에 추가</span>
                </li>
              </ul>
            </div>
          </MockFrame>
        )
      },
      {
        title: '오른쪽 위 ‘추가’ 누르기',
        text: '이름이 미리온돈인지 확인하세요. ‘웹 앱으로 열기’가 보이면 켜 둔 상태로 오른쪽 위 ‘추가’를 누르면 완료돼요.',
        visual: (
          <MockFrame label="아이폰 홈 화면에 추가 확인 창 예시">
            <div className="space-y-3 rounded-xl border border-border bg-card p-3">
              <div className="flex items-center justify-between border-b border-border pb-2">
                <span className="text-muted-foreground">취소</span>
                <span className="font-bold">홈 화면에 추가</span>
                <HighlightPill className="px-2.5 py-1 text-xs">추가</HighlightPill>
              </div>
              <div className="flex items-center gap-3 rounded-lg bg-muted/50 p-2.5">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary-tint">
                  <BrandSymbol className="size-6" />
                </span>
                <div className="min-w-0">
                  <p className="font-bold">미리온돈</p>
                  <p className="truncate text-[11px] text-muted-foreground">https://miriondon.com</p>
                </div>
              </div>
              <div className="flex items-center justify-between rounded-lg bg-muted/40 px-2.5 py-2">
                <span className="font-medium">웹 앱으로 열기</span>
                <span aria-hidden="true" className="inline-flex h-5 w-9 items-center justify-end rounded-full bg-positive p-0.5">
                  <span className="size-4 rounded-full bg-white shadow-xs" />
                </span>
              </div>
            </div>
          </MockFrame>
        )
      }
    ],
    tip: '‘홈 화면에 추가’가 안 보이나요? 공유 목록 맨 아래 ‘동작 편집’에서 ‘홈 화면에 추가’를 활성화해 주세요.'
  },
  {
    id: 'android',
    name: '안드로이드 · Chrome',
    icon: EllipsisVertical,
    steps: [
      {
        title: '주소창 오른쪽의 점 세 개(⋮) 누르기',
        text: 'Chrome 화면 오른쪽 위의 세로 점 세 개를 누르세요. 자동 설치 안내가 안 떠도 여기서 바로 설치할 수 있어요.',
        visual: (
          <MockFrame label="안드로이드 Chrome 메뉴 버튼 위치 예시">
            <div className="rounded-xl border border-border bg-card p-3">
              <div className="flex items-center gap-2 rounded-full bg-muted/70 px-3 py-1.5">
                <Lock aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
                <span className="flex-1 truncate font-medium">miriondon.com</span>
                <span aria-hidden="true" className="grid size-5 place-items-center rounded border border-border-strong text-[10px] font-bold text-muted-foreground">
                  3
                </span>
                <HighlightPill className="size-8 justify-center rounded-full p-0" aria-hidden="true">
                  <EllipsisVertical className="size-4" />
                </HighlightPill>
              </div>
            </div>
          </MockFrame>
        )
      },
      {
        title: '‘앱 설치’ 선택하기',
        text: '메뉴에서 ‘앱 설치’를 누르세요. Chrome 버전에 따라 ‘홈 화면에 추가’로 보일 수도 있어요.',
        visual: (
          <MockFrame label="안드로이드 Chrome 앱 설치 메뉴 예시">
            <ul className="space-y-1 rounded-xl border border-border bg-card p-2">
              <li className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-muted-foreground">
                <Plus aria-hidden="true" className="size-3.5" />
                <span>새 탭</span>
              </li>
              <li className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-muted-foreground">
                <History aria-hidden="true" className="size-3.5" />
                <span>방문 기록</span>
              </li>
              <li className="flex items-center gap-2.5 rounded-lg bg-primary-tint px-2.5 py-2 font-bold text-primary ring-2 ring-primary">
                <Smartphone aria-hidden="true" className="size-4" />
                <span>앱 설치</span>
              </li>
              <li className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-muted-foreground">
                <Globe aria-hidden="true" className="size-3.5" />
                <span>데스크톱 사이트</span>
              </li>
            </ul>
          </MockFrame>
        )
      },
      {
        title: '확인 창에서 ‘설치’ 누르기',
        text: '앱 이름이 미리온돈인지 확인한 뒤 ‘설치’를 누르세요. ‘바로가기 만들기’와 ‘설치’가 함께 보이면 ‘설치’를 선택하세요.',
        visual: (
          <MockFrame label="안드로이드 Chrome 앱 설치 확인 창 예시">
            <div className="space-y-3 rounded-xl border border-border bg-card p-3.5">
              <p className="font-bold">앱 설치</p>
              <div className="flex items-center gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary-tint">
                  <BrandSymbol className="size-6" />
                </span>
                <div className="min-w-0">
                  <p className="font-bold">미리온돈</p>
                  <p className="truncate text-[11px] text-muted-foreground">miriondon.com</p>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2 pt-1">
                <span className="px-2.5 py-1.5 text-muted-foreground">취소</span>
                <HighlightPill className="px-3.5 py-1.5">설치</HighlightPill>
              </div>
            </div>
          </MockFrame>
        )
      }
    ],
    tip: '이미 설치했다면 ‘앱에서 열기’가 보일 수 있어요. 홈 화면에 아이콘이 없다면 앱 목록에서 미리온돈을 찾아 길게 누른 뒤 홈 화면으로 옮기세요.'
  },
  {
    id: 'desktop',
    name: 'PC · Chrome',
    icon: Monitor,
    steps: [
      {
        title: '주소창 오른쪽의 설치 아이콘 누르기',
        text: '주소창 오른쪽 끝, 별표(☆) 바로 왼쪽에 있는 모니터 모양 설치 아이콘을 누르세요. 가장 빠르게 설치할 수 있어요.',
        visual: (
          <MockFrame label="PC Chrome 주소창 설치 아이콘 위치 예시">
            <div className="space-y-2.5">
              <div className="flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1.5">
                <Lock aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
                <span className="flex-1 truncate font-medium">miriondon.com</span>
                <HighlightPill className="size-8 justify-center rounded-full p-0" aria-hidden="true">
                  <MonitorDown className="size-4" />
                </HighlightPill>
                <Star aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
              </div>
              <p className="text-center text-[11px] text-muted-foreground">별표(☆) 바로 왼쪽의 설치 아이콘을 누르세요</p>
            </div>
          </MockFrame>
        )
      },
      {
        title: '아이콘이 안 보이면 메뉴(⋮)에서 설치하기',
        text: '오른쪽 위 점 세 개(⋮)를 누른 뒤, 아래쪽 ‘캐스팅, 저장, 공유’에 마우스를 올리고 ‘미리온돈 설치…’를 선택하세요.',
        visual: (
          <MockFrame label="PC Chrome 전체 메뉴 캐스팅, 저장, 공유에서 미리온돈 설치 예시">
            <div className="space-y-2">
              <div className="rounded-xl border border-border bg-card p-2">
                <div className="flex items-center justify-between px-2 py-1 text-[11px] text-muted-foreground">
                  <span>도구 및 작업</span>
                  <EllipsisVertical aria-hidden="true" className="size-3.5" />
                </div>
                <div className="flex items-center justify-between rounded-lg bg-muted/80 px-2.5 py-2 font-semibold text-foreground">
                  <span className="flex items-center gap-2">
                    <Download aria-hidden="true" className="size-3.5 text-muted-foreground" />
                    <span>캐스팅, 저장, 공유</span>
                  </span>
                  <ChevronRight aria-hidden="true" className="size-3.5 text-muted-foreground" />
                </div>
              </div>
              <div className="ml-auto w-11/12 space-y-1 rounded-xl border border-border bg-card p-2 shadow-xs">
                <p className="px-2 pt-0.5 text-[11px] font-semibold text-muted-foreground">저장</p>
                <div className="flex items-center gap-2 rounded-lg bg-primary-tint px-2.5 py-2 font-bold text-primary ring-2 ring-primary">
                  <BrandSymbol className="size-4 shrink-0" />
                  <span>미리온돈 설치…</span>
                </div>
                <div className="px-2.5 py-1.5 text-[11px] text-muted-foreground">바로가기 만들기</div>
              </div>
            </div>
          </MockFrame>
        )
      },
      {
        title: '확인 창에서 ‘설치’ 누르기',
        text: '설치 창에 미리온돈이 표시되면 ‘설치’를 누르세요. 다음에는 컴퓨터의 앱 목록이나 바탕화면에서 바로 열 수 있어요.',
        visual: (
          <MockFrame label="PC Chrome 앱 설치 확인 창 예시">
            <div className="space-y-3 rounded-xl border border-border bg-card p-3.5">
              <p className="font-bold">앱을 설치하시겠습니까?</p>
              <div className="flex items-center gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary-tint">
                  <BrandSymbol className="size-6" />
                </span>
                <div className="min-w-0">
                  <p className="font-bold">미리온돈</p>
                  <p className="truncate text-[11px] text-muted-foreground">miriondon.com</p>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2 pt-1">
                <span className="rounded-lg border border-border px-3 py-1.5 text-muted-foreground">취소</span>
                <HighlightPill className="px-3.5 py-1.5">설치</HighlightPill>
              </div>
            </div>
          </MockFrame>
        )
      }
    ],
    tip: '설치 메뉴가 보이지 않으면 일반 Chrome 창에서 다시 열어 보세요. 설치하지 않고도 브라우저에서 그대로 쓸 수 있어요.'
  }
];

const parsePlatformHash = (hash: string): PlatformId | null => {
  const key = hash.replace(/^#/, '');
  return key === 'ios' || key === 'android' || key === 'desktop' ? key : null;
};

export const InstallGuide = () => {
  const { platform, canOpenKakaoExternal, openExternalBrowser, copyCurrentUrl } = usePwaInstall();
  const detected: PlatformId = platform === 'ios' ? 'ios' : platform === 'android' ? 'android' : 'desktop';
  const [selected, setSelected] = useState<PlatformId | null>(null);

  useEffect(() => {
    const syncFromHash = () => {
      const hashPlatform = parsePlatformHash(window.location.hash);
      if (!hashPlatform) return;
      setSelected(hashPlatform);
      // #ios·#android·#desktop은 탭 선택용 해시라 대응 id가 없어, 이전 페이지의 하단 스크롤 위치가 남지 않도록 상단으로 이동한다.
      window.scrollTo({ top: 0, behavior: 'instant' });
    };
    syncFromHash();
    window.addEventListener('hashchange', syncFromHash);
    return () => window.removeEventListener('hashchange', syncFromHash);
  }, []);

  const activeId = selected ?? detected;
  const active = platforms.find((item) => item.id === activeId) ?? platforms[0]!;
  const ActiveIcon = active.icon;

  return (
    <div className="space-y-6">
      <aside id="external" className="scroll-mt-24 rounded-2xl border-2 border-warning/45 bg-warning-tint/45 p-5 shadow-xs sm:p-6">
        <div className="flex items-start gap-3.5">
          <span className="mt-0.5 inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-warning/15 text-warning">
            <AlertTriangle aria-hidden="true" className="size-5" />
          </span>
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-warning/15 px-2.5 py-0.5 text-xs font-bold text-warning">먼저 확인해 주세요</span>
              <h2 className="text-base font-extrabold tracking-tight text-foreground sm:text-lg">카카오톡이나 네이버에서 열었나요?</h2>
            </div>
            <p className="text-sm leading-relaxed text-foreground/90 sm:text-base">
              앱 안에서는 설치 메뉴가 보이지 않을 수 있어요. <strong>아이폰·아이패드는 Safari나 Chrome, 안드로이드는 Chrome</strong>을 직접 열고 주소창에{' '}
              <strong className="rounded bg-card px-1.5 py-0.5 font-extrabold text-primary ring-1 ring-border">miriondon.com</strong>을 입력하세요.
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              {canOpenKakaoExternal ? (
                <Button type="button" size="sm" onClick={openExternalBrowser} className="gap-1.5">
                  <ExternalLink aria-hidden="true" className="size-4" />
                  Chrome으로 바로 열기
                </Button>
              ) : null}
              <Button type="button" variant="outline" size="sm" onClick={() => void copyCurrentUrl()} className="gap-1.5 bg-card">
                <Copy aria-hidden="true" className="size-4" />
                주소 복사하기
              </Button>
            </div>
          </div>
        </div>
      </aside>

      <div role="tablist" aria-label="기기별 설치 방법" className="flex flex-wrap gap-2">
        {platforms.map(({ id, name, icon: TabIcon }) => {
          const isActive = id === active.id;
          return (
            <button
              key={id}
              id={`install-tab-${id}`}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-controls={`install-panel-${id}`}
              onClick={() => {
                setSelected(id);
                window.history.replaceState(null, '', `#${id}`);
              }}
              className={cn(
                'inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-3.5 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
                isActive ? 'border-primary bg-primary text-primary-foreground shadow-2xs' : 'border-border bg-card text-foreground hover:border-primary/40 hover:bg-primary-tint/50 hover:text-primary'
              )}
            >
              <TabIcon aria-hidden="true" className="size-4 shrink-0" />
              {name}
            </button>
          );
        })}
      </div>

      <section
        id={`install-panel-${active.id}`}
        role="tabpanel"
        aria-labelledby={`install-tab-${active.id}`}
        className="scroll-mt-24 rounded-2xl border border-border bg-card p-5 sm:p-7"
      >
        <h2 className="flex items-center gap-2 text-xl font-bold">
          <ActiveIcon aria-hidden="true" className="size-5 text-positive" />
          {active.name}
        </h2>
        <p className="mt-3 leading-relaxed">
          <Link href="/" target="_blank" rel="noopener" className="font-bold text-primary underline underline-offset-4">
            미리온돈 첫 화면 열기 ↗
          </Link>
          를 누른 뒤 아래 순서대로 진행하세요.
        </p>
        <ol className="mt-4 divide-y divide-border">
          {active.steps.map(({ title, text, visual }, i) => (
            <li key={title} className="grid items-center gap-4 py-6 md:grid-cols-2 md:gap-10">
              <div>
                <h3 className="font-bold">
                  <span className="mr-2 text-positive">{i + 1}.</span>
                  {title}
                </h3>
                <p className="mt-2 leading-relaxed text-muted-foreground">{text}</p>
              </div>
              {visual}
            </li>
          ))}
        </ol>
        <p className="rounded-xl bg-muted p-4 text-sm leading-relaxed">{active.tip}</p>
      </section>
    </div>
  );
};
