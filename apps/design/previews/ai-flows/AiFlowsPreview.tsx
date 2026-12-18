'use client';

import { ResponsiveOverlay, ResponsiveOverlayBody, ResponsiveOverlayContent, ResponsiveOverlayFooter, ResponsiveOverlayHeader, ResponsiveOverlayTitle } from '@repo/ui-composition';
import { Button, Card, Input } from '@repo/ui-core';
import { ArrowRight, ArrowUp, FileText, Paperclip, Sparkles } from 'lucide-react';
import { useState } from 'react';

import { AiCardReviewExample } from '@/previews/settings/AiCardReviewExample';
import { AiReviewExample } from '@/shared/AiReviewExample';

const scenarios = [
  { id: 'entry', label: '채팅 입력' },
  { id: 'file', label: '파일 첨부' },
  { id: 'queue', label: '복합 요청' },
  { id: 'card', label: '카드 여러 건 검토' },
  { id: 'query', label: '가계부 조회' }
] as const;
type Scenario = (typeof scenarios)[number]['id'];
export const AiFlowsPreview = () => {
  const [scenario, setScenario] = useState<Scenario>('entry');
  const [expenseOpen, setExpenseOpen] = useState(false);
  const [cardOpen, setCardOpen] = useState(false);
  const [queueStep, setQueueStep] = useState(0);
  const [queueCancelled, setQueueCancelled] = useState(false);
  const [queueOpen, setQueueOpen] = useState(false);
  const [queueName, setQueueName] = useState('생활비 통장');
  const [queueBalance, setQueueBalance] = useState('1500000');
  const [cardVersion, setCardVersion] = useState(0);
  return (
    <main className="min-h-screen bg-background px-4 py-6 text-foreground sm:py-10">
      <div className="mx-auto max-w-3xl space-y-5">
        <header>
          <p className="text-xs font-semibold text-primary">미리온돈 디자인 시안</p>
          <h1 className="mt-1 text-xl font-bold">AI 비서 꿀이 흐름</h1>
          <p className="mt-1 text-sm text-muted-foreground">상황을 선택해 채팅과 검토 화면을 살펴보세요.</p>
        </header>
        <nav aria-label="AI 비서 꿀이 예시" className="flex flex-wrap gap-2">
          {scenarios.map((item) => (
            <Button
              key={item.id}
              variant={scenario === item.id ? 'primary' : 'outline'}
              size="sm"
              aria-pressed={scenario === item.id}
              onClick={() => {
                setScenario(item.id);
                setQueueStep(0);
                setQueueCancelled(false);
              }}
            >
              {item.label}
            </Button>
          ))}
        </nav>
        <Card padding="none" className="gap-0 overflow-hidden">
          <div className="flex items-center gap-3 border-b border-border px-4 py-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary-tint text-primary">
              <Sparkles className="size-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-sm font-bold">AI 비서 꿀이</h2>
              <p className="text-xs text-muted-foreground">우리집 가계부 · 잔여 크레딧 3,400C</p>
            </div>
          </div>
          <div className="flex min-h-80 flex-col gap-4 bg-muted/20 p-4 sm:p-5">
            <div className="ml-auto max-w-[90%] rounded-xl bg-primary px-4 py-3 text-sm leading-relaxed text-primary-foreground">
              {scenario === 'entry' ? (
                '점심과 장보기 등 이번 지출 내역을 정리해 줘.'
              ) : scenario === 'file' ? (
                <>
                  이 카드 내역 정리해 줘.
                  <div className="mt-2 flex items-center gap-2 text-xs">
                    <FileText className="size-4" /> 11월_카드이용내역.pdf
                  </div>
                </>
              ) : scenario === 'queue' ? (
                '급여 통장 이름을 생활비 통장으로 바꾸고 잔액을 150만원으로 수정해 줘.'
              ) : scenario === 'card' ? (
                '새 카드를 등록하고 기존 카드를 수정·삭제해 줘.'
              ) : (
                '이번 달 식비 얼마나 썼어?'
              )}
            </div>
            <div className="max-w-[95%] space-y-3 rounded-xl bg-card p-4 text-sm leading-relaxed shadow-sm">
              {scenario === 'entry' ? (
                <>
                  <p>지출 내역을 정리했어요. 내용을 확인하고 저장해 주세요.</p>
                  <Button variant="outline" size="sm" onClick={() => setExpenseOpen(true)}>
                    지출 내역 검토 <ArrowRight />
                  </Button>
                </>
              ) : null}
              {scenario === 'file' ? (
                <>
                  <p>카드 이용내역에서 지출을 찾았어요. 카드와 분류를 확인한 뒤 저장해 주세요.</p>
                  <div className="rounded-md bg-muted p-3 text-xs">
                    <p className="font-semibold">11월_카드이용내역.pdf</p>
                    <p className="mt-1 text-muted-foreground">확인이 필요한 지출이 있어요.</p>
                  </div>
                  <Button variant="outline" size="sm" onClick={() => setExpenseOpen(true)}>
                    지출 내역 검토 <ArrowRight />
                  </Button>
                </>
              ) : null}
              {scenario === 'queue' ? (
                <>
                  {queueCancelled ? (
                    <p>남은 작업을 취소했어요. 이미 저장한 작업은 유지돼요.</p>
                  ) : queueStep === 0 ? (
                    <>
                      <p>먼저 자산 정보를 확인한 뒤 보유량을 수정할게요.</p>
                      <Button size="sm" onClick={() => setQueueOpen(true)}>
                        자산 정보 검토
                      </Button>
                    </>
                  ) : queueStep === 1 ? (
                    <>
                      <p>{queueName}으로 이름을 변경했어요. 다음으로 보유량을 확인할까요?</p>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          size="sm"
                          onClick={() => {
                            setQueueStep(2);
                            setQueueOpen(true);
                          }}
                        >
                          다음 작업
                        </Button>
                        <Button variant="outline" size="sm" onClick={() => setQueueCancelled(true)}>
                          남은 작업 취소
                        </Button>
                      </div>
                    </>
                  ) : queueStep === 2 ? (
                    <>
                      <p>{queueName}의 보유량을 확인해 주세요.</p>
                      <Button size="sm" onClick={() => setQueueOpen(true)}>
                        보유량 검토
                      </Button>
                    </>
                  ) : (
                    <p>
                      {queueName}의 보유량을 {Number(queueBalance).toLocaleString()}원으로 변경했어요. 요청한 작업을 모두 확인했어요.
                    </p>
                  )}
                </>
              ) : null}
              {scenario === 'card' ? (
                <>
                  <p>카드 등록·수정·삭제 요청을 정리했어요. 내용을 확인해 주세요.</p>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setCardVersion((value) => value + 1);
                      setCardOpen(true);
                    }}
                  >
                    카드 검토 <ArrowRight />
                  </Button>
                </>
              ) : null}
              {scenario === 'query' ? (
                <>
                  <p>
                    11월 식비로 <strong>428,000원</strong>을 기록했어요.
                  </p>
                  <div className="rounded-md bg-muted p-3 text-xs text-muted-foreground">
                    우리집 가계부 · 전체 구성원 · 2026.11.01~11.30
                    <br />
                    등록된 지출 내역 기준
                  </div>
                  <Button variant="outline" size="sm" onClick={() => setScenario('entry')}>
                    지출 예시 보기 <ArrowRight />
                  </Button>
                </>
              ) : null}
            </div>
          </div>
          <div className="border-t border-border p-3">
            <div className="flex items-center justify-between rounded-lg border border-border-strong px-3 py-2 text-sm text-muted-foreground">
              <span>안녕하세요, AI 비서 꿀이예요!</span>
              <span className="flex gap-3">
                <Paperclip className="size-4" aria-hidden="true" />
                <ArrowUp className="size-4" aria-hidden="true" />
              </span>
            </div>
          </div>
        </Card>
      </div>
      <AiReviewExample open={expenseOpen} onOpenChange={setExpenseOpen} />
      <AiCardReviewExample key={cardVersion} open={cardOpen} onOpenChange={setCardOpen} />
      <ResponsiveOverlay open={queueOpen} onOpenChange={setQueueOpen}>
        <ResponsiveOverlayContent aria-describedby={undefined}>
          <ResponsiveOverlayHeader>
            <ResponsiveOverlayTitle>{queueStep === 0 ? '자산 정보 검토' : '자산 보유량 검토'}</ResponsiveOverlayTitle>
          </ResponsiveOverlayHeader>
          <ResponsiveOverlayBody>
            <p className="text-sm text-muted-foreground">AI에게 요청한 내용이 잘 반영되었는지 확인해 주세요.</p>
            {queueStep === 0 ? (
              <>
                <p className="text-sm font-semibold">급여 통장</p>
                <label htmlFor="queue-name" className="text-sm font-semibold">
                  변경할 자산명
                </label>
                <Input id="queue-name" value={queueName} onChange={(event) => setQueueName(event.target.value)} />
              </>
            ) : (
              <>
                <p className="text-sm font-semibold">{queueName}</p>
                <p className="text-xs text-muted-foreground">현재 보유량 2,000,000원</p>
                <label htmlFor="queue-balance" className="text-sm font-semibold">
                  변경할 보유량
                </label>
                <Input id="queue-balance" inputMode="numeric" value={queueBalance} suffix="원" onChange={(event) => setQueueBalance(event.target.value.replace(/\D/g, ''))} />
              </>
            )}
          </ResponsiveOverlayBody>
          <ResponsiveOverlayFooter>
            <Button variant="outline" onClick={() => setQueueOpen(false)}>
              취소
            </Button>
            <Button
              disabled={queueStep === 0 ? !queueName.trim() : !queueBalance}
              onClick={() => {
                setQueueOpen(false);
                setQueueStep(queueStep === 0 ? 1 : 3);
              }}
            >
              저장
            </Button>
          </ResponsiveOverlayFooter>
        </ResponsiveOverlayContent>
      </ResponsiveOverlay>
    </main>
  );
};
