'use client';

import * as DialogPrimitive from '@radix-ui/react-dialog';
import { cva, type VariantProps } from 'class-variance-authority';
import { X } from 'lucide-react';
import { ComponentProps, useRef } from 'react';

import { OverlayBackButton, OverlayCloseProvider } from '../../lib/overlay-back-button';
import { cn } from '../../lib/utils';
import { Icon } from '../icon/Icon';

const Sheet = ({ onOpenChange, ...props }: ComponentProps<typeof DialogPrimitive.Root>) => (
  <OverlayCloseProvider onOpenChange={onOpenChange}>
    <DialogPrimitive.Root onOpenChange={onOpenChange} {...props} />
  </OverlayCloseProvider>
);
const SheetTrigger = DialogPrimitive.Trigger;
const SheetClose = DialogPrimitive.Close;
const SheetPortal = DialogPrimitive.Portal;

const SheetOverlay = ({ className, ...props }: ComponentProps<typeof DialogPrimitive.Overlay>) => {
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

const sheetContentVariants = cva('fixed z-50 flex flex-col gap-3 border-border-strong bg-surface-elevated text-popover-foreground shadow-lg focus:outline-none', {
  variants: {
    side: {
      bottom:
        'inset-x-0 bottom-0 mx-auto max-h-[90dvh] w-full rounded-t-xl border-t p-card-mobile md:p-card-desktop data-[state=open]:animate-sheet-in-bottom data-[state=closed]:animate-sheet-out-bottom motion-reduce:animate-none',
      right:
        'inset-y-0 right-0 h-full w-[min(26rem,100vw)] border-l p-card-mobile md:p-card-desktop data-[state=open]:animate-sheet-in-right data-[state=closed]:animate-sheet-out-right motion-reduce:animate-none',
      left: 'inset-y-0 left-0 h-full w-[min(26rem,100vw)] border-r p-card-mobile md:p-card-desktop data-[state=open]:animate-sheet-in-left data-[state=closed]:animate-sheet-out-left motion-reduce:animate-none'
    }
  },
  defaultVariants: {
    side: 'bottom'
  }
});

export interface SheetContentProps extends ComponentProps<typeof DialogPrimitive.Content>, VariantProps<typeof sheetContentVariants> {
  showCloseButton?: boolean;
  preventOutsideDismiss?: boolean;
}

const SheetContent = ({ side = 'bottom', className, children, showCloseButton = true, preventOutsideDismiss = false, onOpenAutoFocus, onPointerDownOutside, onInteractOutside, ref, ...props }: SheetContentProps) => {
  const internalRef = useRef<HTMLDivElement | null>(null);

  return (
    <SheetPortal>
      <SheetOverlay />
      <DialogPrimitive.Content
        ref={(node) => {
          internalRef.current = node;
          if (typeof ref === 'function') ref(node);
          else if (ref) ref.current = node;
        }}
        className={cn(sheetContentVariants({ side }), className)}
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
    </SheetPortal>
  );
};

const SheetHeader = ({ className, ...props }: ComponentProps<'div'>) => {
  return <div data-overlay-header="" className={cn('flex shrink-0 flex-col gap-1.5 pr-7 text-left', className)} {...props} />;
};

const SheetTitle = ({ className, ...props }: ComponentProps<typeof DialogPrimitive.Title>) => {
  return <DialogPrimitive.Title className={cn('text-base font-bold leading-snug tracking-tight text-foreground md:text-lg', className)} {...props} />;
};

const SheetDescription = ({ className, ...props }: ComponentProps<typeof DialogPrimitive.Description>) => {
  return <DialogPrimitive.Description className={cn('text-xs font-normal leading-relaxed text-muted-foreground break-keep md:text-[13px]', className)} {...props} />;
};

const SheetBody = ({ className, ...props }: ComponentProps<'div'>) => {
  return <div className={cn('flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto', className)} {...props} />;
};

const SheetFooter = ({ className, ...props }: ComponentProps<'div'>) => {
  return <div data-overlay-footer="" className={cn('flex shrink-0 items-center justify-end gap-2 border-t border-border pt-3', className)} {...props} />;
};

export { Sheet, SheetBody, SheetClose, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetOverlay, SheetPortal, SheetTitle, SheetTrigger };
