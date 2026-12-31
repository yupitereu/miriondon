'use client';

import * as DialogPrimitive from '@radix-ui/react-dialog';
import { cva, type VariantProps } from 'class-variance-authority';
import { X } from 'lucide-react';
import { ComponentProps, useRef } from 'react';

import { OverlayBackButton, OverlayCloseProvider } from '../../lib/overlay-back-button';
import { cn } from '../../lib/utils';
import { Icon } from '../icon/Icon';

const Dialog = ({ onOpenChange, ...props }: ComponentProps<typeof DialogPrimitive.Root>) => (
  <OverlayCloseProvider onOpenChange={onOpenChange}>
    <DialogPrimitive.Root onOpenChange={onOpenChange} {...props} />
  </OverlayCloseProvider>
);
const DialogTrigger = DialogPrimitive.Trigger;
const DialogPortal = DialogPrimitive.Portal;
const DialogClose = DialogPrimitive.Close;

const DialogOverlay = ({ className, ...props }: ComponentProps<typeof DialogPrimitive.Overlay>) => {
  return (
    <DialogPrimitive.Overlay
      className={cn(
        'fixed inset-0 z-50 bg-black/50 data-[state=open]:animate-sheet-overlay-in data-[state=closed]:animate-sheet-overlay-out motion-reduce:animate-none',
        className
      )}
      {...props}
    />
  );
};

const dialogContentVariants = cva(
  'group/dialog fixed left-1/2 top-1/2 z-50 flex w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col gap-3 rounded-xl border border-border-strong bg-surface-elevated p-dialog-padding text-popover-foreground shadow-lg focus:outline-none data-[state=open]:animate-dialog-in data-[state=closed]:animate-dialog-out motion-reduce:animate-none',
  {
    variants: {
      size: {
        md: 'max-w-dialog',
        lg: 'max-w-[35rem] lg:max-w-[38.75rem]',
        xl: 'max-w-[44rem] lg:max-w-[48rem]'
      }
    },
    defaultVariants: {
      size: 'md'
    }
  }
);

export interface DialogContentProps extends ComponentProps<typeof DialogPrimitive.Content>, VariantProps<typeof dialogContentVariants> {
  showCloseButton?: boolean;
  preventOutsideDismiss?: boolean;
}

const DialogContent = ({ className, size = 'md', children, showCloseButton = true, preventOutsideDismiss = false, onOpenAutoFocus, onPointerDownOutside, onInteractOutside, ref, ...props }: DialogContentProps) => {
  const internalRef = useRef<HTMLDivElement | null>(null);

  return (
    <DialogPortal>
      <DialogOverlay />
      <DialogPrimitive.Content
        ref={(node) => {
          internalRef.current = node;
          if (typeof ref === 'function') ref(node);
          else if (ref) ref.current = node;
        }}
        data-dialog=""
        data-size={size ?? 'md'}
        className={cn(dialogContentVariants({ size }), className)}
        onOpenAutoFocus={(event) => {
          onOpenAutoFocus?.(event);
          if (event.defaultPrevented) return;
          event.preventDefault();
          if (event.currentTarget instanceof HTMLElement) {
            event.currentTarget.focus({ preventScroll: true });
          }
        }}
        onPointerDownOutside={(event) => {
          onPointerDownOutside?.(event);
          if (preventOutsideDismiss) event.preventDefault();
        }}
        onInteractOutside={(event) => {
          onInteractOutside?.(event);
          if (preventOutsideDismiss) event.preventDefault();
        }}
        {...props}
      >
        <OverlayBackButton contentRef={internalRef} />
        {children}
        {showCloseButton ? (
          <DialogPrimitive.Close
            aria-label="닫기"
            className="absolute right-4 top-4 inline-flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
          >
            <Icon icon={X} size="md" />
          </DialogPrimitive.Close>
        ) : null}
      </DialogPrimitive.Content>
    </DialogPortal>
  );
};

const DialogHeader = ({ className, ...props }: ComponentProps<'div'>) => {
  return <div data-overlay-header="" className={cn('flex flex-col gap-1.5 pr-6 text-left', className)} {...props} />;
};

const DialogTitle = ({ className, ...props }: ComponentProps<typeof DialogPrimitive.Title>) => {
  return <DialogPrimitive.Title className={cn('text-base font-bold leading-snug tracking-tight text-foreground md:text-lg', className)} {...props} />;
};

const DialogDescription = ({ className, ...props }: ComponentProps<typeof DialogPrimitive.Description>) => {
  return <DialogPrimitive.Description className={cn('text-xs font-normal leading-relaxed text-muted-foreground break-keep md:text-[13px]', className)} {...props} />;
};

const DialogBody = ({ className, ...props }: ComponentProps<'div'>) => {
  return (
    <div
      className={cn(
        'flex max-h-[min(30rem,calc(100dvh-10rem))] group-data-[size=lg]/dialog:max-h-[min(46rem,calc(100dvh-10rem))] group-data-[size=xl]/dialog:max-h-[min(52rem,calc(100dvh-8rem))] flex-col gap-3 overflow-y-auto',
        className
      )}
      {...props}
    />
  );
};

const DialogFooter = ({ className, ...props }: ComponentProps<'div'>) => {
  return <div data-overlay-footer="" className={cn('flex items-center justify-end gap-2 pt-1', className)} {...props} />;
};

export { Dialog, DialogBody, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogOverlay, DialogPortal, DialogTitle, DialogTrigger };
