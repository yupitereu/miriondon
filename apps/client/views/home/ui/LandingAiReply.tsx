import { Button } from '@repo/ui-core';
import { CircleCheck } from 'lucide-react';
import { useState } from 'react';

import { formatWon } from '@/shared/lib';

export const sampleAccounts = [
  ['생활비 통장', 800_000],
  ['여행 적금', 1_200_000]
] as const;

type Example = {
  label: string;
  intro: string;
  question: string;
  attachment?: string;
  reply: string;
  proposal?: {
    rows: readonly (readonly [string, string])[];
    action: string;
    personalRule?: string;
    done: string;
  };
};

export const examples: Example[] = [
  {
    label: '계좌 등록',
    intro: '통장을 하나씩 입력하기 번거롭죠? 은행 앱의 계좌 목록을 캡처해서 보내 보세요.',
    question: '이 계좌들 잔액까지 자산으로 등록해 줘',
    attachment: '계좌 목록 캡처.png',
    reply: '미리은행 계좌 2개를 찾았어요. 이 잔액으로 등록할까요?',
    proposal: { rows: sampleAccounts.map(([name, value]) => [name, formatWon(value)]), action: '계좌 2개 등록하기', done: '생활비 통장과 여행 적금을 자산에 등록했어요.' }
  },
  {
    label: '지출 묻기',
    intro: '지난달에 배달 음식을 몇 번 시켰을까요? 가계부에서 횟수와 금액을 찾아드릴게요.',
    question: '지난달에 배달 음식에 얼마 썼어?',
    reply: '지난달 배달 음식으로 6번, 총 92,000원을 썼어요.'
  },
  {
    label: '한 줄로 적기',
    intro: '점심값이랑 편의점에서 쓴 돈, 한 번에 말해 주세요. 두 건으로 나눠 적을게요.',
    question: '점심 만 이천 원, 편의점 3200원. 둘 다 오늘 체크카드로 썼어',
    reply: '오늘 체크카드로 쓴 두 건을 이렇게 기록할까요?',
    proposal: {
      rows: [
        ['점심', '12,000원'],
        ['편의점', '3,200원'],
        ['합계', '15,200원']
      ],
      action: '지출 2건 저장하기',
      done: '오늘 체크카드 지출 2건, 총 15,200원을 기록했어요.'
    }
  },
  {
    label: '월급 정리',
    intro: '급여명세서를 보내 주세요. 얼마를 받고 무엇이 빠졌는지, 통장에 들어온 금액까지 정리할게요.',
    question: '이번 달 급여명세서야. 월급 내역 좀 정리해 줘.',
    attachment: '급여명세서.pdf',
    reply: '급여명세서를 확인했어요. 이번 달 월급을 이대로 등록할까요?',
    proposal: {
      rows: [
        ['지급액', '3,200,000원'],
        ['공제액', '−400,000원'],
        ['실수령액', '2,800,000원'],
        ['입금 계좌', '생활비 통장']
      ],
      action: '월급 등록하기',
      done: '이번 달 월급으로 실수령액 280만 원을 기록했어요.'
    }
  },
  {
    label: '반복 지출',
    intro: '매달 빠져나가는 구독료가 있나요? 지난 지출에서 같은 금액이 반복된 내역을 찾아볼게요.',
    question: '매달 나가는 돈 중에 고정 지출로 넣을 만한 거 있어?',
    reply: '매달 같은 날 음악 구독료가 나가요. 고정 지출로 등록할까요?',
    proposal: {
      rows: [
        ['음악 구독료', '9,900원'],
        ['결제일', '매달 15일']
      ],
      action: '고정 지출 등록하기',
      done: '음악 구독료 9,900원을 매달 15일 고정 지출로 등록했어요.'
    }
  },
  {
    label: '우리 집 규칙',
    intro: '커피값을 식비와 따로 관리하세요? 자주 가는 카페를 어떤 항목으로 분류할지 알려 주세요.',
    question: '앞으로 동네카페는 식비 말고 카페로 넣어줘',
    reply: '동네카페 분류 규칙을 제안했어요. 가계부 설정에서 내용을 확인하고 저장해 주세요.',
    proposal: {
      rows: [
        ['사용처', '동네카페'],
        ['분류', '식비 → 카페']
      ],
      action: '가계부 설정에서 검토하기',
      personalRule: '동네카페에서 쓴 돈은 식비 대신 카페로 분류해 줘.',
      done: '꿀이 규칙을 저장했어요. 다음 질문부터 동네카페 지출을 카페로 제안할게요.'
    }
  },
  {
    label: '엑셀 정리',
    intro: '엑셀에 적어 둔 지출을 다시 입력하기 번거롭죠? 쓰던 가계부 파일을 보내 주시면 날짜와 사용처, 금액을 읽어 정리할게요.',
    question: '쓰던 엑셀 가계부야. 지난달 지출을 미리온돈으로 옮겨 줘.',
    attachment: '우리 집 가계부.xlsx',
    reply: '지난달 지출 20건을 찾았어요. 항목별로 나눠 봤는데, 이대로 옮길까요?',
    proposal: {
      rows: [
        ['식비 · 12건', '246,000원'],
        ['교통비 · 5건', '54,000원'],
        ['생활용품 · 3건', '62,000원'],
        ['합계 · 20건', '362,000원']
      ],
      action: '지출 20건 옮기기',
      done: '지난달 지출 20건을 미리온돈에 옮겼어요. 지출 내역에서 날짜별로 확인할 수 있어요.'
    }
  },
  {
    label: '예산 바꾸기',
    intro: '이번 달 식비가 빠듯한가요? 예산을 얼마로 바꿀지 말해 주세요.',
    question: '이번 달 식비 예산 50만 원으로 바꿔 줘',
    reply: '이번 달 식비 예산을 이렇게 변경할까요?',
    proposal: { rows: [['식비 예산', '450,000원 → 500,000원']], action: '변경하기', done: '이번 달 식비 예산을 50만 원으로 변경했어요.' }
  }
];

