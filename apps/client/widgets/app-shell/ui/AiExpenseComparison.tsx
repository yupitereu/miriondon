'use client';

import { EXPENSE_PAYMENT_STATUS_LABELS } from '@repo/domain';
import { Card } from '@repo/ui-core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';

import { AiDraftComparison } from './AiDraftComparison';

import { useAssetStates } from '@/entities/asset';
import { type ExpenseFormDraft, monthlyExpensesQueryOptions, toPrepaidPayload, useExpenseEditorController } from '@/features/ledger-expense';
import { monthlyFundsQueryOptions } from '@/features/ledger-funds';
import { formatWon } from '@/shared/lib';
import type { AiDraftItemDto, AiDuplicateCandidateDto, UpdateExpenseRequest } from '@/shared/types';
import type { RenderSecondaryActions } from '@/shared/ui';

type ComparisonProps = {
  renderSecondaryActions?: RenderSecondaryActions;
  progress?: ReactNode;
  ledgerId: string;
  item: AiDraftItemDto & { expenseDraft?: ExpenseFormDraft };
  candidates: AiDuplicateCandidateDto[];
  memberNamesById: Map<string, string>;
  onClose: () => void;
  onExclude: () => void;
  onCreate: () => void;
  onSaved?: (payload: UpdateExpenseRequest, id: string) => void;
  onApply: (draft: ExpenseFormDraft, payload: UpdateExpenseRequest) => void;
};

