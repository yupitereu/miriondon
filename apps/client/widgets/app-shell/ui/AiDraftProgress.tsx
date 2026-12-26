import { Button, cn } from '@repo/ui-core';
import { Check, SkipForward } from 'lucide-react';

type Step = { key: string; label: string; count: number; saved: number; done: boolean; failed: boolean; result: string };

/** 혼합 등록의 유형별 건수와 처리 결과를 표시한다. 단계 이동은 검토 화면에서 저장하거나 건너뛸 때만 일어난다. */
export const AiDraftProgress = ({ steps, index }: { steps: Step[]; index: number }) => (
  <ol aria-label="등록 진행 상황" className="mb-3 flex w-full items-start rounded-xl bg-muted/50 py-3 text-xs">
    {steps.map((step, i) => {
      const current = i === index;
      const status = step.done ? step.result : step.failed ? '저장 실패' : current ? '진행 중' : '대기';
      return (
        <li
          key={step.key}
          aria-label={`${i + 1}/${steps.length}단계 · ${step.label} · ${step.count}건 · ${status}`}
          aria-current={current ? 'step' : undefined}
          className={cn('relative flex min-w-0 flex-1 flex-col items-center gap-1 text-center text-muted-foreground', current && 'font-semibold text-primary')}
        >
          {i > 0 && <span aria-hidden="true" className="absolute top-3 right-1/2 w-full border-t border-border-strong" />}
          <span
            aria-hidden="true"
            className={cn(
              'relative z-10 flex size-6 items-center justify-center rounded-full border border-border bg-card tabular-nums',
              current && 'border-primary bg-primary text-primary-foreground',
              step.done && step.saved > 0 && 'text-positive'
            )}
          >
            {step.done ? step.saved ? <Check className="size-4" /> : <SkipForward className="size-3.5" /> : i + 1}
          </span>
          <span className="break-keep">{step.label}</span>
          <span className="tabular-nums">{step.count}건</span>
          <span className={cn('break-keep', step.failed && 'text-destructive')}>{status}</span>
        </li>
      );
    })}
  </ol>
);

/** 닫기는 검토를 중단해 이어서 검토할 수 있게 하고, 건너뛰기는 현재 단계의 미저장 항목을 제외한다. */
export const AiDraftActions = ({ onClose, onSkip, saving }: { onClose: () => void; onSkip?: () => void; saving: boolean }) => (
  <>
    <Button type="button" variant="outline" disabled={saving} onClick={onClose}>
      닫기
    </Button>
    {onSkip && (
      <Button type="button" variant="outline" disabled={saving} onClick={onSkip}>
        건너뛰기
      </Button>
    )}
  </>
);
