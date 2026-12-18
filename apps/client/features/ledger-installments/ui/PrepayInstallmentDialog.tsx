'use client';

import { getKstDateParts, prepayPrincipals, type PrepayMethod } from '@repo/domain';
import type { ExpensePaymentStatusCode } from '@repo/domain';
import { DatePicker, dialog, type PeriodMonthValue } from '@repo/ui-composition';
import {
  Button,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  NumberInput,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@repo/ui-core';
import { useMemo, useState, type SubmitEvent } from 'react';

import { addMonthsToPeriod } from '../model/installmentsModel';
import { prepayFundingPreview } from '../model/prepayReflection';

import { formatWon } from '@/shared/lib';
import type { InstallmentPlanDto, InstallmentRoundDto } from '@/shared/types';

export type PrepayInstallmentSubmitPayload = {
  installmentId: string;
  rounds: { id: string; version: string }[];
  method: PrepayMethod;
  payoffFee: number;
  payoffAmount: number;
  budgetMonth: string;
  payoffDate: Date;
  status: ExpensePaymentStatusCode;
};

type PrepayInstallmentDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  plan: InstallmentPlanDto;
  proposedPrincipal?: number;
  remainingRegularRounds: readonly InstallmentRoundDto[];
  defaultPeriod: PeriodMonthValue;
  isPending?: boolean;
  onConfirm: (payload: PrepayInstallmentSubmitPayload) => void;
};

const toYearMonthKey = (period: PeriodMonthValue): string => `${period.year}-${String(period.month).padStart(2, '0')}`;
const toYearMonthDot = (period: PeriodMonthValue): string => `${period.year}.${String(period.month).padStart(2, '0')}`;

const methodLabels: Record<PrepayMethod, string> = {
  equal: '남은 회차에 균등 분배',
  current_then_last: '당월 차감 후 마지막 회차부터 차감',
  shorten: '기간 단축 후 첫 청구월에 차액 반영',
  current_then_equal: '당월 차감 후 남은 회차에 균등 분배'
};

