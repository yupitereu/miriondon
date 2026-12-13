'use client';

import type { ExpensePaymentStatusCode } from '@repo/domain';
import { DatePicker, type PeriodMonthValue } from '@repo/ui-composition';
import {
  Button,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  NoticeBox,
  NumberInput,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@repo/ui-core';
import { useMemo, useState, type SubmitEvent } from 'react';

import { addMonthsToPeriod } from '../model/installmentsModel';

import { formatWon } from '@/shared/lib';
import type { InstallmentPlanDto, InstallmentRoundDto } from '@/shared/types';

type EarlyPayoffDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  plan: InstallmentPlanDto;
  remainingRounds: readonly InstallmentRoundDto[];
  defaultPeriod: PeriodMonthValue;
  isPending?: boolean;
  onConfirm: (payload: { installmentId: string; payoffAmount: number; budgetMonth: string; payoffDate: Date; status: ExpensePaymentStatusCode }) => void;
};

const toYearMonthKey = (period: PeriodMonthValue): string => `${period.year}-${String(period.month).padStart(2, '0')}`;
const toYearMonthDot = (period: PeriodMonthValue): string => `${period.year}.${String(period.month).padStart(2, '0')}`;

export const EarlyPayoffDialog = ({ open, onOpenChange, plan, remainingRounds, defaultPeriod, isPending = false, onConfirm }: EarlyPayoffDialogProps) => {
  const remainingTotal = remainingRounds.reduce((sum, round) => sum + (Number(round.amount) || 0), 0);
  const firstRound = remainingRounds[0]?.roundNumber ?? 1;
  const lastRound = remainingRounds[remainingRounds.length - 1]?.roundNumber ?? plan.totalMonths;
  const roundRangeLabel = firstRound === lastRound ? `${firstRound}회차` : `${firstRound}~${lastRound}회차`;

  const monthOptions = useMemo(
    () =>
      [-1, 0, 1, 2].map((delta) => {
        const p = addMonthsToPeriod(defaultPeriod, delta);
        return { key: toYearMonthKey(p), label: toYearMonthDot(p) };
      }),
    [defaultPeriod]
  );

  const [payoffAmount, setPayoffAmount] = useState<number | null>(remainingTotal);
  const [budgetMonth, setBudgetMonth] = useState<string>(() => toYearMonthKey(defaultPeriod));
  const [payoffDate, setPayoffDate] = useState<Date | null>(() => new Date());
  const [status, setStatus] = useState<ExpensePaymentStatusCode>('paid');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (payoffAmount === null || !Number.isSafeInteger(payoffAmount) || payoffAmount <= 0) {
      setErrorMessage('선결제 금액을 1원 이상의 정수로 입력해 주세요.');
      return;
    }
    if (!payoffDate) {
      setErrorMessage('선결제일을 선택해 주세요.');
      return;
    }

    setErrorMessage(null);
    onConfirm({
      installmentId: plan.id,
      payoffAmount,
      budgetMonth,
      payoffDate,
      status
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="lg" className="gap-0" preventOutsideDismiss>
        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <DialogHeader>
            <DialogTitle className="break-keep">{plan.merchant} · 조기 완납</DialogTitle>
            <DialogDescription className="break-keep">
              남은 {remainingRounds.length}개 회차({roundRangeLabel}, 합계 {formatWon(remainingTotal)})를 단일 선결제 거래로 합쳐 완납 처리해요.
            </DialogDescription>
          </DialogHeader>

          <DialogBody className="flex flex-col gap-3 pt-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="early-payoff-amount" className="text-xs font-semibold text-foreground">
                  선결제 금액
                </label>
                <NumberInput
                  id="early-payoff-amount"
                  size="md"
                  value={payoffAmount}
                  onValueChange={(next) => {
                    setPayoffAmount(next);
                    if (errorMessage) setErrorMessage(null);
                  }}
                  suffix="원"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="early-payoff-month" className="text-xs font-semibold text-foreground">
                  반영할 예산월
                </label>
                <Select value={budgetMonth} onValueChange={setBudgetMonth}>
                  <SelectTrigger id="early-payoff-month" size="md">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {monthOptions.map((option) => (
                      <SelectItem key={option.key} value={option.key}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="flex flex-col gap-1.5">
                <span className="text-xs font-semibold text-foreground">선결제일</span>
                <DatePicker
                  value={payoffDate}
                  onChange={(next) => {
                    setPayoffDate(next);
                    if (errorMessage) setErrorMessage(null);
                  }}
                  presets={['today', 'yesterday']}
                  sheetTitle="선결제일 선택"
                  className="h-control-md min-h-control-md"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="early-payoff-status" className="text-xs font-semibold text-foreground">
                  선결제 납부 상태
                </label>
                <Select value={status} onValueChange={(next) => setStatus(next as ExpensePaymentStatusCode)}>
                  <SelectTrigger id="early-payoff-status" size="md">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="paid">납부 완료 (출금 완료)</SelectItem>
                    <SelectItem value="pending">납부 대기 (자금 확보)</SelectItem>
                    <SelectItem value="needs_preparation">납부 준비 필요 (예정)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <NoticeBox variant="info">승인월에 전액 카드 실적이 반영된 할부는 조기 완납 시 실적을 중복 합산하지 않아요.</NoticeBox>

            {errorMessage ? (
              <p role="alert" className="text-xs font-semibold text-destructive">
                {errorMessage}
              </p>
            ) : null}
          </DialogBody>

          <DialogFooter className="grid grid-cols-2 gap-2 pt-4 sm:flex sm:justify-end">
            <Button type="button" variant="outline" size="md" disabled={isPending} onClick={() => onOpenChange(false)}>
              취소
            </Button>
            <Button type="submit" variant="primary" size="md" disabled={isPending}>
              {isPending ? '처리 중...' : '조기 완납'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
