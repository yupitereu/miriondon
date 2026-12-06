'use client';

import { Button, NoticeBox, cn } from '@repo/ui-core';
import { ArrowRight, Home, Link2Off, LogOut, UserCheck } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, useSyncExternalStore } from 'react';

import { MiriondonSymbol, MiriondonWordmark } from '@/shared/BrandLogo';

const subscribeNoop = () => () => {};
const getClientSearch = () => window.location.search;
const getServerSearch = () => '';

type InvitePreviewState = 'new-user' | 'email-mismatch' | 'existing-user' | 'already-member' | 'expired';

const INVITE_STATES: { id: InvitePreviewState; label: string }[] = [
  { id: 'new-user', label: '신규 가입자' },
  { id: 'email-mismatch', label: '이메일 불일치' },
  { id: 'existing-user', label: '기존 가입자' },
  { id: 'already-member', label: '이미 참여 중' },
  { id: 'expired', label: '만료 · 취소' }
];

const INVITE_MOCK = {
  ledgerName: '우리 집 가계부',
  inviterName: '영수',
  invitedDisplayName: '영숙',
  invitedEmail: 'yeongsuk@kakao.com',
  mismatchLoginEmail: 'yeongsuk.work@gmail.com',
  role: '구성원' as const
};

const isValidState = (value: string | null): value is InvitePreviewState => INVITE_STATES.some((item) => item.id === value);

