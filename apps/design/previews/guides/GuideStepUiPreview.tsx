'use client';

import { ProfileAvatar } from '@repo/ui-composition';
import { Badge, Button, Checkbox } from '@repo/ui-core';
import { Landmark, Mail } from 'lucide-react';

import type { GuideSlug } from '@/previews/guides/guides-content';
import { CategoryIcon } from '@/shared/CategoryIcon';
import { MiniCardPlate } from '@/shared/MiniCardPlate';

const PreviewFrame = ({ children }: { children: React.ReactNode }) => (
  <div aria-hidden="true" className="pointer-events-none select-none rounded-xl border border-border/80 bg-muted/30 p-3 text-xs">
    {children}
  </div>
);

const ReadonlyField = ({ label, value, suffix }: { label: string; value: string; suffix?: string }) => (
  <div className="space-y-1">
    <span className="block text-[10px] font-semibold text-muted-foreground">{label}</span>
    <div className="flex h-8 items-center justify-between gap-2 rounded-lg border border-border bg-card px-2.5 text-xs font-semibold text-foreground tabular-nums">
      <span className="truncate">{value}</span>
      {suffix ? <span className="shrink-0 text-[11px] font-medium text-muted-foreground">{suffix}</span> : null}
    </div>
  </div>
);

/**
 * 4단계 튜토리얼 각 카드에 실제 미리온돈 화면 구성(폼·행·카드·모달)을 그대로 축소해 렌더링합니다.
 */
