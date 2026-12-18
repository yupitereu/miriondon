'use client';
import { ResponsiveOverlay, ResponsiveOverlayBody, ResponsiveOverlayContent, ResponsiveOverlayFooter, ResponsiveOverlayHeader, ResponsiveOverlayTitle } from '@repo/ui-composition';
import { Badge, Button, Card, NoticeBox, cn } from '@repo/ui-core';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useState, type ReactNode } from 'react';

import { draftLabel, dayLabel, incomeLines } from '../model/ai-recurring-review';

import type { AiDraftReviewItem } from './AiDraftReviewModal';

import type { RecurringRule } from '@/features/ledger-budget';
import { netIncomeRecord, monthlyIncomesQueryOptions, toIncomeEditorDraft, type IncomeEditorDraft } from '@/features/ledger-income';
import { formatWon } from '@/shared/lib';
import type { AiDraftItemDto, AiDuplicateCandidateDto } from '@/shared/types';
import type { RenderSecondaryActions } from '@/shared/ui';

type Props = {
  renderSecondaryActions?: RenderSecondaryActions;
  progress?: ReactNode;
  item: AiDraftItemDto;
  candidates: AiDuplicateCandidateDto[];
  onClose: () => void;
  onExclude: () => void;
  onCreate: () => void;
};
type Rows = [string, string | null | undefined, string | null | undefined][];
/** 중복 후보를 비교한다. 혼합 등록의 단건은 단계 전체를 건너뛸 수 있고, 다건에서는 비교 중인 항목만 제외한다. */
export const AiDraftComparison = ({
  label,
  progress,
  item,
  candidates,
  index,
  setIndex,
  rows,
  children,
  unavailable,
  editDisabled,
  onEdit,
  onCreate,
  renderSecondaryActions,
  onExclude,
  onClose
}: Props & {
  label: string;
  index: number;
  setIndex: (i: number) => void;
  rows: Rows;
  children?: ReactNode;
  unavailable: boolean;
  editDisabled: boolean;
  onEdit: () => void;
}) => (
  <ResponsiveOverlay
    open
    onOpenChange={(next) => {
      if (!next) onClose();
    }}
  >
    <ResponsiveOverlayContent size="lg" aria-describedby={undefined}>
      <ResponsiveOverlayHeader>
        <ResponsiveOverlayTitle>기존 {label}과 비교</ResponsiveOverlayTitle>
        {progress}
      </ResponsiveOverlayHeader>
      <ResponsiveOverlayBody>
        <div className="flex items-center justify-between gap-2">
          <Badge variant={item.autoExcluded ? 'neutral' : 'wine'}>{item.autoExcluded ? '일치 후보' : '중복 의심'}</Badge>
          {candidates.length > 1 && (
            <div className="flex items-center gap-2 text-xs tabular-nums">
              <Button variant="ghost" size="icon" aria-label="이전 후보" disabled={!index} onClick={() => setIndex(index - 1)}>
                <ChevronLeft />
              </Button>
              기존 내역 {index + 1} / {candidates.length}
              <Button variant="ghost" size="icon" aria-label="다음 후보" disabled={index === candidates.length - 1} onClick={() => setIndex(index + 1)}>
                <ChevronRight />
              </Button>
            </div>
          )}
        </div>
        <Card padding="none" className="mt-3 overflow-hidden">
          <table className="w-full table-fixed text-left text-xs tabular-nums sm:text-sm">
            <thead className="bg-muted">
              <tr>
                <th className="w-[4.25rem] p-2 sm:w-24 sm:p-3">항목</th>
                <th className="p-2 sm:p-3">초안</th>
                <th className="p-2 sm:p-3">기존 {label}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map(([label, next, prev]) => {
                const different = next !== prev && Boolean(next || prev);
                return (
                  <tr key={label} className={cn('align-top', different && 'bg-warning-tint/30')}>
                    <th scope="row" className="p-2 font-medium text-muted-foreground sm:p-3">
                      {label}
                      {different && <span className="sr-only"> 차이 있음</span>}
                    </th>
                    <td className={cn('p-2 break-words sm:p-3', different && 'font-semibold text-warning')}>{next || '—'}</td>
                    <td className="p-2 break-words sm:p-3">{prev || '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
        {children}{' '}
        {unavailable ? (
          <NoticeBox variant="error" className="mt-3">
            기존 내역을 불러오지 못했어요. 다시 확인해 주세요.
          </NoticeBox>
        ) : null}
      </ResponsiveOverlayBody>
      <ResponsiveOverlayFooter>
        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:justify-end">
          {renderSecondaryActions?.({ onClose, saving: false }) ?? (
            <Button type="button" variant="outline" onClick={onExclude}>
              중복 제외
            </Button>
          )}
          <Button type="button" disabled={editDisabled} onClick={onEdit}>
            기존 내역 수정
          </Button>
          <Button type="button" variant="outline" className={renderSecondaryActions ? 'row-start-2 sm:order-first' : 'col-span-2 sm:order-first'} onClick={onCreate}>
            {label === '지출' || label === '고정 지출' ? `새 ${label}로 추가` : `새 ${label}으로 추가`}
          </Button>
        </div>
      </ResponsiveOverlayFooter>
    </ResponsiveOverlayContent>
  </ResponsiveOverlay>
);

const lines = (items?: readonly { label: string; amount: string | number | null }[]) =>
  items
    ?.filter((i) => i.amount != null)
    .map((i) => i.label + ' ' + formatWon(Number(i.amount)))
    .join(' · ');

/** 선택한 후보의 기존 수입 또는 고정 규칙을 찾아 해당 편집 폼에 전달한다. */
export const AiIncomeOrRuleComparison = ({
  ledgerId,
  item,
  candidates,
  rules,
  memberNamesById,
  onIncome,
  onRule,
  ...actions
}: Props & {
  ledgerId: string;
  item: AiDraftReviewItem;
  rules?: RecurringRule[];
  memberNamesById: Map<string, string>;
  onIncome: (draft: IncomeEditorDraft) => void;
  onRule: (rule: RecurringRule) => void;
}) => {
  const [index, setIndex] = useState(() =>
    Math.max(
      0,
      candidates.findIndex((c) => c.id === (item.recurringReview?.existing?.id ?? item.incomeDraft?.id))
    )
  );
  const candidate = candidates[index]!;
  const month = candidate.budgetMonth ?? candidate.date.slice(0, 7);
  const query = useQuery({ ...monthlyIncomesQueryOptions(ledgerId, Number(month.slice(0, 4)), Number(month.slice(5, 7))), enabled: !item.recurring });
  const rule = item.recurring ? rules?.find((r) => r.id === candidate.id) : undefined;
  const record = item.recurring ? undefined : query.data?.incomes.find((r) => r.id === candidate.id);
  const unavailable = item.recurring ? !rule : query.isError || (!query.isPending && !record);
  const rows: Rows = [
    ['제목', item.title, record?.title ?? candidate.title],
    [item.kind === 'expense' ? '사용처' : '지급처', item.payer, rule?.payer ?? record?.payer],
    ['금액', item.amount == null ? null : formatWon(item.amount), formatWon(record ? netIncomeRecord(record) : candidate.amount)],
    ['구성원', item.memberName, memberNamesById.get(rule?.personId ?? rule?.ownerMemberId ?? record?.ownerMemberId ?? '')],
    [item.kind === 'expense' ? '결제수단' : '입금 계좌', item.paymentMethodName, query.data?.depositAccounts.find((account) => account.id === record?.assetId)?.name ?? candidate.paymentMethodName]
  ];
  if (item.recurring && rule) {
    rows.push(
      ['시작월', item.recurring.startMonth, candidate.date],
      ['예정일', dayLabel(item.recurring.day), dayLabel(rule.day)],
      ['상태', item.recurringReview?.existing?.status === 'paused' ? '중지' : '활성', rule.status === 'paused' ? '중지' : '활성']
    );
    if (item.kind === 'expense') rows.push(['분류', item.categoryName, candidate.categoryName], ['할인', formatWon(item.cardDiscount ?? 0), formatWon(Number(rule.discountAmount ?? 0))]);
    else rows.push(['예산 반영', item.recurring.monthOffset ? '익월' : '당월', rule.monthOffset ? '익월' : '당월']);
  } else if (record) rows.push(['입금일', item.date, record.paymentDate], ['상태', item.status === 'received' ? '입금 완료' : '입금 예정', record.status === 'received' ? '입금 완료' : '입금 예정']);
  if (item.kind === 'income') {
    const form = item.recurringReview?.form ?? item.incomeDraft ?? incomeLines(item);
    rows.push(
      ['지급', lines(form.payments), lines(record?.payments ?? rule?.items.filter((l) => l.itemType === 'payment'))],
      ['공제', lines(form.deductions), lines(record?.deductions ?? rule?.items.filter((l) => l.itemType === 'deduction'))]
    );
  }
  return (
    <AiDraftComparison
      {...actions}
      item={item}
      candidates={candidates}
      index={index}
      setIndex={setIndex}
      label={draftLabel(item)}
      rows={rows}
      unavailable={unavailable}
      editDisabled={unavailable || (!rule && (!record || query.isFetching))}
      onEdit={() => {
        if (rule) onRule(rule);
        else if (record) onIncome(toIncomeEditorDraft(record));
      }}
    />
  );
};