export const InvitePreview = () => {
  const router = useRouter();
  const search = useSyncExternalStore(subscribeNoop, getClientSearch, getServerSearch);
  const queryState = new URLSearchParams(search).get('state');
  const [selectedState, setSelectedState] = useState<InvitePreviewState | null>(null);

  const activeState: InvitePreviewState = selectedState ?? (isValidState(queryState) ? queryState : 'new-user');

  const buildHref = (pathname: string) => {
    const params = new URLSearchParams(search);
    params.delete('state');
    const nextSearch = params.toString();
    return nextSearch ? `${pathname}?${nextSearch}` : pathname;
  };

  const settlementHref = buildHref('/preview/settlement');
  const onboardingHref = buildHref('/preview/onboarding');
  const authHref = buildHref('/preview/auth');

  const isValidInvite = activeState === 'new-user' || activeState === 'email-mismatch' || activeState === 'existing-user';
  const currentLoginEmail = activeState === 'email-mismatch' ? INVITE_MOCK.mismatchLoginEmail : INVITE_MOCK.invitedEmail;

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-background px-4 py-6 text-foreground sm:px-6 md:py-10">
      <div className="w-full max-w-[460px] overflow-hidden rounded-2xl border border-border bg-card">
        {/* 상단 브랜드 헤더 */}
        <div className="flex items-center justify-between gap-2 border-b border-border bg-muted/35 px-5 py-4 sm:px-6">
          <div className="flex items-center gap-2">
            <MiriondonSymbol className="size-7 shrink-0" />
            <MiriondonWordmark size="sm" />
          </div>
        </div>

        {/* 본문 */}
        <div className="space-y-5 p-5 sm:p-6">
          {isValidInvite ? (
            <>
              {/* 초대 가계부 헤더 */}
              <div className="flex items-start gap-3.5">
                <span className="inline-flex size-12 shrink-0 items-center justify-center rounded-xl bg-primary-tint text-primary ring-1 ring-inset ring-primary/15">
                  <Home aria-hidden="true" className="size-6" />
                </span>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h1 className="text-lg font-extrabold tracking-tight text-foreground break-keep">{INVITE_MOCK.ledgerName}</h1>
                  </div>
                  <p className="text-sm leading-relaxed font-semibold text-foreground break-keep">{INVITE_MOCK.inviterName}님이 함께 쓸 가계부에 초대했어요.</p>
                </div>
              </div>

              {/* 초대 상세 정보 */}
              <dl className="space-y-2.5 rounded-xl border border-border bg-muted/35 p-3.5 text-xs">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                  <dt className="text-muted-foreground">초대자</dt>
                  <dd className="font-semibold text-foreground">{INVITE_MOCK.inviterName}</dd>
                </div>
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                  <dt className="text-muted-foreground">부여된 역할</dt>
                  <dd className="font-semibold text-foreground">{INVITE_MOCK.role}</dd>
                </div>
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 border-t border-border pt-2.5">
                  <dt className="text-muted-foreground">초대 이메일</dt>
                  <dd className="font-medium break-all text-foreground">{INVITE_MOCK.invitedEmail}</dd>
                </div>
                {activeState !== 'existing-user' ? (
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                    <dt className="text-muted-foreground">초대 표시 이름</dt>
                    <dd className="font-semibold text-foreground">{INVITE_MOCK.invitedDisplayName}</dd>
                  </div>
                ) : null}
              </dl>

              {/* 현재 로그인 계정 표시 */}
              <div className="flex items-center gap-2 rounded-lg border border-border bg-background px-3 py-2 text-xs">
                <UserCheck aria-hidden="true" className="size-3.5 shrink-0 text-primary" />
                <span className="text-muted-foreground">로그인 계정</span>
                <span className="min-w-0 flex-1 truncate text-right font-semibold text-foreground">{currentLoginEmail}</span>
              </div>

              {/* 신규 가입자 안내 & 액션 */}
              {activeState === 'new-user' ? (
                <div className="space-y-3">
                  <NoticeBox>
                    초대자가 미리 입력해 둔 표시 이름(<strong>{INVITE_MOCK.invitedDisplayName}</strong>)과 세무 설정이 초기 기본값으로 적용돼요.
                  </NoticeBox>
                  <div className="space-y-2">
                    <Button className="w-full" size="lg" onClick={() => router.push(settlementHref)}>
                      가계부 참여하기
                      <ArrowRight aria-hidden="true" className="size-4" />
                    </Button>
                    <Button variant="outline" className="w-full" onClick={() => router.push(onboardingHref)}>
                      거절하고 새 가계부 만들기
                    </Button>
                  </div>
                </div>
              ) : null}

              {/* 이메일 불일치 안내 & 액션 */}
              {activeState === 'email-mismatch' ? (
                <div className="space-y-3">
                  <NoticeBox variant="warning">
                    초대 이메일(<strong>{INVITE_MOCK.invitedEmail}</strong>)과 다른 카카오 계정으로 로그인했어요. 이 계정으로 참여해도 기존 초대 내역과 그대로 연결돼요.
                  </NoticeBox>
                  <div className="space-y-2">
                    <Button className="w-full" size="lg" onClick={() => router.push(settlementHref)}>
                      이 계정으로 참여하기
                      <ArrowRight aria-hidden="true" className="size-4" />
                    </Button>
                    <div className="space-y-2">
                      <Button variant="outline" className="w-full" onClick={() => router.push(authHref)}>
                        <LogOut aria-hidden="true" className="size-3.5" />
                        다른 계정으로 로그인
                      </Button>
                      <Button variant="ghost" className="w-full" onClick={() => router.push(onboardingHref)}>
                        거절하고 새 가계부 만들기
                      </Button>
                    </div>
                  </div>
                </div>
              ) : null}

              {/* 기존 가입자 안내 & 액션 */}
              {activeState === 'existing-user' ? (
                <div className="space-y-3">
                  <NoticeBox>기존 계정의 이름과 세무 설정이 적용되고, 초대된 미참여 구성원의 자산·카드·거래는 그대로 이어져요.</NoticeBox>
                  <div className="space-y-2">
                    <Button className="w-full" size="lg" onClick={() => router.push(settlementHref)}>
                      가계부 참여하기
                      <ArrowRight aria-hidden="true" className="size-4" />
                    </Button>
                    <Button variant="outline" className="w-full" onClick={() => router.push(settlementHref)}>
                      거절하고 내 가계부로 돌아가기
                    </Button>
                  </div>
                </div>
              ) : null}
            </>
          ) : null}

          {/* 만료 · 취소된 초대 */}
          {activeState === 'already-member' ? (
            <div className="space-y-5 py-2 text-center">
              <div className="space-y-1.5">
                <h1 className="text-lg font-extrabold tracking-tight text-foreground break-keep">이미 참여 중인 가계부예요</h1>
                <p className="text-sm text-muted-foreground">다른 구성원으로 중복 참여할 수 없어 이번 초대가 취소되었어요. 기존 구성원의 기록은 유지돼요.</p>
              </div>
              <Button className="w-full" size="lg" onClick={() => router.push(settlementHref)}>
                가계부로 가기
              </Button>
            </div>
          ) : null}
          {activeState === 'expired' ? (
            <div className="space-y-5 py-2 text-center">
              <span className="mx-auto inline-flex size-12 items-center justify-center rounded-xl bg-muted text-muted-foreground">
                <Link2Off aria-hidden="true" className="size-6" />
              </span>
              <div className="space-y-1.5">
                <h1 className="text-lg font-extrabold tracking-tight text-foreground break-keep">만료되었거나 취소된 초대예요</h1>
                <p className="text-xs leading-relaxed text-muted-foreground break-keep sm:text-[13px]">
                  초대 링크가 만료되었거나 초대자가 초대를 취소했어요. 가계부 소유자나 관리자에게 새 초대 링크를 요청해 주세요.
                </p>
              </div>
              <div className="space-y-2 pt-1">
                <Button className="w-full" size="lg" onClick={() => router.push(settlementHref)}>
                  내 가계부로 가기
                  <ArrowRight aria-hidden="true" className="size-4" />
                </Button>
                <Button variant="outline" className="w-full" onClick={() => router.push(onboardingHref)}>
                  새 가계부 만들기
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      </div>

      {/* 프리뷰 상태 전환 바 (디자인 검수용) */}
      <div className="w-full max-w-[460px] rounded-xl border border-dashed border-border bg-muted/30 p-3">
        <p className="mb-2 text-[11px] font-semibold text-muted-foreground">프리뷰 상태 전환</p>
        <div className="flex flex-wrap gap-1.5">
          {INVITE_STATES.map((item) => {
            const active = activeState === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSelectedState(item.id)}
                className={cn(
                  'cursor-pointer rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors',
                  active ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-muted-foreground hover:border-border-strong hover:text-foreground'
                )}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>
    </main>
  );
};
