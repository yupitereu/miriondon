'use client';

import * as TabsPrimitive from '@radix-ui/react-tabs';
import { ComponentProps, createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';

import { cn } from '../../lib/utils';

type TabsVariant = 'segment' | 'underline';
type TabsOrientation = 'horizontal' | 'vertical';

const TabsContext = createContext<{ variant: TabsVariant; orientation: TabsOrientation }>({ variant: 'segment', orientation: 'horizontal' });

export interface TabsProps extends ComponentProps<typeof TabsPrimitive.Root> {
  variant?: TabsVariant;
}

const Tabs = ({ variant = 'segment', orientation = 'horizontal', className, ...props }: TabsProps) => (
  <TabsContext value={{ variant, orientation }}>
    <TabsPrimitive.Root orientation={orientation} className={cn('w-full', className)} {...props} />
  </TabsContext>
);

export interface TabsListProps extends ComponentProps<typeof TabsPrimitive.List> {
  variant?: TabsVariant;
  indicatorClassName?: string;
}

type IndicatorRect = {
  left: number;
  top: number;
  width: number;
  height: number;
  ready: boolean;
  animate: boolean;
};

const TabsList = ({ className, variant, indicatorClassName, children, ...props }: TabsListProps) => {
  const ctx = useContext(TabsContext);
  const resolvedVariant = variant ?? ctx.variant;
  const isVertical = ctx.orientation === 'vertical';
  const listRef = useRef<HTMLDivElement | null>(null);
  const hasMeasuredRef = useRef(false);
  const [indicator, setIndicator] = useState<IndicatorRect>({ left: 0, top: 0, width: 0, height: 0, ready: false, animate: false });

  const measure = useCallback((shouldAnimate: boolean) => {
    const list = listRef.current;
    if (!list) return;
    const activeTab = list.querySelector<HTMLElement>('[role="tab"][data-state="active"]');
    if (!activeTab) {
      setIndicator((prev) => (prev.ready ? { ...prev, ready: false } : prev));
      return;
    }

    const listRect = list.getBoundingClientRect();
    const tabRect = activeTab.getBoundingClientRect();
    const next = {
      left: tabRect.left - listRect.left,
      top: tabRect.top - listRect.top,
      width: tabRect.width,
      height: tabRect.height
    };

    const animate = hasMeasuredRef.current && shouldAnimate;
    hasMeasuredRef.current = true;

    setIndicator((prev) => {
      if (
        prev.ready &&
        Math.abs(prev.left - next.left) < 0.5 &&
        Math.abs(prev.top - next.top) < 0.5 &&
        Math.abs(prev.width - next.width) < 0.5 &&
        Math.abs(prev.height - next.height) < 0.5
      ) {
        return prev;
      }
      return { ...next, ready: true, animate };
    });
  }, []);

  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    measure(false);

    const mutationObserver = new MutationObserver(() => measure(true));
    mutationObserver.observe(list, { subtree: true, attributes: true, attributeFilter: ['data-state'] });

    const resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => measure(false)) : null;
    resizeObserver?.observe(list);

    return () => {
      mutationObserver.disconnect();
      resizeObserver?.disconnect();
    };
  }, [measure]);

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
          style={
            resolvedVariant === 'segment'
              ? { width: indicator.width, height: indicator.height, transform: `translate3d(${indicator.left}px, ${indicator.top}px, 0)` }
              : isVertical
                ? { width: indicator.width, height: indicator.height, transform: `translate3d(${indicator.left}px, ${indicator.top}px, 0)` }
                : { width: indicator.width, transform: `translate3d(${indicator.left}px, 0, 0)` }
          }
          className={cn(
            'pointer-events-none absolute left-0 will-change-transform motion-reduce:transition-none',
            indicator.animate ? 'transition-[transform,width,height] duration-200 ease-out' : 'transition-none',
            isVertical
              ? resolvedVariant === 'segment'
                ? 'top-0 rounded-sm bg-card shadow-xs'
                : 'top-0 border-l-2 border-primary'
              : resolvedVariant === 'segment'
                ? 'top-0 rounded-sm bg-card shadow-xs'
                : 'bottom-0 h-0.5 bg-primary',
            indicatorClassName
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
  const ctx = useContext(TabsContext);
  const resolvedVariant = variant ?? ctx.variant;

  return (
    <TabsPrimitive.Trigger
      className={cn(
        'relative z-10 inline-flex flex-1 cursor-pointer items-center justify-center whitespace-nowrap px-2.5 text-[13px] font-semibold outline-none transition-colors duration-150',
        'focus:outline-none focus-visible:outline-none focus-visible:ring-0 disabled:pointer-events-none disabled:opacity-50',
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
