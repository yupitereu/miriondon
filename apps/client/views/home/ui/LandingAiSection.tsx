'use client';

import { TransactionMobileRow } from '@repo/ui-composition';
import { Badge, Button, Switch, cn } from '@repo/ui-core';
import { BatteryFull, CircleCheck, ChevronDown, ChevronLeft, ChevronRight, FileSpreadsheet, FileText, Gift, ImageIcon, Menu, Send, Signal, SlidersHorizontal, Wifi } from 'lucide-react';
import Image from 'next/image';
import { Fragment, useEffect, useRef, useState } from 'react';

import { LandingActionHint } from './LandingActionHint';
import { examples, LandingAiReply, sampleAccounts } from './LandingAiReply';
import { LandingNotice } from './LandingNotice';
import { LandingStory } from './LandingStory';

import { MiniCardPlate } from '@/entities/card';
import { formatWon } from '@/shared/lib';

const transactions = [
  ['동네카페', 4500],
  ['식당', 12000],
  ['마트', 23500]
] as const;
const SampleAttachment = ({ name }: { name: string }) => {
  const sheet = name.endsWith('.xlsx');
  const Icon = sheet ? FileSpreadsheet : FileText;
  return (
    <div className="flex w-fit max-w-full items-center gap-2.5 rounded-xl border border-border bg-card px-3 py-2 text-left">
      <span className={cn('grid size-9 shrink-0 place-items-center rounded-lg', sheet ? 'bg-positive-tint text-positive' : 'bg-destructive-tint text-destructive')}>
        <Icon aria-hidden className="size-5" />
      </span>
      <div className="min-w-0">
        <p className="text-sm font-semibold">{name}</p>
        <p className="text-xs text-muted-foreground">{sheet ? 'Excel' : 'PDF'} · 예시 파일 첨부됨</p>
      </div>
    </div>
  );
};

const SampleComposer = ({ id, label, question, attachment, disabled, onSend }: { id: string; label: string; question: string; attachment?: string; disabled?: boolean; onSend: () => void }) => (
  <div className="space-y-2 rounded-2xl border border-border-strong bg-muted/30 p-2 focus-within:border-primary">
    {attachment && !attachment.endsWith('.png') && <SampleAttachment name={attachment} />}
    {attachment?.endsWith('.png') && (
      <div className="flex w-fit items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-2 text-xs">
        <ImageIcon aria-hidden className="size-4" />
        {attachment}
      </div>
    )}
    <div className="flex items-center gap-2">
      <textarea
        id={id}
        aria-label={label}
        readOnly
        rows={3}
        value={question}
        className="min-w-0 flex-1 resize-none bg-transparent px-1 text-base leading-relaxed outline-none [field-sizing:content]"
      />
      <Button type="button" disabled={disabled} onClick={onSend} className="min-h-11 shrink-0 gap-1.5 px-3">
        <Send aria-hidden className="size-4" />
        전송하기
      </Button>
    </div>
  </div>
);

