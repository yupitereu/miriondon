'use client';

import * as SelectPrimitive from '@radix-ui/react-select';
import { Check, ChevronDown, ChevronUp } from 'lucide-react';
import { createContext, useContext, useState, type ComponentProps } from 'react';

import { cn } from '../../lib/utils';
import { Icon } from '../icon/Icon';

const SelectOpenContext = createContext<{ open: boolean; onOpenChange: (open: boolean) => void } | null>(null);

const Select = ({ open: openProp, defaultOpen, onOpenChange, ...props }: ComponentProps<typeof SelectPrimitive.Root>) => {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen ?? false);
  const open = openProp ?? uncontrolledOpen;
  const handleOpenChange = (nextOpen: boolean) => {
    if (openProp === undefined) setUncontrolledOpen(nextOpen);
    onOpenChange?.(nextOpen);
  };

  return (
    <SelectOpenContext.Provider value={{ open, onOpenChange: handleOpenChange }}>
      <SelectPrimitive.Root {...props} open={open} onOpenChange={handleOpenChange} />
    </SelectOpenContext.Provider>
  );
};
const SelectGroup = SelectPrimitive.Group;
const SelectValue = SelectPrimitive.Value;

export interface SelectTriggerProps extends ComponentProps<typeof SelectPrimitive.Trigger> {
  size?: 'compact' | 'md' | 'lg';
  error?: string;
  invalid?: boolean;
  wrapperClassName?: string;
}

const SELECT_TRIGGER_SIZE_CLASS = {
  compact: 'min-h-control-md gap-0.25 px-1 py-1 text-[11px] [&_svg]:size-3',
  md: 'min-h-control-md px-2.5 py-1.5 text-sm',
  lg: 'min-h-control-lg px-3 py-2.5 text-sm'
} as const;

const SelectTrigger = ({ className, wrapperClassName, size = 'md', children, error, invalid = false, onClick, onPointerDown, ...props }: SelectTriggerProps) => {
  const isInvalid = Boolean(error || invalid);
  const selectState = useContext(SelectOpenContext);

  return (
    <div className={cn('flex w-full min-w-0 flex-col gap-1', wrapperClassName)}>
      <SelectPrimitive.Trigger
        aria-invalid={isInvalid ? true : undefined}
        className={cn(
          'flex w-full items-center justify-between gap-2 rounded-md border border-border-strong bg-card text-left font-normal text-foreground transition-colors',
          SELECT_TRIGGER_SIZE_CLASS[size],
          'placeholder:text-xs placeholder:text-muted-foreground/60 data-[placeholder]:text-xs data-[placeholder]:text-muted-foreground/60 focus:outline-none',
          'disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-60 [&>span]:line-clamp-1',
          isInvalid && 'border-destructive',
          selectState?.open && 'pointer-events-auto',
          className
        )}
        data-ui-select-trigger=""
        onPointerDown={(event) => {
          onPointerDown?.(event);
          if (!event.defaultPrevented && event.pointerType === 'mouse' && event.button === 0 && !event.ctrlKey) {
            event.preventDefault();
          }
        }}
        onClick={(event) => {
          onClick?.(event);
          if (!event.defaultPrevented && event.detail > 0) {
            selectState?.onOpenChange(!selectState.open);
            event.preventDefault();
          }
        }}
        {...props}
      >
        {children}
        <SelectPrimitive.Icon asChild>
          <Icon icon={ChevronDown} size="md" className="text-muted-foreground" />
        </SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>
      {error ? <p className="text-[11px] leading-snug text-destructive break-keep">{error}</p> : null}
    </div>
  );
};

const SelectScrollUpButton = ({ className, ...props }: ComponentProps<typeof SelectPrimitive.ScrollUpButton>) => {
  return (
    <SelectPrimitive.ScrollUpButton className={cn('flex cursor-default items-center justify-center py-1', className)} {...props}>
      <Icon icon={ChevronUp} size="md" />
    </SelectPrimitive.ScrollUpButton>
  );
};

const SelectScrollDownButton = ({ className, ...props }: ComponentProps<typeof SelectPrimitive.ScrollDownButton>) => {
  return (
    <SelectPrimitive.ScrollDownButton className={cn('flex cursor-default items-center justify-center py-1', className)} {...props}>
      <Icon icon={ChevronDown} size="md" />
    </SelectPrimitive.ScrollDownButton>
  );
};

const SelectContent = ({ className, children, position = 'popper', collisionPadding = 8, onPointerDownOutside, ...props }: ComponentProps<typeof SelectPrimitive.Content>) => {
  return (
    <SelectPrimitive.Portal>
      <SelectPrimitive.Content
        position={position}
        collisionPadding={collisionPadding}
        className={cn(
          'relative z-50 flex max-h-[min(24rem,var(--radix-select-content-available-height))] max-w-[calc(100vw-1rem)] min-w-[8rem] flex-col overflow-hidden rounded-md border border-border-strong bg-surface-elevated text-popover-foreground shadow-md',
          position === 'popper' && 'data-[side=bottom]:translate-y-1 data-[side=left]:-translate-x-1 data-[side=right]:translate-x-1 data-[side=top]:-translate-y-1',
          className
        )}
        onPointerDownOutside={(event) => {
          onPointerDownOutside?.(event);
          if (event.defaultPrevented || event.detail.originalEvent.pointerType !== 'touch') return;

          const ownerDocument = (event.target instanceof Node ? event.target.ownerDocument : null) ?? document;
          const suppressClick = (clickEvent: MouseEvent) => {
            clickEvent.preventDefault();
            clickEvent.stopPropagation();
          };
          ownerDocument.addEventListener('click', suppressClick, { capture: true, once: true });
          window.setTimeout(() => ownerDocument.removeEventListener('click', suppressClick, true), 500);
        }}
        {...props}
      >
        <SelectScrollUpButton />
        <SelectPrimitive.Viewport className={cn('min-h-0 flex-1 overflow-y-auto p-1', position === 'popper' && 'w-full min-w-[var(--radix-select-trigger-width)]')}>
          {children}
        </SelectPrimitive.Viewport>
        <SelectScrollDownButton />
      </SelectPrimitive.Content>
    </SelectPrimitive.Portal>
  );
};

const SelectLabel = ({ className, ...props }: ComponentProps<typeof SelectPrimitive.Label>) => {
  return <SelectPrimitive.Label className={cn('px-2 py-1.5 text-xs font-semibold text-muted-foreground', className)} {...props} />;
};

const SelectItem = ({ className, children, ...props }: ComponentProps<typeof SelectPrimitive.Item>) => {
  return (
    <SelectPrimitive.Item
      className={cn(
        'relative flex min-h-9 w-full cursor-default select-none items-center rounded-sm py-1.5 pl-8 pr-2 text-sm outline-none',
        'focus:bg-accent focus:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50',
        className
      )}
      {...props}
    >
      <span className="absolute left-2 flex size-4 items-center justify-center">
        <SelectPrimitive.ItemIndicator>
          <Icon icon={Check} size="md" className="text-primary" />
        </SelectPrimitive.ItemIndicator>
      </span>
      <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
    </SelectPrimitive.Item>
  );
};

const SelectSeparator = ({ className, ...props }: ComponentProps<typeof SelectPrimitive.Separator>) => {
  return <SelectPrimitive.Separator className={cn('-mx-1 my-1 h-px bg-border', className)} {...props} />;
};

export { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectScrollDownButton, SelectScrollUpButton, SelectSeparator, SelectTrigger, SelectValue };
