'use client';

import type { ExpensePaymentStatusCode } from '@repo/domain';
import { DatePicker, type PeriodMonthValue } from '@repo/ui-composition';
import {
  Badge,
  Button,
  Checkbox,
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
  SelectValue,
  cn
} from '@repo/ui-core';
import { useMemo, useState, type SubmitEvent } from 'react';

import { addMonthsToPeriod } from '../model/installmentsModel';

import { formatWon } from '@/shared/lib';
import type { InstallmentPlanDto, InstallmentRoundDto } from '@/shared/types';

export type PrepayInstallmentSubmitPayload = {
  installmentId: string;
  occurrenceIds: string[];
  payoffAmount: number;
  budgetMonth: string;
  payoffDate: Date;
  status: ExpensePaymentStatusCode;
};

type PrepayInstallmentDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  plan: InstallmentPlanDto;
  remainingRegularRounds: readonly InstallmentRoundDto[];
  defaultPeriod: PeriodMonthValue;
  isPending?: boolean;
  onConfirm: (payload: PrepayInstallmentSubmitPayload) => void;
};

const toYearMonthKey = (period: PeriodMonthValue): string => `${period.year}-${String(period.month).padStart(2, '0')}`;
const toYearMonthDot = (period: PeriodMonthValue): string => `${period.year}.${String(period.month).padStart(2, '0')}`;

const getRoundDisabledReason = (round: InstallmentRoundDto): string | null => {
  if (round.status === 'pending') return '납부 대기';
  if (round.hasRecovery || (Number(round.recoveryAmount) || 0) > 0) return '회수 연결';
  return null;
};

export const PrepayInstallmentDialog = ({ open, onOpenChange, plan, remainingRegularRounds, defaultPeriod, isPending = false, onConfirm }: PrepayInstallmentDialogProps) => {
  const selectableRounds = useMemo(() => remainingRegularRounds.filter((round) => !getRoundDisabledReason(round)), [remainingRegularRounds]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set(selectableRounds.map((round) => round.id)));

  const selectedRounds = useMemo(() => remainingRegularRounds.filter((round) => selectedIds.has(round.id)), [remainingRegularRounds, selectedIds]);
  const selectedTotal = useMemo(() => selectedRounds.reduce((sum, round) => sum + (Number(round.amount) || 0), 0), [selectedRounds]);

  const isAllSelectableSelected = selectableRounds.length > 0 && selectableRounds.every((round) => selectedIds.has(round.id));
  const isFullSettlement = remainingRegularRounds.length > 0 && remainingRegularRounds.every((round) => selectedIds.has(round.id));
  const remainingAfterPrepayCount = remainingRegularRounds.length - selectedRounds.length;

  const monthOptions = useMemo(
    () =>
      [-1, 0, 1, 2].map((delta) => {
        const p = addMonthsToPeriod(defaultPeriod, delta);
        return { key: toYearMonthKey(p), label: toYearMonthDot(p) };
      }),
    [defaultPeriod]
  );

  const [payoffAmount, setPayoffAmount] = useState<number | null>(selectedTotal);
  const [budgetMonth, setBudgetMonth] = useState<string>(() => toYearMonthKey(defaultPeriod));
  const [payoffDate, setPayoffDate] = useState<Date | null>(() => new Date());
  const [status, setStatus] = useState<ExpensePaymentStatusCode>('paid');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const updateSelectedIds = (nextIds: Set<string>) => {
    setSelectedIds(nextIds);
    const nextSum = remainingRegularRounds.filter((round) => nextIds.has(round.id)).reduce((sum, round) => sum + (Number(round.amount) || 0), 0);
    setPayoffAmount(nextSum > 0 ? nextSum : null);
    if (errorMessage) setErrorMessage(null);
  };

  const handleToggleRound = (roundId: string, checked: boolean) => {
    const next = new Set(selectedIds);
    if (checked) {
      next.add(roundId);
    } else {
      next.delete(roundId);
    }
    updateSelectedIds(next);
  };

  const handleToggleAll = () => {
    if (isAllSelectableSelected) {
      updateSelectedIds(new Set());
    } else {
      updateSelectedIds(new Set(selectableRounds.map((round) => round.id)));
    }
  };

  const handleSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (selectedRounds.length === 0) {
      setErrorMessage('선결제할 회차를 1개 이상 선택해 주세요.');
      return;
    }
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
      occurrenceIds: selectedRounds.map((round) => round.id),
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
            <DialogTitle className="break-keep">{plan.merchant} · 선결제</DialogTitle>
            <DialogDescription className="break-keep">
              선결제할 회차를 선택하면 단일 선결제 거래로 합쳐 처리해요.
            </DialogDescription>
          </DialogHeader>

          <DialogBody className="flex flex-col gap-3 pt-4">
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-foreground">
                  선결제할 회차 ({selectedRounds.length}/{remainingRegularRounds.length})
                </span>
                {selectableRounds.length > 1 ? (
                  <button
                    type="button"
                    onClick={handleToggleAll}
                    className="cursor-pointer text-xs font-semibold text-primary hover:underline"
                  >
                    {isAllSelectableSelected ? '전체 해제' : '전체 선택'}
                  </button>
                ) : null}
              </div>

              <div className="max-h-44 divide-y divide-border overflow-y-auto rounded-lg border border-border bg-background">
                {remainingRegularRounds.map((round) => {
                  const disabledReason = getRoundDisabledReason(round);
                  const checked = selectedIds.has(round.id);
                  const checkboxId = `prepay-round-${round.id}`;
                  return (
                    <label
                      key={round.id}
                      htmlFor={checkboxId}
                      className={cn(
                        'flex min-h-11 items-center justify-between gap-2 px-3 py-2 text-xs transition-colors',
                        disabledReason ? 'cursor-not-allowed bg-muted/40 opacity-65' : 'cursor-pointer hover:bg-muted/30'
                      )}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <Checkbox
                          id={checkboxId}
                          checked={checked}
                          disabled={Boolean(disabledReason) || isPending}
                          onCheckedChange={(next) => handleToggleRound(round.id, next === true)}
                        />
                        <span className="font-semibold text-foreground tabular-nums">
                          {round.roundNumber}/{round.totalMonths}회차
                        </span>
                        <span className="text-muted-foreground tabular-nums">{round.yearMonth}</span>
                        {disabledReason ? (
                          <Badge size="sm" variant="neutral" className="shrink-0">
                            {disabledReason}
                          </Badge>
                        ) : null}
                      </span>
                      <span className="shrink-0 font-bold text-foreground tabular-nums">{formatWon(Number(round.amount) || 0)}</span>
                    </label>
                  );
                })}
              </div>

              <p className="text-xs text-muted-foreground break-keep">
                {selectedRounds.length === 0 ? (
                  '선결제할 회차를 선택해 주세요.'
                ) : isFullSettlement ? (
                  <>
                    <span className="font-semibold text-primary">전액 선결제</span> · 남은 {selectedRounds.length}개 회차(합계 {formatWon(selectedTotal)})를 모두 완납 처리해요.
                  </>
                ) : (
                  <>
                    <span className="font-semibold text-foreground">부분 선결제</span> · 선택한 {selectedRounds.length}개 회차(합계 {formatWon(selectedTotal)})만 선결제하고, 나머지{' '}
                    {remainingAfterPrepayCount}개 회차는 유지해요.
                  </>
                )}
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="prepay-amount" className="text-xs font-semibold text-foreground">
                  실제 선결제 금액
                </label>
                <NumberInput
                  id="prepay-amount"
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

            <NoticeBox variant="info">승인월에 전액 카드 실적이 반영된 할부는 1회차 포함 여부에 맞춰 실적을 중복 없이 유지해요.</NoticeBox>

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
            <Button type="submit" variant="primary" size="md" disabled={isPending || selectedRounds.length === 0}>
              {isPending ? '처리 중...' : '선결제'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