/** 대화마다 확인 상태를 분리하고 실제 장부에는 요청을 보내지 않는다. */
export const LandingAiReply = ({ example }: { example: Example }) => {
  const [decision, setDecision] = useState<'pending' | 'review' | 'done' | 'cancelled'>('pending');
  const { proposal, reply } = example;
  if (!proposal) return <p>{reply}</p>;
  if (decision === 'cancelled') return <p>취소했어요. 가계부는 그대로예요.</p>;
  if (decision === 'done')
    return (
      <p className="flex items-start gap-2 font-semibold text-positive">
        <CircleCheck className="mt-1 size-4 shrink-0" aria-hidden />
        {proposal.done}
      </p>
    );
  const reviewing = decision === 'review';
  return (
    <>
      {reviewing ? (
        <section className="space-y-2 rounded-xl bg-card p-3 text-sm">
          <h4 className="font-bold">AI 비서 꿀이 규칙</h4>
          <p className="text-muted-foreground">이 가계부에서 다음 질문부터 적용해요. 두 규칙이 다르면 공통 규칙을 우선해요.</p>
          <strong className="block">내 규칙</strong>
          <p className="rounded-lg border border-border p-3">{proposal.personalRule}</p>
        </section>
      ) : (
        <>
          <p>{reply}</p>
          <dl className="my-3 divide-y divide-border rounded-xl bg-card px-3 text-sm tabular-nums">
            {proposal.rows.map(([name, value]) => (
              <div key={name} className="flex flex-wrap items-center justify-between gap-x-2 py-2">
                <dt className="text-muted-foreground">{name}</dt>
                <dd className="font-bold">{value}</dd>
              </div>
            ))}
          </dl>
        </>
      )}
      <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => setDecision(reviewing ? 'pending' : 'cancelled')}>
          취소
        </Button>
        <Button type="button" size="sm" className="h-auto min-h-8 whitespace-normal break-keep" onClick={() => setDecision(proposal.personalRule && !reviewing ? 'review' : 'done')}>
          {reviewing ? '저장' : proposal.action}
        </Button>
      </div>
    </>
  );
};
