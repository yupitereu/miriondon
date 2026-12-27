import { CalendarDays, ChartColumn, ChevronRight } from 'lucide-react';

const actions = {
  review: { label: '소비 돌아보기', description: '많이 쓴 날과 무지출일', icon: ChartColumn, color: 'text-primary/80' },
  calendar: { label: '수입·지출 캘린더', description: '날짜별 수입과 지출', icon: CalendarDays, color: 'text-income/80' }
};

export const MonthlySettlementAction = ({ action, month, onClick }: { action: keyof typeof actions; month: number; onClick: () => void }) => {
  const { label, description, icon: Icon, color } = actions[action];
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={onClick}
      className="group flex min-h-14 min-w-0 cursor-pointer items-center gap-1 rounded-lg border border-border bg-card bg-linear-to-r from-primary/4 to-card to-40% px-2 text-left transition-colors hover:border-border-strong focus-visible:outline-2 focus-visible:outline-primary active:bg-muted min-[390px]:gap-1.5 min-[420px]:px-3 sm:gap-3 sm:px-4 sm:py-3"
    >
      <span className="inline-flex size-5 shrink-0 items-center justify-center min-[360px]:size-7 sm:size-8">
        <Icon aria-hidden="true" className={`size-4 min-[360px]:size-[18px] sm:size-5 ${color}`} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-xs font-bold tracking-tight break-keep text-foreground min-[390px]:text-[13px] sm:text-sm">
          <span className="hidden sm:inline">{month}월 </span>
          {label}
        </span>
        <span className="mt-0.5 hidden text-xs text-muted-foreground sm:block">{description}</span>
      </span>
      <ChevronRight aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 min-[360px]:size-4" />
    </button>
  );
};
