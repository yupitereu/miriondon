'use client';

import * as ToastPrimitives from '@radix-ui/react-toast';
import { cva, type VariantProps } from 'class-variance-authority';
import { X } from 'lucide-react';
import type { ComponentProps, ReactElement } from 'react';

import { cn } from '../../lib/utils';
import { Icon } from '../icon/Icon';

const ToastProvider = ToastPrimitives.Provider;

const ToastViewport = ({ className, ...props }: ComponentProps<typeof ToastPrimitives.Viewport>) => {
  return (
    <ToastPrimitives.Viewport
      className={cn('fixed bottom-6 left-1/2 z-[100] flex max-h-screen w-[calc(100%-2rem)] max-w-[380px] -translate-x-1/2 flex-col-reverse gap-2', className)}
      {...props}
    />
  );
};

const toastVariants = cva(
  'group pointer-events-auto relative flex w-full items-center justify-between gap-3 overflow-hidden rounded-xl border px-4 py-3 shadow-lg transition-all data-[state=open]:animate-toast-in-bottom data-[state=closed]:animate-toast-out-bottom motion-reduce:animate-none data-[swipe=cancel]:translate-x-0 data-[swipe=end]:translate-x-[var(--radix-toast-swipe-end-x)] data-[swipe=move]:translate-x-[var(--radix-toast-swipe-move-x)] data-[swipe=move]:transition-none',
  {
    variants: {
      variant: {
        default: 'border-foreground/15 bg-foreground text-background',
        destructive: 'destructive group border-destructive/40 bg-destructive text-destructive-foreground'
      }
    },
    defaultVariants: {
      variant: 'default'
    }
  }
);

export type ToastProps = ComponentProps<typeof ToastPrimitives.Root> & VariantProps<typeof toastVariants>;

const Toast = ({ className, variant, ...props }: ToastProps) => {
  return <ToastPrimitives.Root className={cn(toastVariants({ variant }), className)} {...props} />;
};

const ToastAction = ({ className, ...props }: ComponentProps<typeof ToastPrimitives.Action>) => {
  return (
    <ToastPrimitives.Action
      className={cn(
        'inline-flex h-8 shrink-0 items-center justify-center rounded-md border border-background/25 bg-transparent px-3 text-xs font-medium transition-colors hover:bg-background/15 focus:outline-none focus:ring-2 focus:ring-background/30 disabled:pointer-events-none disabled:opacity-50 group-[.destructive]:border-destructive-foreground/30 group-[.destructive]:hover:bg-destructive-foreground/10',
        className
      )}
      {...props}
    />
  );
};

const ToastClose = ({ className, ...props }: ComponentProps<typeof ToastPrimitives.Close>) => {
  return (
    <ToastPrimitives.Close
      aria-label="닫기"
      toast-close=""
      className={cn(
        'inline-flex size-6 shrink-0 items-center justify-center rounded-md text-background/70 transition-colors hover:bg-background/15 hover:text-background focus:outline-none focus:ring-2 focus:ring-background/30 group-[.destructive]:text-destructive-foreground/80 group-[.destructive]:hover:bg-destructive-foreground/10 group-[.destructive]:hover:text-destructive-foreground',
        className
      )}
      {...props}
    >
      <Icon icon={X} size="sm" />
    </ToastPrimitives.Close>
  );
};

const ToastTitle = ({ className, ...props }: ComponentProps<typeof ToastPrimitives.Title>) => {
  return <ToastPrimitives.Title className={cn('text-sm font-semibold tracking-tight', className)} {...props} />;
};

const ToastDescription = ({ className, ...props }: ComponentProps<typeof ToastPrimitives.Description>) => {
  return <ToastPrimitives.Description className={cn('text-xs leading-relaxed text-background/80 group-[.destructive]:text-destructive-foreground/90', className)} {...props} />;
};

export type ToastActionElement = ReactElement<typeof ToastAction>;

export { Toast, ToastAction, ToastClose, ToastDescription, ToastProvider, ToastTitle, ToastViewport, toastVariants };
