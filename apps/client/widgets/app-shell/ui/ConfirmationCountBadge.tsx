import { cn } from '@repo/ui-core';

type ConfirmationCountBadgeProps = {
  count: number;
  placement?: 'inline' | 'compact' | 'header';
};

export const ConfirmationCountBadge = ({ count, placement = 'inline' }: ConfirmationCountBadgeProps) =>
  count > 0 ? (
    <span
      className={cn(
        'pointer-events-none inline-flex items-center justify-center rounded-full bg-primary-solid font-bold leading-none text-primary-solid-foreground tabular-nums',
        placement === 'compact'
          ? 'absolute -top-1.5 -right-2.5 h-4 min-w-4 px-1 text-[10px]'
          : placement === 'header'
            ? 'absolute -top-0.5 -right-0.5 h-4 min-w-4 px-1 text-[10px]'
            : 'h-5 min-w-5 px-1.5 text-[11px]'
      )}
    >
      {count}
    </span>
  ) : null;
