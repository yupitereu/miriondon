'use client';

import * as ProgressPrimitive from '@radix-ui/react-progress';
import { cva, type VariantProps } from 'class-variance-authority';
import type { ComponentProps } from 'react';

import { cn } from '../../lib/utils';

const progressIndicatorVariants = cva(
  'relative h-full w-full flex-1 overflow-hidden rounded-full transition-transform duration-300 ease-out after:pointer-events-none after:absolute after:inset-x-0 after:top-0 after:h-1/2 after:bg-linear-to-b after:from-white/30 after:to-transparent',
  {
    variants: {
      variant: {
        default: 'bg-linear-to-r from-primary/85 to-primary',
        expense: 'bg-linear-to-r from-expense/80 to-expense',
        over: 'bg-linear-to-r from-destructive/85 to-destructive'
      }
    },
    defaultVariants: {
      variant: 'default'
    }
  }
);

export interface ProgressBarProps extends Omit<ComponentProps<typeof ProgressPrimitive.Root>, 'value'>, VariantProps<typeof progressIndicatorVariants> {
  value: number;
}

const ProgressBar = ({ className, value, variant = 'default', ...props }: ProgressBarProps) => {
  const safeValue = Number.isFinite(value) ? value : 0;
  const clampedValue = Math.min(Math.max(safeValue, 0), 100);

  return (
    <ProgressPrimitive.Root value={clampedValue} className={cn('relative h-progress-track w-full overflow-hidden rounded-full bg-muted', className)} {...props}>
      <ProgressPrimitive.Indicator className={cn(progressIndicatorVariants({ variant }))} style={{ transform: `translateX(-${100 - clampedValue}%)` }} />
    </ProgressPrimitive.Root>
  );
};

export { ProgressBar, progressIndicatorVariants };
