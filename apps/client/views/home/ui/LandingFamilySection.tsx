'use client';

import { ProfileAvatar } from '@repo/ui-composition';
import { Badge, Button, Card, CardContent } from '@repo/ui-core';
import { LockKeyhole } from 'lucide-react';
import { useState } from 'react';

import { LandingNotice } from './LandingNotice';
import { LandingStory } from './LandingStory';

import { formatWon } from '@/shared/lib';

const accounts = [
  ['나 · 생활비 통장', 800_000, 'wine'],
  ['배우자 · 적금', 2_000_000, 'teal'],
  ['아이 · 용돈 통장', 65_000, 'amber']
] as const;

/** 가족별 자산 합계와 공동 지출 기록을 체험하는 랜딩 섹션. */
export const LandingFamilySection = () => {
  const [viewer, setViewer] = useState('지우');
  const [recordedBy, setRecordedBy] = useState<string | null>(null);
  const foodBudget = 500_000;
  const spent = 320_000 + (recordedBy ? 15_000 : 0);
  const other = viewer === '지우' ? '민준' : '지우';

  return (
    <>
      <LandingStory
        id="family"
        tone="lavender"
        eyebrow="혼자 관리하는 우리 집 가계부 · 무료"
        title={
          <>
            가계부는 나 혼자 관리하는데,
            <br />
            가족도 가입해야 하나요?
          </>
        }
        example={
          <Card className="border-border/70 bg-card shadow-sm">
            <CardContent className="space-y-4 p-5 tabular-nums">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-bold text-foreground">우리 집 통장 잔액</h3>
                <Badge size="sm" variant="positive">
                  나 혼자 입력 · 가족 3명
                </Badge>
              </div>
              <ul className="divide-y divide-border/70">
                {accounts.map(([label, amount, color]) => (
                  <li key={label} className="flex items-center justify-between gap-3 py-3 text-sm">
                    <span className="flex items-center gap-2 font-medium text-foreground">
                      <ProfileAvatar name={label} color={color} className="size-6 shrink-0" />
                      {label}
                    </span>
                    <span className="font-bold text-foreground">{formatWon(amount)}</span>
                  </li>
                ))}
              </ul>
              <div className="border-t border-border/70 pt-3">
                <p className="text-xs text-muted-foreground">세 통장 잔액 합계</p>
                <p className="mt-1 text-2xl font-extrabold text-primary">{formatWon(accounts.reduce((sum, [, amount]) => sum + amount, 0))}</p>
              </div>
              <p className="text-xs text-muted-foreground">내가 직접 입력한 잔액을 더한 예시예요.</p>
            </CardContent>
          </Card>
        }
      >
        <p>
          <strong className="block">나만 가입하면 돼요.</strong> 배우자나 아이, 부모님을 초대하지 않고도 가족을 추가할 수 있어요. 혼자 관리할 때는 가족 수에 제한도 없어요.
        </p>
        <p>내 생활비 통장, 배우자의 적금, 아이의 용돈 통장을 각자 이름으로 구분해 적어 두세요. 가족에게 매번 앱을 열어 달라고 하지 않아도 내가 기록한 잔액을 한곳에서 볼 수 있어요.</p>
      </LandingStory>
      <LandingStory
        reverse
        id="sharedFamily"
        tone="mint"
        eyebrow="부부·가족 공동 가계부"
        title={
          <>
            “이번 달 식비 얼마 남았어?”
            <br />
            매번 물어봐야 하나요?
          </>
        }
        example={
          <Card className="border-border/70 bg-card shadow-sm">
            <CardContent className="space-y-4 p-4 text-sm tabular-nums sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base font-bold">우리 집 가계부</h3>
                <Badge variant="positive">지우 · 민준 공동 관리</Badge>
              </div>
              <div role="group" aria-label="가족별 화면 체험" className="grid grid-cols-2 gap-2">
                {['지우', '민준'].map((name) => (
                  <Button key={name} type="button" variant={viewer === name ? 'primary' : 'outline'} aria-pressed={viewer === name} onClick={() => setViewer(name)}>
                    <ProfileAvatar name={name} color={name === '지우' ? 'wine' : 'teal'} className="size-5" />
                    {name} 화면
                  </Button>
                ))}
              </div>
              <div className="space-y-3 rounded-xl bg-muted/50 p-4">
                <div>
                  <p className="text-xs font-medium text-muted-foreground">이번 달 남은 식비</p>
                  <strong className="text-2xl text-primary">{formatWon(foodBudget - spent)}</strong>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-border" aria-hidden="true">
                  <div className="h-full rounded-full bg-primary" style={{ width: (spent / foodBudget) * 100 + '%' }} />
                </div>
                <div className="flex flex-wrap justify-between gap-1 text-xs text-muted-foreground">
                  <span>사용 {formatWon(spent)}</span>
                  <span>예산 {formatWon(foodBudget)}</span>
                </div>
              </div>
              {recordedBy && (
                <div className="flex items-center justify-between gap-2">
                  <span>과일 가게 · {recordedBy} 기록</span>
                  <strong className="text-expense">15,000원</strong>
                </div>
              )}
              {viewer === '지우' && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border px-4 py-3">
                  <div className="space-y-1">
                    <span className="flex items-center gap-1 text-xs font-semibold text-muted-foreground">
                      <LockKeyhole aria-hidden className="size-3.5" />
                      비공개 · 나만 보기
                    </span>
                    <p className="font-medium">내 비상금 통장</p>
                  </div>
                  <strong>{formatWon(500_000)}</strong>
                </div>
              )}
              <LandingNotice complete={Boolean(recordedBy && recordedBy !== viewer)}>
                {!recordedBy ? (
                  <>
                    과일값을 기록한 뒤 <strong>{other} 화면</strong>으로 바꿔 보세요.
                  </>
                ) : recordedBy === viewer ? (
                  <>
                    이제 <strong>{other} 화면</strong>으로 바꿔서 어떤 정보가 보이는지 확인해 보세요.
                  </>
                ) : (
                  <>
                    {recordedBy} 님이 기록한 과일값이 {viewer} 님 화면에도 보여요. 다시 입력할 필요 없어요.
                  </>
                )}
              </LandingNotice>
              <Button type="button" className="w-full" variant={recordedBy ? 'outline' : 'primary'} onClick={() => setRecordedBy(recordedBy ? null : viewer)}>
                {recordedBy ? '다시 체험하기' : '과일값 15,000원 기록하기'}
              </Button>
              <p className="text-xs leading-relaxed text-muted-foreground">화면을 바꿔 보는 체험 예시예요. 가족을 초대하려면 공동 참여가 가능한 플랜이 필요해요.</p>
            </CardContent>
          </Card>
        }
      >
        <p>장 보러 갈 때마다 가계부를 쓰는 사람에게 남은 식비를 물어보거나, 가계부 화면을 캡처해서 보내 준 적 있나요?</p>
        <p>
          지금 쓰는 가계부에 가족을 이메일로 초대하세요. <strong className="block">한 사람이 기록해도 가족이 함께 남은 예산을 확인할 수 있어요.</strong>
        </p>
        <p>한 사람이 몰아서 적어도 되고, 그때그때 편한 사람이 적어도 돼요. 함께 보면서 남은 식비로 이번 주에 얼마나 장을 볼지 정해 보세요.</p>
        <p>
          <strong className="block">생활비는 함께 관리하고, 개인 자산은 나만 볼 수 있어요.</strong> 통장이나 투자 자산을 등록할 때 비공개로 설정하면 다른 가족에게는 보이지 않아요.
        </p>
      </LandingStory>
    </>
  );
};
