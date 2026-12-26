import { cva, type VariantProps } from 'class-variance-authority';
import { ComponentProps } from 'react';

import { cn } from '../../lib/utils';

const badgeVariants = cva('inline-flex items-center justify-center whitespace-nowrap rounded-full border border-transparent font-semibold leading-none transition-colors', {
  variants: {
    variant: {
      wine: 'bg-primary-tint text-primary',
      expense: 'bg-expense-tint text-expense',
      income: 'bg-income-tint text-income',
      positive: 'bg-positive-tint text-positive',
      destructive: 'bg-destructive-tint text-destructive',
      warning: 'bg-warning-tint text-warning',
      neutral: 'bg-muted text-muted-foreground',
      count: 'bg-transparent font-semibold text-muted-foreground tabular-nums'
    },
    size: {
      sm: 'min-h-[18px] px-1.5 py-[2px] text-[10px]',
      md: 'min-h-badge px-2 py-0.5 text-[11px]'
    }
  },
  compoundVariants: [
    {
      variant: 'count',
      className: 'min-h-0 px-0 py-0'
    }
  ],
  defaultVariants: {
    variant: 'neutral',
    size: 'md'
  }
});

export interface BadgeProps extends ComponentProps<'span'>, VariantProps<typeof badgeVariants> {}

const Badge = ({ className, variant, size, ...props }: BadgeProps) => {
  return <span className={cn(badgeVariants({ variant, size }), className)} {...props} />;
};

export { Badge, badgeVariants };
