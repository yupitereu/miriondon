'use client';

import * as TabsPrimitive from '@radix-ui/react-tabs';
import { ComponentProps, createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';

import { cn } from '../../lib/utils';

type TabsVariant = 'segment' | 'underline';

const TabsVariantContext = createContext<TabsVariant>('segment');

export interface TabsProps extends ComponentProps<typeof TabsPrimitive.Root> {
  variant?: TabsVariant;
}

const Tabs = ({ variant = 'segment', className, ...props }: TabsProps) => (
  <TabsVariantContext value={variant}>
    <TabsPrimitive.Root className={cn('w-full', className)} {...props} />
  </TabsVariantContext>
);

export interface TabsListProps extends ComponentProps<typeof TabsPrimitive.List> {
  variant?: TabsVariant;
}

type IndicatorRect = {
  left: number;
  width: number;
  ready: boolean;
};

const TabsList = ({ className, variant, children, ...props }: TabsListProps) => {
  const contextVariant = useContext(TabsVariantContext);
  const resolvedVariant = variant ?? contextVariant;
  const listRef = useRef<HTMLDivElement | null>(null);
  const [indicator, setIndicator] = useState<IndicatorRect>({ left: 0, width: 0, ready: false });

  const updateIndicator = useCallback(() => {
    const list = listRef.current;
    if (!list) return;
    const activeTab = list.querySelector<HTMLElement>('[role="tab"][data-state="active"]');
    if (!activeTab) {
      setIndicator((prev) => (prev.ready ? { ...prev, ready: false } : prev));
      return;
    }
    const nextLeft = activeTab.offsetLeft;
    const nextWidth = activeTab.offsetWidth;
    setIndicator((prev) => (prev.ready && prev.left === nextLeft && prev.width === nextWidth ? prev : { left: nextLeft, width: nextWidth, ready: true }));
  }, []);

  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    updateIndicator();

    const mutationObserver = new MutationObserver(updateIndicator);
    mutationObserver.observe(list, { subtree: true, attributes: true, attributeFilter: ['data-state'] });

    const resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateIndicator) : null;
    resizeObserver?.observe(list);

    return () => {
      mutationObserver.disconnect();
      resizeObserver?.disconnect();
    };
  }, [updateIndicator]);

  return (
    <TabsPrimitive.List
      ref={listRef}
      data-indicator-ready={indicator.ready ? 'true' : undefined}
      className={cn(
        'relative',
        resolvedVariant === 'segment'
          ? 'flex min-h-tab w-full items-center gap-[3px] rounded-md bg-muted p-[3px] text-muted-foreground'
          : 'flex w-full items-center gap-1 border-b border-border text-muted-foreground',
        className
      )}
      {...props}
    >
      {indicator.ready ? (
        <span
          aria-hidden="true"
          style={{ width: indicator.width, transform: `translateX(${indicator.left}px)` }}
          className={cn(
            'pointer-events-none absolute left-0 transition-[transform,width] duration-200 ease-out motion-reduce:transition-none',
            resolvedVariant === 'segment' ? 'top-[3px] bottom-[3px] rounded-sm bg-card shadow-xs' : 'bottom-0 h-0.5 bg-primary'
          )}
        />
      ) : null}
      {children}
    </TabsPrimitive.List>
  );
};

export interface TabsTriggerProps extends ComponentProps<typeof TabsPrimitive.Trigger> {
  variant?: TabsVariant;
}

const TabsTrigger = ({ className, variant, ...props }: TabsTriggerProps) => {
  const contextVariant = useContext(TabsVariantContext);
  const resolvedVariant = variant ?? contextVariant;

  return (
    <TabsPrimitive.Trigger
      className={cn(
        'relative z-10 inline-flex flex-1 cursor-pointer items-center justify-center whitespace-nowrap px-2.5 text-[13px] font-semibold transition-colors duration-150',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30 disabled:pointer-events-none disabled:opacity-50',
        resolvedVariant === 'segment'
          ? 'min-h-tab-item rounded-sm text-muted-foreground data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-xs [[data-indicator-ready=true]_&]:data-[state=active]:bg-transparent [[data-indicator-ready=true]_&]:data-[state=active]:shadow-none'
          : 'min-h-tab border-b-2 border-transparent text-muted-foreground data-[state=active]:border-primary data-[state=active]:font-bold data-[state=active]:text-primary [[data-indicator-ready=true]_&]:data-[state=active]:border-transparent',
        className
      )}
      {...props}
    />
  );
};

const TabsContent = ({ className, ...props }: ComponentProps<typeof TabsPrimitive.Content>) => {
  return <TabsPrimitive.Content className={cn('mt-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30', className)} {...props} />;
};

export { Tabs, TabsContent, TabsList, TabsTrigger, type TabsVariant };