const LandingAiConversation = () => {
  const [index, setIndex] = useState(0);
  const [history, setHistory] = useState<number[]>([]);
  const [topicSelected, setTopicSelected] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const attachment = examples[index]?.attachment;
  const chat = useRef<HTMLDivElement>(null);

  // 실제 메시지는 전송하지 않고, 선택한 예시의 답변만 잠시 뒤에 표시한다.
  useEffect(() => {
    if (!waiting) return;
    const timer = window.setTimeout(() => setWaiting(false), 550);
    return () => window.clearTimeout(timer);
  }, [waiting]);
  useEffect(() => {
    if (chat.current) chat.current.scrollTop = chat.current.scrollHeight;
  }, [history, waiting]);

  const send = (choice: number) => {
    if (waiting) return;
    setHistory((prev) => [...prev, choice]);
    setTopicSelected(false);
    setWaiting(true);
    setIndex((choice + 1) % examples.length);
  };
  return (
    <div className="min-w-0 space-y-4 rounded-3xl border border-border bg-card p-4 shadow-sm sm:p-6">
      <div className="flex items-center gap-2">
        <Image src="/kkuli.webp" width={44} height={44} unoptimized alt="" />
        <strong>꿀이</strong>
        <Badge variant="neutral">체험용 · 실제 저장 안 됨</Badge>
        {!!history.length && (
          <button
            type="button"
            className="ml-auto text-xs font-semibold text-muted-foreground"
            onClick={() => {
              setTopicSelected(false);
              setHistory([]);
              setWaiting(false);
              setIndex(0);
            }}
          >
            처음부터
          </button>
        )}
      </div>
      <div ref={chat} role="log" aria-label="꿀이 예시 대화" className="max-h-96 space-y-4 overflow-y-auto pr-1 text-sm leading-relaxed break-keep sm:text-base">
        {!history.length && <p className="w-fit rounded-2xl rounded-tl-sm bg-muted px-4 py-3">{examples[index]!.intro}</p>}
        {history.map((choice, i) => {
          const example = examples[choice]!;
          return (
            <div key={i} className="space-y-3">
              {example.attachment &&
                (example.attachment.endsWith('.png') ? (
                  <div className="ml-auto flex w-fit items-center gap-2 rounded-xl border border-border px-3 py-2 text-xs">
                    <ImageIcon aria-hidden className="size-4" />
                    {example.attachment}
                  </div>
                ) : (
                  <div className="flex justify-end">
                    <SampleAttachment name={example.attachment} />
                  </div>
                ))}
              <p className="ml-auto w-fit max-w-[88%] rounded-2xl rounded-br-sm bg-primary px-4 py-2.5 text-primary-foreground">{example.question}</p>
              <div className="flex items-start gap-2">
                <Image src="/kkuli.webp" width={32} height={32} unoptimized alt="꿀이" className="shrink-0" />
                <div className="min-w-0 rounded-2xl rounded-tl-sm bg-muted px-3 py-2.5">
                  {waiting && i === history.length - 1 ? <span className="text-sm text-muted-foreground motion-safe:animate-pulse">답변 작성 중…</span> : <LandingAiReply example={example} />}
                </div>
              </div>
            </div>
          );
        })}
      </div>
      <div className="space-y-3 border-t border-border pt-4">
        {history.length > 0 && topicSelected && (
          <p aria-live="polite" className="text-sm leading-relaxed break-keep text-muted-foreground">
            {examples[index]!.intro}
          </p>
        )}
        {examples[index]?.label === '계좌 등록' && (
          <figure className="mx-auto max-w-sm overflow-hidden rounded-xl border border-border bg-white text-left text-slate-900">
            <figcaption className="flex items-center justify-between bg-blue-800 px-4 py-2 text-xs text-white">
              <b>미리은행 · 내 계좌</b>
              <span>캡처 예시</span>
            </figcaption>
            <div className="divide-y divide-slate-100 px-4">
              {sampleAccounts.map(([name, amount], i) => (
                <div key={name} className="flex items-center justify-between gap-2 py-2 text-sm">
                  <div>
                    {name}
                    <p className="text-xs text-slate-500">••• •••• {i === 0 ? '1234' : '5678'}</p>
                  </div>
                  <b>{formatWon(amount)}</b>
                </div>
              ))}
            </div>
          </figure>
        )}
        <SampleComposer
          id="landing-ai-prompt"
          label="선택한 예시 질문"
          question={examples[index]!.question}
          attachment={attachment?.endsWith('.png') ? undefined : attachment}
          disabled={waiting}
          onSend={() => send(index)}
        />
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="질문 주제 선택">
          {examples.map(({ label }, i) => (
            <Button
              key={label}
              type="button"
              size="sm"
              variant={i === index ? 'default' : 'outline'}
              aria-pressed={i === index}
              onClick={() => {
                setIndex(i);
                setTopicSelected(true);
              }}
            >
              {label}
            </Button>
          ))}
        </div>
      </div>
      <p className="text-xs leading-relaxed text-muted-foreground">예시 대화에서 저장해도 실제 가계부에는 반영되지 않아요. 실제 꿀이에게는 AI 크레딧을 사용해 자유롭게 질문할 수 있어요.</p>
    </div>
  );
};

