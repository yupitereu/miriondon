'use client';

import * as TooltipPrimitive from '@radix-ui/react-tooltip';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ComponentProps, type MouseEvent, type PointerEvent } from 'react';

import { cn } from '../../lib/utils';

type TooltipTouchContextValue = {
  onTouchTriggerClick: () => void;
  setLastPointerType: (pointerType: string) => void;
  triggerRef: React.RefObject<HTMLButtonElement | null>;
};

const TooltipTouchContext = createContext<TooltipTouchContextValue | null>(null);

const TooltipProvider = ({ delayDuration = 200, ...props }: ComponentProps<typeof TooltipPrimitive.Provider>) => {
  return <TooltipPrimitive.Provider delayDuration={delayDuration} {...props} />;
};

const Tooltip = ({
  delayDuration = 200,
  open: openProp,
  defaultOpen = false,
  onOpenChange,
  children,
  ...props
}: ComponentProps<typeof TooltipPrimitive.Root> & {
  delayDuration?: number;
}) => {
  const [internalOpen, setInternalOpen] = useState(defaultOpen);
  const isControlled = openProp !== undefined;
  const isOpen = isControlled ? openProp : internalOpen;
  const lastPointerTypeRef = useRef<string>('');
  const openedByTouchRef = useRef(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  const handleOpenChange = useCallback(
    (next: boolean) => {
      if (!next) {
        openedByTouchRef.current = false;
      }
      if (!isControlled) {
        setInternalOpen(next);
      }
      onOpenChange?.(next);
    },
    [isControlled, onOpenChange]
  );

  const onTouchTriggerClick = useCallback(() => {
    if (lastPointerTypeRef.current !== 'touch') return;
    const next = !isOpen;
    openedByTouchRef.current = next;
    handleOpenChange(next);
  }, [handleOpenChange, isOpen]);

  const setLastPointerType = useCallback((pointerType: string) => {
    lastPointerTypeRef.current = pointerType;
  }, []);

  useEffect(() => {
    if (!isOpen || !openedByTouchRef.current) return;
    const handleOutsidePointerDown = (event: globalThis.PointerEvent) => {
      const target = event.target as Node | null;
      if (triggerRef.current && target && triggerRef.current.contains(target)) {
        return;
      }
      handleOpenChange(false);
    };
    document.addEventListener('pointerdown', handleOutsidePointerDown, true);
    return () => {
      document.removeEventListener('pointerdown', handleOutsidePointerDown, true);
    };
  }, [handleOpenChange, isOpen]);

  return (
    <TooltipTouchContext.Provider value={{ onTouchTriggerClick, setLastPointerType, triggerRef }}>
      <TooltipProvider delayDuration={delayDuration}>
        <TooltipPrimitive.Root open={isOpen} onOpenChange={handleOpenChange} {...props}>
          {children}
        </TooltipPrimitive.Root>
      </TooltipProvider>
    </TooltipTouchContext.Provider>
  );
};

const TooltipTrigger = ({ onPointerDown, onClick, ref, ...props }: ComponentProps<typeof TooltipPrimitive.Trigger>) => {
  const ctx = useContext(TooltipTouchContext);

  const setRefs = useCallback(
    (node: HTMLButtonElement | null) => {
      if (ctx) {
        ctx.triggerRef.current = node;
      }
      if (typeof ref === 'function') {
        ref(node);
      } else if (ref) {
        ref.current = node;
      }
    },
    [ctx, ref]
  );

  const handlePointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    ctx?.setLastPointerType(event.pointerType);
    onPointerDown?.(event);
  };

  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    ctx?.onTouchTriggerClick();
    onClick?.(event);
  };

  return <TooltipPrimitive.Trigger ref={setRefs} onPointerDown={handlePointerDown} onClick={handleClick} {...props} />;
};

const TooltipContent = ({ className, sideOffset = 6, children, ...props }: ComponentProps<typeof TooltipPrimitive.Content>) => {
  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Content
        sideOffset={sideOffset}
        className={cn(
          'z-[70] max-w-[min(18rem,calc(100vw-2rem))] rounded-lg bg-foreground px-3 py-1.5 text-xs font-medium leading-relaxed text-background shadow-md break-keep outline-none',
          className
        )}
        {...props}
      >
        {children}
        <TooltipPrimitive.Arrow className="fill-foreground" />
      </TooltipPrimitive.Content>
    </TooltipPrimitive.Portal>
  );
};

export { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger };
