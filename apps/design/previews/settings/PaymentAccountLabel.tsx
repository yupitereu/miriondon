import { Popover, PopoverContent, PopoverTrigger } from '@repo/ui-core';
import { CircleHelp } from 'lucide-react';

export const PaymentAccountLabel = () => (
  <span className="inline-flex items-center gap-1 text-xs font-semibold text-foreground">
    결제 계좌
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label="결제 계좌 안내"
          className="-my-1 inline-flex size-6 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground"
        >
          <CircleHelp aria-hidden="true" className="size-3.5" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[min(18rem,calc(100vw-2rem))] p-3 text-xs leading-relaxed text-foreground break-keep">
        카드 결제일에 카드사가 카드 대금을 출금하는 계좌예요. 송금 계좌와 같거나 다를 수 있어요.
      </PopoverContent>
    </Popover>
  </span>
);
