'use client';

import { Accordion, AccordionContent, AccordionItem, AccordionTrigger, cn } from '@repo/ui-core';
import type { ReactNode } from 'react';

export type FaqAccordionItem = {
  question: string;
  answer: ReactNode;
};

export type FaqAccordionProps = {
  items: readonly FaqAccordionItem[];
  className?: string;
};

export const FaqAccordion = ({ items, className }: FaqAccordionProps) => {
  return (
    <Accordion type="multiple" className={cn('w-full min-w-0 divide-y divide-border/80 border-y border-border/80', className)}>
      {items.map((item, index) => (
        <AccordionItem key={`${item.question}-${index}`} value={`faq-${index}`} className="w-full min-w-0 border-0 py-4 sm:py-5">
          <AccordionTrigger className="w-full gap-4 py-0 text-sm font-bold text-foreground hover:no-underline sm:text-[15px]">
            <span className="break-keep">{item.question}</span>
          </AccordionTrigger>
          <AccordionContent forceMount className="group pb-0 data-[state=closed]:animate-none data-[state=open]:animate-none [&>div]:pb-0">
            <div className="invisible grid grid-rows-[0fr] opacity-0 transition-[grid-template-rows,opacity,visibility] duration-200 ease-out group-data-[state=open]:visible group-data-[state=open]:grid-rows-[1fr] group-data-[state=open]:opacity-100 motion-reduce:transition-none">
              <div className="min-h-0 overflow-hidden">
                <p className="mt-3 pr-6 text-xs leading-relaxed text-muted-foreground break-keep sm:text-sm">{item.answer}</p>
              </div>
            </div>
          </AccordionContent>
        </AccordionItem>
      ))}
    </Accordion>
  );
};
