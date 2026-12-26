import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { ComponentProps } from 'react';

import { cn } from '../../lib/utils';

const buttonVariants = cva(
  'inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-semibold transition-[color,background-color,border-color,transform] duration-150 ease-out active:scale-[0.97] motion-reduce:transform-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        primary: 'bg-primary-solid text-primary-solid-foreground shadow-xs hover:bg-primary-solid/90',
        default: 'bg-primary-solid text-primary-solid-foreground shadow-xs hover:bg-primary-solid/90',
        expense: 'bg-expense-solid text-expense-solid-foreground shadow-xs hover:bg-expense-solid/90',
        income: 'bg-income-solid text-income-solid-foreground shadow-xs hover:bg-income-solid/90',
        positive: 'bg-positive-solid text-positive-solid-foreground shadow-xs hover:bg-positive-solid/90',
        secondary: 'bg-secondary text-secondary-foreground shadow-xs hover:bg-secondary/80',
        soft: 'border border-primary/20 bg-primary-tint text-primary shadow-xs hover:bg-accent',
        outline: 'border border-border-strong bg-card text-foreground shadow-xs hover:bg-accent hover:text-accent-foreground',
        ghost: 'text-foreground hover:bg-accent hover:text-accent-foreground',
        destructive: 'bg-destructive-solid text-destructive-solid-foreground shadow-xs hover:bg-destructive-solid/90',
        link: 'text-primary underline-offset-4 hover:underline'
      },
      size: {
        sm: 'min-h-control-sm px-3 py-1 text-xs font-semibold',
        md: 'min-h-control-md px-3 py-1.5 text-sm font-semibold',
        default: 'min-h-control-md px-3 py-1.5 text-sm font-semibold',
        lg: 'min-h-control-lg px-4 py-2 text-sm font-semibold',
        'icon-xxs': 'size-control-xxs min-h-control-xxs min-w-control-xxs p-0 [&_svg]:size-3',
        'icon-xs': 'size-control-xs min-h-control-xs min-w-control-xs p-0',
        icon: 'size-control-md min-h-control-md min-w-control-md p-0'
      }
    },
    defaultVariants: {
      variant: 'primary',
      size: 'md'
    }
  }
);

export interface ButtonProps extends ComponentProps<'button'>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = ({ className, variant, size, type = 'button', asChild = false, ref, ...props }: ButtonProps) => {
  const Comp = asChild ? Slot : 'button';
  return <Comp ref={ref} type={asChild ? undefined : type} className={cn(buttonVariants({ variant, size, className }))} {...props} />;
};

export { Button, buttonVariants };