export const GuideStepUiPreview = ({ slug, step }: { slug: GuideSlug; step: string }) => {
  if (slug === 'card-budget') {
    switch (step) {
      case '01':
        return (
          <PreviewFrame>
            <div className="flex items-center gap-2.5 rounded-lg border border-border bg-card p-2.5">
              <MiniCardPlate issuer="신한카드" last4="4821" kind="credit" size="sm" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-bold text-foreground">신한 Mr.Life</span>
                  <Badge size="sm" variant="neutral">
                    신용
                  </Badge>
                </div>
                <p className="mt-0.5 text-[11px] text-muted-foreground">생활비 송금 통장 → KB국민ONE 통장</p>
              </div>
            </div>
          </PreviewFrame>
        );
      case '02':
        return (
          <PreviewFrame>
            <p className="mb-2 font-bold">신한 Mr.Life · 오늘 쓴 2건</p>
            <dl className="space-y-2 tabular-nums">
              <div className="flex justify-between">
                <dt>마트 장보기</dt>
                <dd>32,000원</dd>
              </div>
              <div className="flex justify-between">
                <dt>저녁 식사</dt>
                <dd>18,000원</dd>
              </div>
            </dl>
          </PreviewFrame>
        );
      case '03':
        return (
          <PreviewFrame>
            <div className="flex items-center gap-2.5 rounded-lg border border-border bg-card p-2.5">
              <Landmark aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-bold text-foreground">KB국민ONE 통장</span>
                  <Badge size="sm" variant="wine">
                    납부 준비 필요
                  </Badge>
                </div>
                <p className="mt-0.5 text-[11px] text-muted-foreground">장보기 32,000원 + 저녁 식사 18,000원</p>
              </div>
              <span className="shrink-0 font-extrabold text-primary tabular-nums">50,000원</span>
            </div>
          </PreviewFrame>
        );
      case '04':
        return (
          <PreviewFrame>
            <div className="space-y-2 rounded-lg border border-border bg-card p-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
                  <Checkbox checked tabIndex={-1} />
                  <span>선택 2건 · KB국민ONE 통장</span>
                </span>
                <span className="font-extrabold text-primary tabular-nums">50,000원</span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-2">
                <Badge size="sm" variant="wine">
                  납부 준비 필요
                </Badge>
                <Button type="button" size="sm" tabIndex={-1} className="h-7 px-2.5 text-[11px]">
                  납부 대기로 변경
                </Button>
              </div>
            </div>
          </PreviewFrame>
        );
    }
  }

  if (slug === 'installments') {
    switch (step) {
      case '01':
        return (
          <PreviewFrame>
            <div className="grid grid-cols-2 gap-2">
              <ReadonlyField label="총 결제 금액" value="600,000" suffix="원" />
              <ReadonlyField label="할부 개월" value="3개월 (무이자)" />
            </div>
            <div className="mt-2 flex items-center justify-between rounded-lg bg-card px-2.5 py-1.5 text-[11px] ring-1 ring-inset ring-border/70 tabular-nums">
              <span className="text-muted-foreground">월 청구 예정액</span>
              <span className="font-extrabold text-primary">200,000원 × 3회</span>
            </div>
          </PreviewFrame>
        );
      case '02':
        return (
          <PreviewFrame>
            <div className="flex items-center gap-2.5 rounded-lg border border-border bg-card p-2.5">
              <MiniCardPlate issuer="현대카드" last4="9921" kind="credit" size="sm" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-bold text-foreground">노트북 구매</span>
                  <Badge size="sm" variant="wine">
                    2/3회차
                  </Badge>
                </div>
                <p className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">남은 원금 400,000원</p>
              </div>
              <span className="font-bold tabular-nums">이번 달 200,000원</span>
            </div>
          </PreviewFrame>
        );

      case '03':
        return (
          <PreviewFrame>
            <div className="space-y-2 tabular-nums">
              <p>2월 · 2회차 · 200,000원</p>
              <p className="font-bold text-primary">3월 · 마지막 3회차 · 200,000원</p>
            </div>
          </PreviewFrame>
        );
      case '04':
        return (
          <PreviewFrame>
            <div className="space-y-2">
              <ReadonlyField label="선결제 원금" value="400,000" suffix="원" />
              <ReadonlyField label="선결제 수수료" value="0" suffix="원" />
            </div>
          </PreviewFrame>
        );
    }
  }
  if (slug === 'fixed-expenses') {
    switch (step) {
      case '01':
        return (
          <PreviewFrame>
            <div className="flex items-center gap-2.5 rounded-lg border border-border bg-card p-2.5">
              <Landmark className="size-4 shrink-0" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-bold text-foreground">월세</span>
                  <Badge size="sm" variant="positive">
                    매월 25일
                  </Badge>
                </div>
                <p className="mt-0.5 text-[11px] text-muted-foreground">KB국민ONE 통장</p>
              </div>
              <span className="shrink-0 font-extrabold text-expense tabular-nums">420,000원</span>
            </div>
          </PreviewFrame>
        );

      case '02':
        return (
          <PreviewFrame>
            <div className="space-y-2 tabular-nums">
              <div className="flex justify-between">
                <span>10일 · 통신비</span>
                <strong>50,000원</strong>
              </div>
              <div className="flex justify-between">
                <span>25일 · 월세</span>
                <strong>420,000원</strong>
              </div>
            </div>
          </PreviewFrame>
        );
      case '03':
        return (
          <PreviewFrame>
            <p>전체 지출(예정 지출 포함) 470,000원</p>
            <p className="mt-2 text-base font-bold text-primary">남은 생활비 1,030,000원</p>
          </PreviewFrame>
        );
      case '04':
        return (
          <PreviewFrame>
            <ReadonlyField label="이번 달 통신비" value="55,000" suffix="원" />
            <p className="mt-2 font-bold text-primary">수정 후 남은 생활비 1,025,000원</p>
          </PreviewFrame>
        );
    }
  }
  if (slug === 'card-performance') {
    switch (step) {
      case '01':
        return (
          <PreviewFrame>
            <div className="flex items-center gap-2.5 rounded-lg border border-border bg-card p-2.5">
              <MiniCardPlate issuer="신한카드" last4="4821" kind="credit" size="sm" />
              <div className="min-w-0 flex-1">
                <p className="font-bold text-foreground">생활비 카드 예시</p>
                <p className="text-[11px] text-muted-foreground">전월 실적 300,000원 이상</p>
              </div>
              <Badge size="sm" variant="neutral">
                1단계
              </Badge>
            </div>
          </PreviewFrame>
        );
      case '02':
        return (
          <PreviewFrame>
            <p className="font-semibold">1월 혜택 · 전월 1일~말일 기준</p>
            <p className="mt-2 text-sm font-bold text-primary">12월 1일 ~ 12월 31일 사용분</p>
          </PreviewFrame>
        );
      case '03':
        return (
          <PreviewFrame>
            <p className="font-semibold">실적 제외 조건 예시</p>
            <p className="mt-1 text-muted-foreground">세금, 상품권 구매 금액</p>
            <div className="mt-2 flex flex-wrap justify-between gap-2 border-t border-border pt-2">
              <span>통신비 55,000원</span>
              <span className="font-semibold text-positive">실적 포함 예정</span>
            </div>
          </PreviewFrame>
        );
      case '04':
        return (
          <PreviewFrame>
            <div className="space-y-1.5 rounded-lg border border-border bg-card p-2.5 tabular-nums">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="font-bold text-foreground">270,000원</span>
                <span className="font-semibold text-positive">30,000원 부족</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                <div className="h-full w-[90%] rounded-full bg-primary" />
              </div>
              <p className="text-[10px] text-muted-foreground">12월 예상 실적 · 통신비 55,000원 포함</p>
            </div>
          </PreviewFrame>
        );
    }
  }

  if (slug === 'shared-ledger') {
    switch (step) {
      case '01':
        return (
          <PreviewFrame>
            <div className="flex items-center gap-2.5 rounded-lg border border-border bg-card p-2.5">
              <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary-tint text-primary">
                <Landmark aria-hidden="true" className="size-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-bold text-foreground">우리집 가계부</p>
                <p className="text-[11px] text-muted-foreground">생활비 계좌 1개로 시작</p>
              </div>
              <Badge size="sm" variant="positive">
                무료 시작
              </Badge>
            </div>
          </PreviewFrame>
        );
      case '02':
        return (
          <PreviewFrame>
            <div className="flex items-center gap-2.5 rounded-lg border border-border bg-card p-2.5">
              <ProfileAvatar name="준호" color="indigo" className="size-7" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="font-bold text-foreground">준호</span>
                  <Badge size="sm" variant="warning">
                    초대중
                  </Badge>
                </div>
                <p className="mt-0.5 inline-flex items-center gap-1 text-[10px] text-muted-foreground">
                  <Mail aria-hidden="true" className="size-3" />
                  <span>초대 링크 7일 유효</span>
                </p>
              </div>
              <Button type="button" size="sm" variant="outline" tabIndex={-1} className="h-7 px-2.5 text-[11px]">
                다시 초대
              </Button>
            </div>
          </PreviewFrame>
        );
      case '03':
        return (
          <PreviewFrame>
            <div className="space-y-2">
              <ReadonlyField label="민지 · 장보기 카드" value="민지 생활비 계좌" />
              <ReadonlyField label="준호 · 외식 카드" value="준호 결제 계좌" />
            </div>
          </PreviewFrame>
        );
      case '04':
        return (
          <PreviewFrame>
            <div className="flex flex-wrap gap-2">
              <Badge variant="wine">전체</Badge>
              <Badge variant="neutral">민지</Badge>
              <Badge variant="neutral">준호</Badge>
            </div>
            <p className="mt-3 text-sm font-bold">이번 달 지출 120,000원</p>
          </PreviewFrame>
        );
    }
  }
  if (slug === 'split-bill') {
    switch (step) {
      case '01':
        return (
          <PreviewFrame>
            <div className="flex items-center gap-2">
              <CategoryIcon iconKey="utensils" withChip size="sm" />
              <span>모임 저녁 · 신한카드</span>
              <strong className="ml-auto">120,000원</strong>
            </div>
          </PreviewFrame>
        );
      case '02':
        return (
          <PreviewFrame>
            <div className="space-y-2">
              <ReadonlyField label="민지 · 회수 대상 금액" value="20,000" suffix="원" />
              <ReadonlyField label="준호 · 회수 대상 금액" value="40,000" suffix="원" />
              <ReadonlyField label="지수 · 회수 대상 금액" value="30,000" suffix="원" />
            </div>
          </PreviewFrame>
        );
      case '03':
        return (
          <PreviewFrame>
            <p>민지 · 20,000원 받음</p>
            <p>준호 · 40,000원 받음</p>
            <p className="mt-2 font-bold text-primary">정산 대기 · 지수 30,000원</p>
          </PreviewFrame>
        );
      case '04':
        return (
          <PreviewFrame>
            <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-card p-2.5">
              <span className="inline-flex items-center gap-1.5 font-semibold text-foreground tabular-nums">
                <Checkbox checked tabIndex={-1} />
                <span>지수 · 30,000원</span>
              </span>
              <Button type="button" size="sm" tabIndex={-1} className="h-7 shrink-0 px-2.5 text-[11px]">
                회수 완료
              </Button>
            </div>
          </PreviewFrame>
        );
    }
  }

  // ai-assistant
  if (slug === 'no-bank-link-budget') {
    switch (step) {
      case '01':
        return (
          <PreviewFrame>
            <div className="flex flex-wrap gap-1.5">
              <Badge size="sm" variant="positive">
                공동인증서 불필요
              </Badge>
              <Badge size="sm" variant="wine">
                카드값 즉시 선차감
              </Badge>
              <Badge size="sm" variant="neutral">
                PC·모바일 웹
              </Badge>
            </div>
          </PreviewFrame>
        );
      case '02':
        return (
          <PreviewFrame>
            <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-card p-2.5">
              <span className="font-semibold text-foreground">영수증 · 카드 이용내역 파일</span>
              <Badge size="sm" variant="positive">
                확인 후 저장
              </Badge>
            </div>
          </PreviewFrame>
        );
      case '03':
        return (
          <PreviewFrame>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <ReadonlyField label="생활비 계좌" value="KB국민ONE 통장" />
              <ReadonlyField label="현재 잔액" value="3,000,000" suffix="원" />
            </div>
          </PreviewFrame>
        );
      case '04':
        return (
          <PreviewFrame>
            <div className="flex flex-wrap gap-1.5">
              <Badge size="sm" variant="neutral">
                카드 실적
              </Badge>
              <Badge size="sm" variant="neutral">
                할부·고정지출
              </Badge>
              <Badge size="sm" variant="neutral">
                1/N 정산
              </Badge>
              <Badge size="sm" variant="wine">
                가족 가계부
              </Badge>
            </div>
          </PreviewFrame>
        );
    }
  }

  return null;
};