const CardAppCapture = () => (
  <figure className="rounded-2xl bg-muted/70 px-2 py-5 sm:px-5">
    <figcaption className="mb-3 flex items-center justify-center gap-1.5 text-xs font-medium text-muted-foreground">
      <ImageIcon aria-hidden="true" className="size-4" />
      카드사 앱 캡처 예시
    </figcaption>
    <div className="mx-auto max-w-[370px] overflow-hidden rounded-2xl bg-white text-sm tracking-tight text-slate-950 shadow-md ring-1 ring-black/5 tabular-nums">
      <div aria-hidden="true" className="flex items-center gap-1 px-5 pt-2 text-xs font-bold">
        <span className="mr-auto">9:41</span>
        <Signal className="size-4" />
        <Wifi className="size-4" />
        <BatteryFull className="size-5" />
      </div>
      <div className="flex items-center justify-between px-4 py-3">
        <ChevronLeft aria-hidden="true" className="size-5" />
        <b className="text-base">카드 이용내역</b>
        <Menu aria-hidden="true" className="size-5" />
      </div>
      <div className="flex border-b border-slate-200 text-center text-sm font-semibold">
        <span className="flex-1 border-b-2 border-blue-700 py-2 text-blue-700">국내 이용</span>
        <span className="flex-1 py-2 text-slate-500">해외 이용</span>
      </div>
      <div className="space-y-3 px-4 py-4">
        <div className="flex items-center gap-2 font-semibold">
          <MiniCardPlate issuer="미리카드" last4="1234" color="ocean" orientation="vertical" size="sm" />
          <span>미리 생활카드 (1234)</span>
          <ChevronDown aria-hidden="true" className="ml-auto size-4" />
        </div>
        <div className="flex flex-wrap items-baseline justify-between gap-1">
          <span className="text-xs text-slate-600">카드 이용 내역 {transactions.length}건</span>
          <strong className="text-xl">{formatWon(transactions.reduce((sum, [, amount]) => sum + amount, 0))}</strong>
        </div>
      </div>
      <div className="flex items-center justify-between bg-slate-100 px-4 py-2 text-xs font-medium text-slate-600">
        1월 8일 ~ 1월 9일
        <SlidersHorizontal aria-hidden="true" className="size-3.5" />
      </div>
      <ul className="divide-y divide-slate-100 px-4">
        {[2, 1, 0].map((i) => {
          const [name, amount] = transactions[i]!;
          return (
            <li key={name} className="flex items-center gap-2 py-3">
              <div>
                <strong>{name}</strong>
                <p className="mt-1 text-xs text-slate-500">{['1월 8일 09:12', '1월 8일 12:34', '1월 9일 18:21'][i]}</p>
              </div>
              <div className="ml-auto text-right">
                <b className="text-base">{formatWon(amount)}</b>
                <p className="mt-1 text-xs text-slate-500">
                  <span className="text-blue-700">승인</span> · 일시불
                </p>
              </div>
              <ChevronRight aria-hidden="true" className="size-4 text-slate-400" />
            </li>
          );
        })}
      </ul>
    </div>
  </figure>
);