/** 기존 지출을 수정할 때 단건은 바로 저장하고, 다건은 수정안을 검토 목록에 돌려보내 일괄 저장한다. */
export const AiExpenseComparison = ({ ledgerId, progress, renderSecondaryActions, item, candidates, memberNamesById, onClose, onExclude, onCreate, onApply, onSaved }: ComparisonProps) => {
  const [index, setIndex] = useState(() =>
    Math.max(
      0,
      candidates.findIndex((c) => c.id === item.expenseDraft?.id)
    )
  );
  const candidate = candidates[index]!;
  const monthKey = candidate.budgetMonth ?? candidate.date.slice(0, 7);
  const periodMonth = { year: Number(monthKey.slice(0, 4)), month: Number(monthKey.slice(5, 7)) };
  const queryClient = useQueryClient();
  const query = useQuery(monthlyExpensesQueryOptions(ledgerId, periodMonth.year, periodMonth.month));
  const assets = useAssetStates(ledgerId);
  const data = query.data;
  const record = data?.expenses?.find((expense) => expense.id === candidate.id);
  const methodName = (cardId: string | null, assetId: string | null) => {
    const card = data?.cards.find((c) => c.id === cardId);
    return card ? [card.displayName, card.lastFour && `(${card.lastFour})`].filter(Boolean).join(' ') : data?.accounts.find((a) => a.id === assetId)?.name;
  };
  const amount = item.amount;
  const discount = item.cardDiscount;
  const existingDiscount = record ? Number(record.cardDiscount) : candidate.cardDiscount;
  const existingAmount = record ? Number(record.approvedAmount) : candidate.amount;
  const fileAmount = amount == null ? '금액 미확인' : formatWon(amount);
  const fileDiscount = discount == null ? '정보 없음' : formatWon(discount);
  const canFill = record && record.cardId && record.cardId === item.cardId && record.status !== 'paid' && !record.installmentNo && !item.installmentMonths && amount === existingAmount;
  const fillDiscount = canFill && !existingDiscount && discount != null && discount > 0 && discount <= existingAmount && record.splits.length === 1;
  const fillPoints = canFill && !Number(record.cardPoints) && item.cardPoints != null && item.cardPoints > 0;
  const fillPrepaid =
    canFill &&
    item.prepaidAmount &&
    (!Number(record.prepaidAmount) ||
      (Number(record.prepaidAmount) === item.prepaidAmount && !record.prepaidReceiptType && !record.prepaidReceiptAmount && (item.prepaidReceiptType || item.prepaidReceiptAmount)));
  const filled = [fillPrepaid && '선불금 사용 정보', fillDiscount && '할인액', fillPoints && '포인트'].filter(Boolean).join('·');
  const editor = useExpenseEditorController({
    activeLedgerId: ledgerId,
    renderSecondaryActions,
    periodMonth,
    expenseMeta: data,
    memberNamesById,
    assetStates: assets.data,
    fixedExpenseRules: [],
    appliedFixedExpenseRuleIds: [],
    findPrevRecord: () => record,
    loadAdjustments: async ({ year, month }) => (await queryClient.fetchQuery(monthlyFundsQueryOptions(ledgerId, year, month))).adjustments,
    onSaveSuccess: onSaved
      ? ({ payload, occurrenceId }) => {
          if ('version' in payload) onSaved(payload, occurrenceId);
        }
      : undefined,
    review: {
      directSave: Boolean(onSaved),
      draft: item.expenseDraft,
      onApply,
      content: (
        <>
          {progress}
          <Card variant="muted">
            <p className="text-sm font-semibold">비교 중인 초안 · {item.title}</p>
            <p className="text-xs tabular-nums">
              {item.date} · 승인 {fileAmount} · 할인 {fileDiscount}
              {item.cardPoints != null && ` · 예상 적립 ${item.cardPoints.toLocaleString('ko-KR')}P`}
            </p>
            {!onSaved && <p className="text-xs text-muted-foreground">검토 화면에서 저장을 눌러야 기존 지출에 반영돼요.</p>}
          </Card>
        </>
      )
    }
  });
  const categories = record?.splits
    .map((split) => data?.categories.find((c) => c.id === split.categoryId)?.name)
    .filter(Boolean)
    .join(', ');
  const rows: [string, string | null | undefined, string | null | undefined][] = [
    ['사용처', item.title, record?.merchant ?? candidate.title],
    ['거래일', item.date, record?.transactionDate ?? candidate.date],
    ['결제수단', methodName(item.cardId, item.assetId) ?? item.paymentMethodName, record ? (methodName(record.cardId, record.assetId) ?? candidate.paymentMethodName) : candidate.paymentMethodName],
    ['승인액', fileAmount, formatWon(existingAmount)],
    ...(item.prepaidAmount || record?.prepaidAmount
      ? ([
          ['선불금·포인트 사용', item.prepaidAmount ? formatWon(item.prepaidAmount) : null, record?.prepaidAmount ? formatWon(Number(record.prepaidAmount)) : null],
          [
            '선불금 현금영수증',
            item.prepaidAmount ? [item.prepaidReceiptType ?? '미확인', item.prepaidReceiptAmount && formatWon(item.prepaidReceiptAmount)].filter(Boolean).join(' ') : null,
            record?.prepaidAmount ? [record.prepaidReceiptType ?? '미확인', record.prepaidReceiptAmount && formatWon(Number(record.prepaidReceiptAmount))].filter(Boolean).join(' ') : null
          ]
        ] as [string, string | null, string | null][])
      : []),
    ['할인액', fileDiscount, existingDiscount == null ? null : formatWon(existingDiscount)],
    ['실결제액', amount != null && discount != null ? formatWon(amount - discount) : null, existingDiscount == null ? null : formatWon(existingAmount - existingDiscount)],
    ['예상 적립', item.cardPoints == null ? null : `${item.cardPoints.toLocaleString('ko-KR')}P`, record?.cardPoints == null ? null : `${Number(record.cardPoints).toLocaleString('ko-KR')}P`],
    [
      '분류',
      item.expenseDraft?.splits.map((split) => data?.categories.find((c) => c.id === split.categoryId)?.name ?? '분류 선택').join(', ') ??
        item.splits?.map((split) => split.categoryName ?? '분류 선택').join(', ') ??
        item.categoryName,
      categories || candidate.categoryName
    ],
    ['사용자', item.memberName, record && memberNamesById.get(record.userMemberId)],
    ['납부 상태', item.status === 'received' ? null : EXPENSE_PAYMENT_STATUS_LABELS[item.status], record && EXPENSE_PAYMENT_STATUS_LABELS[record.status]]
  ];
  if (item.installmentMonths || record?.installmentNo)
    rows.push([
      '할부',
      item.installmentMonths ? `${item.installmentMonths}개월` : null,
      record?.installmentNo ? `${record.installmentNo}/${record.installmentTotalCount}회차 · ${formatWon(Number(record.payableAmount))}` : '일시불'
    ]);
  if (item.memo || record?.memo) rows.push(['메모', item.memo, record?.memo]);
  const unavailable = query.isError || assets.isError || (!query.isPending && !record);
  return (
    <>
      <AiDraftComparison
        progress={progress}
        renderSecondaryActions={renderSecondaryActions}
        label="지출"
        item={item}
        candidates={candidates}
        index={index}
        setIndex={setIndex}
        rows={rows}
        unavailable={unavailable}
        editDisabled={!record || !assets.data || unavailable || query.isFetching}
        onClose={onClose}
        onCreate={onCreate}
        onExclude={onExclude}
        onEdit={() => {
          if (!record) return;
          editor.openEdit(
            {
              ...record,
              ...(fillDiscount ? { cardDiscount: String(discount), splits: record.splits.map((split) => ({ ...split, discountAmount: String(discount) })) } : {}),
              ...(fillPrepaid ? toPrepaidPayload(item) : {}),
              ...(fillPoints ? { cardPoints: String(item.cardPoints) } : {})
            },
            periodMonth
          );
        }}
      >
        {' '}
        {discount == null && existingDiscount != null && existingDiscount > 0 && (
          <p className="mt-3 text-sm font-medium">초안에 할인 정보가 없어 기존 할인 {formatWon(existingDiscount)}을 유지해요.</p>
        )}
        {filled && <p className="mt-3 text-sm text-muted-foreground">기존 내역 수정을 누르면 {filled} 항목에 초안 값을 채워요. 저장 전에 확인해 주세요.</p>}
      </AiDraftComparison>
      {editor.overlays}
    </>
  );
};
