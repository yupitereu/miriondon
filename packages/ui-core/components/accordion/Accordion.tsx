'use client';

import * as AccordionPrimitive from '@radix-ui/react-accordion';
import { ChevronDown } from 'lucide-react';
import { ComponentProps } from 'react';

import { cn } from '../../lib/utils';

const Accordion = AccordionPrimitive.Root;
const AccordionItem = ({ className, ...props }: ComponentProps<typeof AccordionPrimitive.Item>) => <AccordionPrimitive.Item className={cn('border-b border-border', className)} {...props} />;

type AccordionTriggerProps = ComponentProps<typeof AccordionPrimitive.Trigger> & {
  hideChevron?: boolean;
};

const AccordionTrigger = ({ className, children, hideChevron = false, ...props }: AccordionTriggerProps) => (
  <AccordionPrimitive.Header className="flex">
    <AccordionPrimitive.Trigger
      className={cn(
        'flex flex-1 cursor-pointer items-center justify-between py-4 text-left font-medium outline-none transition-colors hover:underline focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50 [&[data-state=open]>svg]:rotate-180',
        className
      )}
      {...props}
    >
      {children}
      {hideChevron ? null : <ChevronDown aria-hidden="true" className="size-4 shrink-0 transition-transform duration-200 motion-reduce:transition-none" />}
    </AccordionPrimitive.Trigger>
  </AccordionPrimitive.Header>
);

const AccordionContent = ({ className, children, ...props }: ComponentProps<typeof AccordionPrimitive.Content>) => (
  <AccordionPrimitive.Content
    className={cn('overflow-hidden text-sm data-[state=closed]:animate-accordion-up data-[state=open]:animate-accordion-down motion-reduce:animate-none', className)}
    {...props}
  >
    <div className="pb-4 pt-0">{children}</div>
  </AccordionPrimitive.Content>
);

export { Accordion, AccordionContent, AccordionItem, AccordionTrigger };