export const PrepayInstallmentDialog = ({ proposedPrincipal, open, onOpenChange, plan, remainingRegularRounds, defaultPeriod, isPending = false, onConfirm }: PrepayInstallmentDialogProps) => {
  const principals = remainingRegularRounds.map((round) => Number(round.basePrincipal));
  const total = principals.reduce((sum, value) => sum + value, 0);
  const [method, setMethod] = useState<PrepayMethod>(plan.defaultPrepayMethod ?? 'equal');
  const [principal, setPrincipal] = useState<number | null>(proposedPrincipal ?? total);
  const [fee, setFee] = useState<number | null>(0);
  const payoffFee = fee ?? 0;
  const validPrincipal = principal !== null && Number.isSafeInteger(principal) && principal > 0 && principal <= total;
  const preview = validPrincipal ? prepayPrincipals(principals, principal, method) : [];
  const [submitted, setSubmitted] = useState(false);
  const validFee = Number.isSafeInteger(payoffFee) && payoffFee >= 0 && (principal ?? 0) + payoffFee < 1e15;

  const [status, setStatus] = useState<ExpensePaymentStatusCode>('paid');
  const funding = validPrincipal && validFee ? prepayFundingPreview(plan, remainingRegularRounds, principal + payoffFee, status) : null;
  const monthOptions = useMemo(
    () =>
      [-1, 0, 1, 2].map((delta) => {
        const p = addMonthsToPeriod(defaultPeriod, delta);
        return { key: toYearMonthKey(p), label: toYearMonthDot(p) };
      }),
    [defaultPeriod]
  );

  const [budgetMonth, setBudgetMonth] = useState<string>(() => toYearMonthKey(defaultPeriod));
  const [payoffDate, setPayoffDate] = useState<Date | null>(() => {
    const { year, month, day } = getKstDateParts();
    return new Date(year, month - 1, day);
  });
  const handleSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitted(true);
    if (!validPrincipal || !validFee || !payoffDate) {
      void dialog.alert({
        title: '선결제 정보를 확인해 주세요',
        description: !validPrincipal ? `원금은 1원부터 ${formatWon(total)}까지 입력해 주세요.` : !validFee ? '수수료와 선결제 합계를 확인해 주세요.' : '선결제일을 선택해 주세요.'
      });
      return;
    }
    onConfirm({
      installmentId: plan.id,
      rounds: remainingRegularRounds.map(({ id, version }) => ({ id, version })),
      method,
      payoffFee,
      payoffAmount: principal + payoffFee,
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
            <DialogTitle className="break-keep">{plan.merchant} · 선결제</DialogTitle>
            <DialogDescription className="break-keep">
              남은 원금 {formatWon(total)} · {principals.length}회
            </DialogDescription>
          </DialogHeader>
          <DialogBody className="flex flex-col gap-3 pt-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="prepay-amount" className="text-xs font-semibold text-foreground">
                    선결제 원금
                  </label>
                  <Button type="button" variant="ghost" size="sm" onClick={() => setPrincipal(total)}>
                    전액
                  </Button>
                </div>
                <NumberInput id="prepay-amount" size="md" value={principal} onValueChange={setPrincipal} invalid={submitted && !validPrincipal} suffix="원" />
              </div>
              <div className="flex flex-col justify-end gap-1.5">
                <label htmlFor="prepay-fee" className="text-xs font-semibold text-foreground">
                  선결제 수수료
                </label>
                <NumberInput id="prepay-fee" size="md" value={fee} onValueChange={setFee} invalid={submitted && !validFee} suffix="원" />
              </div>
              {principal !== total && (
                <div className="flex flex-col gap-1.5 sm:col-span-2">
                  <label htmlFor="prepay-method" className="text-xs font-semibold text-foreground">
                    잔여 원금 반영 방식
                  </label>
                  <Select value={method} onValueChange={(value) => setMethod(value as PrepayMethod)}>
                    <SelectTrigger id="prepay-method" size="md">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(methodLabels).map(([key, label]) => (
                        <SelectItem key={key} value={key}>
                          {label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
              <div className="flex flex-col gap-1.5">
                <label htmlFor="prepay-month" className="text-xs font-semibold text-foreground">
                  반영할 예산월
                </label>
                <Select value={budgetMonth} onValueChange={setBudgetMonth}>
                  <SelectTrigger id="prepay-month" size="md">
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
                  onChange={setPayoffDate}
                  invalid={submitted && !payoffDate}
                  presets={['today', 'yesterday']}
                  sheetTitle="선결제일 선택"
                  className="h-control-md min-h-control-md"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="prepay-status" className="text-xs font-semibold text-foreground">
                  선결제 납부 상태
                </label>
                <Select value={status} onValueChange={(next) => setStatus(next as ExpensePaymentStatusCode)}>
                  <SelectTrigger id="prepay-status" size="md">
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

            {validPrincipal && validFee && (
              <div className="flex flex-col gap-2 text-xs tabular-nums">
                <div className="flex justify-between font-semibold">
                  <span>{principal === total ? '전액 선결제' : '부분 선결제'} 합계</span>
                  <span>{formatWon(principal + payoffFee)}</span>
                </div>
                {funding && funding.reserved + funding.creditUsed > 0 && (
                  <div className="flex flex-wrap justify-between gap-1 text-muted-foreground">
                    <span>확보한 금액 사용 {formatWon(funding.reserved + funding.creditUsed)}</span>
                    {status === 'pending' && <span>추가 이체 {formatWon(funding.transfer)}</span>}
                  </div>
                )}
                {principal < total && (
                  <>
                    <div className="flex justify-between text-muted-foreground">
                      <span>월별 예상 원금 · 수수료 제외</span>
                      <span>잔여 {formatWon(total - principal)}</span>
                    </div>
                    <div className="max-h-44 divide-y divide-border overflow-y-auto rounded-lg border border-border">
                      {remainingRegularRounds.map((round, index) => (
                        <div key={round.id} className="flex justify-between gap-2 px-3 py-2">
                          <span>
                            {round.yearMonth} · {round.roundNumber}회차
                          </span>
                          <span>{formatWon(preview[index]!)}</span>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>
            )}
          </DialogBody>

          <DialogFooter className="grid grid-cols-2 gap-2 pt-4 sm:flex sm:justify-end">
            <Button type="button" variant="outline" size="md" disabled={isPending} onClick={() => onOpenChange(false)}>
              취소
            </Button>
            <Button type="submit" variant="primary" size="md" disabled={isPending || total <= 0}>
              {isPending ? '처리 중...' : '선결제'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