const LandingAiReview = () => {
  const [stage, setStage] = useState(0);
  const [selected, setSelected] = useState([false, true, true]);
  const sum = transactions.reduce((total, [, amount], i) => total + (selected[i] ? amount : 0), 0);
  const added = transactions.filter((_, i) => selected[i]);
  const toggle = (index: number) => setSelected((prev) => prev.map((value, i) => (i === index ? !value : value)));
  return (
    <article className="space-y-4 rounded-3xl border border-border bg-card p-5 sm:p-7">
      <div className="flex items-center gap-1.5 sm:gap-2">
        {['내역 올리기', '확인하기', '결과 보기'].map((label, i) => (
          <Fragment key={label}>
            {i > 0 && <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />}
            <Button
              type="button"
              aria-pressed={stage === i}
              variant={stage === i ? 'primary' : 'outline'}
              disabled={i === 2 && !sum}
              onClick={() => setStage(i)}
              className="min-w-0 flex-1 px-2 whitespace-nowrap sm:px-3"
            >
              {label}
            </Button>
          </Fragment>
        ))}
      </div>
      <LandingNotice complete={stage === 2}>
        {
          [
            '어제 카페에서 쓴 4,500원은 이미 적었어요. 카드 내역 세 건을 꿀이에게 보내고, 어떤 걸 새로 적을지 확인해 볼까요?',
            '카페 내역은 날짜와 금액이 같아 일단 뺐어요. 같은 날 커피를 두 번 샀다면 카페도 선택해 주세요.',
            selected[0] ? '카페에서 두 번 결제한 걸로 보고, 원래 적어 둔 커피값 외에 4,500원을 한 번 더 추가했어요.' : '커피값 4,500원은 이미 가계부에 있어서 다시 적지 않았어요.'
          ][stage]
        }
      </LandingNotice>
      {stage === 0 ? (
        <CardAppCapture />
      ) : stage === 1 ? (
        <div className="rounded-xl border border-border bg-card px-4 text-sm">
          <div className="flex items-center justify-between gap-2 border-b border-border py-3">
            <strong>지출 등록 확인</strong>
            <Badge variant="count">{added.length}건 선택</Badge>
          </div>
          <ul className="divide-y divide-border">
            {transactions.map(([name, amount], i) => (
              <li key={name} className="relative">
                <Switch
                  aria-label={name + ' 적용'}
                  checked={selected[i]}
                  onCheckedChange={() => toggle(i)}
                  wrapperClassName="absolute left-0 top-1 z-10"
                  className="relative h-[18px] w-[30px] after:absolute after:inset-x-[-8px] after:inset-y-[-14px] [&>span]:size-3 [&>span[data-state=checked]]:translate-x-3"
                />
                <TransactionMobileRow
                  buttonClassName={cn('py-3 [&>div:first-child]:min-h-6 [&>div:first-child]:pl-9', !selected[i] && 'opacity-60')}
                  onClick={() => toggle(i)}
                  showChevron={false}
                  date={i === 2 ? '1월 9일' : '1월 8일'}
                  category={<Badge variant="neutral">{['카페', '외식', '장보기'][i]}</Badge>}
                  content={<strong className="text-sm">{name}</strong>}
                  amount={<strong className="text-sm text-expense tabular-nums">{formatWon(amount)}</strong>}
                  metadata={<span className="text-xs text-muted-foreground">미리 생활카드 (1234)</span>}
                />
                {i === 0 && (
                  <div className="pb-3">
                    <Badge variant={selected[0] ? 'positive' : 'neutral'}>{selected[0] ? '별도 지출로 추가' : '중복 자동 제외'}</Badge>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="rounded-xl border border-border bg-card p-4 text-sm" aria-live="polite">
          <strong className="text-base">가계부에 {added.length}건을 새로 적었어요</strong>
          <p className="mt-4 text-xs font-medium text-muted-foreground">원래 있던 지출</p>
          <div className="flex justify-between gap-2 py-2">
            <span>1월 8일 · 동네카페</span>
            <b>4,500원</b>
          </div>
          <p className="mt-2 border-t border-border pt-3 text-xs font-medium text-primary">이번에 추가한 지출 · {formatWon(sum)}</p>
          {transactions.map(
            ([name, amount], i) =>
              selected[i] && (
                <div key={name} className="flex justify-between gap-2 py-2">
                  <span>
                    {i === 2 ? '1월 9일' : '1월 8일'} · {name}
                  </span>
                  <b className="text-expense">{formatWon(amount)}</b>
                </div>
              )
          )}
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
            <b>총 {added.length + 1}건</b>
            <strong className="text-lg text-primary">합계 {formatWon(4500 + sum)}</strong>
          </div>
        </div>
      )}
      {stage === 0 ? (
        <>
          <SampleComposer
            id="landing-card-prompt"
            label="카드 내역 정리 요청"
            attachment="카드 이용 내역 캡처.png"
            question="이거 지출로 넣어줘. 어제 커피값은 내가 적어 놓은 것 같은데 확인해 줘."
            onSend={() => setStage(1)}
          />
          <button type="button" className="text-sm font-bold text-primary" onClick={() => setStage(2)}>
            저장 결과 먼저 보기 ↗
          </button>
        </>
      ) : (
        <Button
          type="button"
          className="w-full justify-center"
          disabled={stage === 1 && !sum}
          onClick={() => {
            if (stage === 2) setSelected([false, true, true]);
            setStage(stage === 1 ? 2 : 0);
          }}
        >
          {stage === 1 ? formatWon(sum) + ' 저장해 보기' : '다시 해보기'}
        </Button>
      )}
      <p className="text-xs text-muted-foreground">미리 준비한 예시로 진행해요. 실제 장부에 저장되지 않으며, 실제 AI 비서 이용 시에는 크레딧이 필요해요.</p>
    </article>
  );
};
const LandingAiMemory = () => (
  <figure className="rounded-3xl border border-border bg-card p-5 shadow-sm sm:p-7">
    <figcaption className="text-sm font-semibold text-muted-foreground">꿀이에게 이렇게 말해 보세요</figcaption>
    <blockquote className="mt-2 break-keep text-balance text-lg font-bold leading-relaxed tracking-tight sm:text-xl">“앞으로 동네카페는 식비 말고 카페로 넣어줘”</blockquote>
    <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
      꿀이가 규칙을 제안하면 <strong className="text-primary">‘가계부 설정에서 검토하기’</strong>를 누르세요. ‘내 규칙’에 추가된 내용을 확인하고 <strong>‘저장’</strong>을 누르면 돼요.
    </p>
    <dl className="mt-5 border-t border-border pt-4 text-sm">
      <div className="flex items-center justify-between gap-2 px-3 py-3">
        <dt>
          <span className="block text-xs text-muted-foreground">규칙을 저장하기 전</span>
          <b>동네카페 · 4,500원</b>
        </dt>
        <dd className="font-semibold text-muted-foreground">식비</dd>
      </div>
      <div className="flex items-center justify-between gap-2 rounded-xl bg-positive/10 px-3 py-3">
        <dt>
          <span className="block text-xs font-semibold text-positive">다음 대화에서 꿀이의 제안</span>
          <b>동네카페 · 5,000원</b>
        </dt>
        <dd className="flex shrink-0 items-center gap-1 font-bold text-positive">
          <CircleCheck aria-hidden="true" className="size-4" />
          카페
        </dd>
      </div>
    </dl>
  </figure>
);

export const LandingAiSection = () => (
  <div id="ai-assistant" className="scroll-mt-16">
    <LandingStory
      id="why"
      tone="lavender"
      eyebrow="미리온돈의 AI 비서, 꿀이"
      title={
        <>
          가계부 얘기라면 뭐든
          <br />
          꿀이에게 편하게 말해 보세요.
        </>
      }
      example={
        <div className="space-y-4 rounded-3xl border border-border bg-card p-5 text-base leading-relaxed shadow-lg sm:p-7">
          <div className="flex items-center gap-2">
            <Image src="/kkuli.webp" width={56} height={56} alt="" unoptimized />
            <b>꿀이</b>
            <Badge className="ml-auto" variant="neutral">
              대화 예시
            </Badge>
          </div>
          <p className="ml-auto w-fit max-w-[86%] rounded-xl bg-primary px-4 py-3 text-primary-foreground">나 이번 달에 커피값 얼마나 썼지?</p>
          <p className="mr-6 w-fit rounded-xl bg-muted px-4 py-3">
            지금까지 8번, 총 <b>36,000원</b> 썼어요.
          </p>
          <p className="ml-auto w-fit max-w-[86%] rounded-xl bg-primary px-4 py-3 text-primary-foreground">아 맞다. 오늘 라떼 5천 원도 추가해 줘</p>
          <div className="mr-6 rounded-xl bg-muted px-4 py-3">
            오늘 카페 지출로 적어 둘게요. 확인하고 저장하면 이번 달 커피값은 <b>41,000원</b>이에요.
            <div className="my-2 flex justify-between rounded-xl border border-border bg-card p-3">
              카페 · 라떼 <strong>5,000원</strong>
            </div>
            <small>저장 전 · 결제수단 확인 필요</small>
          </div>
        </div>
      }
    >
      <p>
        이번 달에 얼마를 더 쓸 수 있는지 알려면 가계부를 꾸준히 써야 하잖아요.
        <span className="block text-balance">그런데 가계부 쓰는 것부터 귀찮으면 어떡하죠?</span>
      </p>
      <p>
        어떤 메뉴를 열지, 어떤 형식으로 적을지 고민하지 말고 <strong className="block text-balance">평소 채팅하듯 편하게 말해 보세요.</strong>
        <span className="block text-balance">“이번 달에 왜 이렇게 많이 썼지?” 하고 묻다가 “그럼 다음 달 예산도 같이 짜 보자” 하고 이어가도 돼요.</span>
      </p>
      <p>
        <strong>음성으로 말하거나 메모, 사진, 급여명세서, 쓰던 엑셀도 그대로 보내면 돼요.</strong>
      </p>
    </LandingStory>
    <LandingStory
      id="demo"
      grouped
      tone="plain"
      eyebrow="로그인 없이 해보는 샘플 대화"
      title={<>꿀이에게 뭘 부탁하고 싶으세요?</>}
      example={
        <>
          <LandingAiConversation />
          <aside className="mt-4 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 rounded-2xl bg-primary-tint/55 px-4 py-3 text-center text-sm break-keep">
            <span className="inline-flex items-center gap-1.5 font-bold text-primary">
              <Gift aria-hidden className="size-4" />
              베타 참여 혜택
            </span>
            <span>플러스 6개월 무료 · 매월 AI 크레딧 1,500개</span>
            <a href="#pricing" className="font-semibold text-primary underline underline-offset-4">
              혜택 자세히 보기 ↓
            </a>
          </aside>
        </>
      }
      centered
    >
      <LandingActionHint>주제를 고른 뒤 ‘전송하기’를 눌러 보세요.</LandingActionHint>
    </LandingStory>
    <LandingStory
      id="cardDemo"
      grouped
      tone="plain"
      eyebrow="AI 가계부 · 카드 이용내역 정리"
      title={
        <>
          자동으로 적어준다는데,
          <br />왜 내가 다시 맞추고 있을까요?
        </>
      }
      example={<LandingAiReview />}
      centered
    >
      <p>
        빠진 결제는 없는지, 같은 커피값이 두 번 들어가진 않았는지.
        <span className="block text-balance">결국 카드 앱을 켜고 하나씩 비교하게 되죠.</span>
      </p>
      <p>
        카드 내역을 캡처해서 꿀이에게 보내 보세요.
        <span className="block text-balance">
          꿀이가 기존 기록과 비교해 주면, <strong>빠진 내역만 골라 저장할 수 있어요.</strong>
        </span>
      </p>
    </LandingStory>
    <LandingStory
      id="remember"
      reverse
      tone="mint"
      eyebrow="꿀이가 기억하는 우리 집 기준"
      title={
        <>
          어제도 ‘카페’로 고쳤는데
          <br />
          오늘 또 식비로 잡혔어요.
        </>
      }
      example={<LandingAiMemory />}
    >
      <p>
        <strong className="block">같은 가게에서 쓴 돈을 매번 다시 분류할 필요 없어요.</strong>커피값을 식비와 따로 관리한다면 꿀이에게 한 번만 알려 주세요. 규칙을 저장하면 다음 대화부터는 금액이
        달라도 동네카페에서 쓴 돈을 ‘카페’로 제안해요.
      </p>
    </LandingStory>
  </div>
);
