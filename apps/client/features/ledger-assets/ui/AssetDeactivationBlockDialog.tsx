'use client';

import { Button, Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@repo/ui-core';
import { CalendarClock, CreditCard, Landmark, Repeat } from 'lucide-react';
import type { ReactNode } from 'react';

import type { AssetDeactivationBlockInfo } from '../model/types';

import { formatWon } from '@/shared/lib';

const BlockSectionCard = ({ icon: IconComponent, title, summary, items, hint }: { icon: typeof Landmark; title: string; summary: ReactNode; items?: readonly string[]; hint: string }) => (
  <div className="flex flex-col gap-1.5 rounded-lg border border-border bg-muted/30 p-3">
    <div className="flex items-center justify-between gap-2">
      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-foreground">
        <IconComponent aria-hidden="true" className="size-3.5 text-muted-foreground" />
        <span>{title}</span>
      </span>
      <span className="shrink-0 text-xs font-bold tabular-nums">{summary}</span>
    </div>
    {items && items.length > 0 ? (
      <ul className="flex flex-col gap-0.5 text-xs leading-snug font-medium text-foreground">
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    ) : null}
    <p className="text-[11px] text-muted-foreground">{hint}</p>
  </div>
);

export const AssetDeactivationBlockDialog = ({ info, onClose }: { info: AssetDeactivationBlockInfo | null; onClose: () => void }) => (
  <Dialog open={Boolean(info)} onOpenChange={(open) => !open && onClose()}>
    <DialogContent className="gap-0">
      {info ? (
        <>
          <DialogHeader>
            <DialogTitle className="break-keep">{info.action === 'delete' ? '삭제할 수 없어요' : '사용 중지할 수 없어요'}</DialogTitle>
            <DialogDescription className="break-keep">
              {info.assetName}을(를) {info.action === 'delete' ? '삭제' : '중지'}하려면 아래 항목을 먼저 정리해 주세요.
            </DialogDescription>
          </DialogHeader>

          <DialogBody className="flex flex-col gap-2.5 pt-4">
            {info.currentBalance !== 0 ? (
              <BlockSectionCard
                icon={Landmark}
                title="남은 잔액 · 보유량"
                summary={<span className="text-destructive">{formatWon(info.currentBalance)}</span>}
                hint="자산 현황에서 잔액을 0원으로 정리해 주세요."
              />
            ) : null}

            {info.connectedCards.length > 0 ? (
              <BlockSectionCard
                icon={CreditCard}
                title="연결된 카드"
                summary={<span className="text-muted-foreground">{info.connectedCards.length}건</span>}
                items={info.connectedCards}
                hint="가계부 설정의 카드 관리에서 결제·송금 계좌를 다른 계좌로 변경해 주세요."
              />
            ) : null}

            {info.connectedFixedIncomes.length > 0 ? (
              <BlockSectionCard
                icon={Repeat}
                title="고정 수입"
                summary={<span className="text-muted-foreground">{info.connectedFixedIncomes.length}건</span>}
                items={info.connectedFixedIncomes}
                hint="가계부 설정의 고정 수입에서 입금 계좌를 다른 계좌로 변경해 주세요."
              />
            ) : null}

            {info.connectedFixedExpenses.length > 0 ? (
              <BlockSectionCard
                icon={Repeat}
                title="고정 지출"
                summary={<span className="text-muted-foreground">{info.connectedFixedExpenses.length}건</span>}
                items={info.connectedFixedExpenses}
                hint="가계부 설정의 고정 지출에서 결제 수단을 다른 계좌나 카드로 변경해 주세요."
              />
            ) : null}

            {(info.futureInstallmentCount ?? 0) > 0 ? (
              <BlockSectionCard
                icon={CalendarClock}
                title="남은 할부 회차"
                summary={<span className="text-destructive">{info.futureInstallmentCount}건</span>}
                hint="미래 월에 예정된 할부 회차가 남아 있어요. 할부가 끝난 뒤 삭제하거나 사용 중지를 이용해 주세요."
              />
            ) : null}
          </DialogBody>

          <DialogFooter className="pt-4">
            <Button type="button" variant="primary" size="md" onClick={onClose} className="w-full sm:w-auto">
              확인
            </Button>
          </DialogFooter>
        </>
      ) : null}
    </DialogContent>
  </Dialog>
);
