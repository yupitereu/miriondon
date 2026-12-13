'use client';

import * as PopoverPrimitive from '@radix-ui/react-popover';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ComponentProps } from 'react';

import { cn } from '../../lib/utils';

const PopoverCloseContext = createContext<(() => void) | null>(null);

const Popover = ({ open, defaultOpen, onOpenChange, ...props }: ComponentProps<typeof PopoverPrimitive.Root>) => {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen ?? false);
  const isControlled = open !== undefined;
  const currentOpen = isControlled ? open : uncontrolledOpen;

  const handleOpenChange = useCallback(
    (nextOpen: boolean) => {
      if (!isControlled) setUncontrolledOpen(nextOpen);
      onOpenChange?.(nextOpen);
    },
    [isControlled, onOpenChange]
  );

  const closePopover = useCallback(() => handleOpenChange(false), [handleOpenChange]);

  return (
    <PopoverCloseContext value={closePopover}>
      <PopoverPrimitive.Root open={currentOpen} onOpenChange={handleOpenChange} {...props} />
    </PopoverCloseContext>
  );
};

const PopoverTrigger = PopoverPrimitive.Trigger;
const PopoverAnchor = PopoverPrimitive.Anchor;

type PopoverContentProps = ComponentProps<typeof PopoverPrimitive.Content> & {
  closeOnScroll?: boolean;
};

const PopoverContent = ({ className, align = 'start', sideOffset = 6, closeOnScroll = true, ref, ...props }: PopoverContentProps) => {
  const closePopover = useContext(PopoverCloseContext);
  const contentRef = useRef<HTMLDivElement | null>(null);

  const assignRef = useCallback(
    (node: HTMLDivElement | null) => {
      contentRef.current = node;
      if (typeof ref === 'function') ref(node);
      else if (ref) ref.current = node;
    },
    [ref]
  );

  useEffect(() => {
    if (!closeOnScroll || !closePopover) return;

    const handleScroll = (event: Event) => {
      const target = event.target;
      if (contentRef.current && target instanceof Node && contentRef.current.contains(target)) return;
      closePopover();
    };

    window.addEventListener('scroll', handleScroll, { capture: true, passive: true });
    return () => window.removeEventListener('scroll', handleScroll, { capture: true });
  }, [closeOnScroll, closePopover]);

  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Content
        ref={assignRef}
        align={align}
        sideOffset={sideOffset}
        className={cn('z-50 w-auto rounded-xl border border-border-strong bg-surface-elevated p-4 text-popover-foreground shadow-lg outline-none', className)}
        {...props}
      />
    </PopoverPrimitive.Portal>
  );
};

export { Popover, PopoverAnchor, PopoverContent, PopoverTrigger };
