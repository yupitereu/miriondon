import { cn } from '@repo/ui-core';

export const PlusPlanComparison = ({ expiryText, className }: { expiryText?: string | null; className?: string }) => (
  <div className={cn('overflow-hidden rounded-xl border border-dashed border-primary/40 bg-card text-left text-xs', className)}>
    <div className="grid grid-cols-[1fr_auto_auto] items-center gap-x-4 border-b border-border bg-muted/40 px-4 py-2 text-[11px] font-bold text-muted-foreground">
      <span>혜택 비교</span>
      <span className="w-12 text-center">무료</span>
      <span className="w-20 text-center text-primary">플러스</span>
    </div>
    <div className="divide-y divide-border px-4">
      <div className="grid grid-cols-[1fr_auto_auto] items-center gap-x-4 py-2.5">
        <span className="text-muted-foreground">월 요금</span>
        <span className="w-12 text-center text-muted-foreground tabular-nums">0원</span>
        <span className="w-20 text-center font-bold text-primary tabular-nums">
          <span className="mr-1 text-[10px] font-normal text-muted-foreground line-through">5,900원</span>0원
        </span>
      </div>
      <div className="grid grid-cols-[1fr_auto_auto] items-center gap-x-4 py-2.5">
        <span className="text-muted-foreground">월 AI 크레딧</span>
        <span className="w-12 text-center text-muted-foreground tabular-nums">0C</span>
        <span className="w-20 text-center font-bold text-foreground tabular-nums">1,500C</span>
      </div>
      <div className="grid grid-cols-[1fr_auto_auto] items-center gap-x-4 py-2.5">
        <span className="text-muted-foreground">참여 정원</span>
        <span className="w-12 text-center text-muted-foreground">1인</span>
        <span className="w-20 text-center font-bold text-foreground">최대 2인</span>
      </div>
    </div>
    {expiryText ? (
      <div className="flex items-center justify-between border-t border-border bg-primary-tint/50 px-4 py-2">
        <span className="text-muted-foreground">사용 기한</span>
        <span className="font-bold text-primary tabular-nums">{expiryText}까지</span>
      </div>
    ) : null}
  </div>
);
