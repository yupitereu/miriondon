import { Badge, Button, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, cn } from '@repo/ui-core';
import { AlertCircle, CheckCircle2, Pencil } from 'lucide-react';
import { useState } from 'react';

import { needsImportReview, type ImportDiffDecision, type ImportDiffFieldKey, type ImportReviewRow } from '@/previews/card-import/card-import-draft';
import { canCreateImportRow, type CardImportSample, type ImportAction, type ImportRow, type SourceCardId } from '@/previews/card-import/card-import-model';
import { MemberAvatar } from '@/shared/MemberAvatar';
import { formatSignedWon, formatWon } from '@/shared/design-format';
import { CATEGORIES, computeExpensePreview, validateExpenseDraftDetailed } from '@/shared/expense-form/expense-form-model';

const formatShortDate = (date: Date | null | undefined, fallback: string) => {
  if (date) {
    return `${String(date.getMonth() + 1).padStart(2, '0')}.${String(date.getDate()).padStart(2, '0')}`;
  }
  const parts = fallback.split('.');
  return parts.length === 3 ? `${parts[1]}.${parts[2]}` : fallback;
};

type ReviewFilter = 'all' | 'review';

type ReviewRowsProps = {
  sample: CardImportSample;
  rows: ImportReviewRow[];
  cardLabels: Partial<Record<SourceCardId, string>>;
  onAction: (row: ImportRow, action: ImportAction) => void;
  onQuickCategory: (row: ImportReviewRow, category: string) => void;
  onDiffDecision: (row: ImportReviewRow, fieldKey: ImportDiffFieldKey, decision: ImportDiffDecision) => void;
  onEdit: (row: ImportReviewRow, trigger: HTMLButtonElement) => void;
};

type RowGuidance = {
  kind: 'select-action' | 'select-category' | 'resolve-diffs' | 'validation-error';
  title: string;
  subtitle?: string;
  hint?: string;
  canQuickPick?: boolean;
  highlightEditButton: boolean;
};

const getRowGuidance = (row: ImportReviewRow): RowGuidance | null => {
  if (!needsImportReview(row)) return null;

  if (row.action === 'review') {
    return {
      kind: 'select-action',
      title: '반영 방법을 선택해 주세요',
      hint: row.issue,
      highlightEditButton: false
    };
  }

  if (row.diffItems.some((item) => !item.decision)) {
    const hasAmountDiff = row.diffItems.some((item) => item.key !== 'merchant');
    return {
      kind: 'resolve-diffs',
      title: hasAmountDiff ? '파일과 금액이 달라요' : '파일과 다른 항목이 있어요',
      subtitle: '항목별로 반영할지 무시할지 선택해 주세요.',
      hint: row.issue,
      highlightEditButton: false
    };
  }

  if (row.draft && row.draft.splits.some((split) => !split.category)) {
    const canQuickPick = row.draft.splits.length === 1;
    return {
      kind: 'select-category',
      title: '분류를 선택해 주세요',
      hint: row.issue,
      canQuickPick,
      highlightEditButton: !canQuickPick && Boolean(row.draft)
    };
  }

  if (row.draft) {
    const firstError = validateExpenseDraftDetailed(row.draft, { checkTaxInfo: false }).errors[0];
    if (firstError) {
      return { kind: 'validation-error', title: firstError, highlightEditButton: true };
    }
  }

  return { kind: 'validation-error', title: '상세 수정에서 내용을 확인해 주세요', hint: row.issue, highlightEditButton: Boolean(row.draft) };
};

const RowDiffPanel = ({ row, guidance, onDiffDecision }: { row: ImportReviewRow; guidance: RowGuidance | null; onDiffDecision: ReviewRowsProps['onDiffDecision'] }) => {
  if (row.diffItems.length === 0) return null;

  const hasPending = row.diffItems.some((item) => !item.decision);
  const referenceDetails = (row.sourceDetails ?? []).filter((detail) => detail.label !== '납부 방식');

  return (
    <div className={cn('mt-2.5 space-y-2 rounded-lg border px-3 py-2.5 text-xs', hasPending ? 'border-warning/45 bg-warning-tint/60' : 'border-border bg-muted/30')}>
      {hasPending && guidance?.kind === 'resolve-diffs' ? (
        <div className="flex items-start gap-2">
          <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warning" />
          <div className="min-w-0">
            <p className="font-bold text-foreground break-keep">{guidance.title}</p>
            {guidance.subtitle ? <p className="mt-0.5 text-muted-foreground break-keep">{guidance.subtitle}</p> : null}
          </div>
        </div>
      ) : null}

      <ul className="divide-y divide-border/70 rounded-md border border-border/80 bg-card">
        {row.diffItems.map((diff) => {
          const isApplied = diff.decision === 'apply';
          const isIgnored = diff.decision === 'ignore';

          return (
            <li key={diff.key} className="flex flex-col gap-2 px-2.5 py-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 flex-1 tabular-nums">
                <span className="text-[11px] font-medium text-muted-foreground">{diff.label}</span>
                <p className="mt-0.5 font-bold text-foreground break-keep">
                  {diff.value}
                  {diff.delta ? <span className="ml-1 text-destructive">({diff.delta})</span> : null}
                </p>
              </div>

              <div role="group" aria-label={`${diff.label} 처리 선택`} className="inline-flex shrink-0 items-center gap-1 self-end rounded-md border border-border bg-muted/40 p-0.5 sm:self-center">
                <button
                  type="button"
                  aria-pressed={isIgnored}
                  onClick={() => onDiffDecision(row, diff.key, 'ignore')}
                  className={cn(
                    'cursor-pointer rounded px-2.5 py-1 text-xs font-semibold transition-colors',
                    isIgnored ? 'bg-foreground text-background shadow-xs' : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  무시
                </button>
                <button
                  type="button"
                  aria-pressed={isApplied}
                  onClick={() => onDiffDecision(row, diff.key, 'apply')}
                  className={cn(
                    'cursor-pointer rounded px-3 py-1 text-xs font-bold transition-colors',
                    isApplied
                      ? 'bg-primary text-primary-foreground shadow-xs'
                      : !isIgnored
                        ? 'bg-primary-tint text-primary ring-1 ring-inset ring-primary/35 hover:bg-primary/15'
                        : 'font-semibold text-muted-foreground hover:text-primary'
                  )}
                >
                  반영
                </button>
              </div>
            </li>
          );
        })}
      </ul>

      {referenceDetails.length > 0 || row.issue ? (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground break-keep tabular-nums">
          {referenceDetails.map((detail) => (
            <span key={detail.label}>
              {detail.label} <strong className="font-semibold text-foreground">{detail.value}</strong>
            </span>
          ))}
          {referenceDetails.length > 0 && row.issue ? <span aria-hidden="true">·</span> : null}
          {row.issue ? <span>{row.issue}</span> : null}
        </div>
      ) : null}
    </div>
  );
};

const RowActionCallout = ({ row, guidance, onQuickCategory }: { row: ImportReviewRow; guidance: RowGuidance; onQuickCategory: ReviewRowsProps['onQuickCategory'] }) => {
  if (guidance.kind === 'resolve-diffs') return null;

  return (
    <div className="mt-2.5 flex flex-col gap-2.5 rounded-lg border border-warning/45 bg-warning-tint/60 px-3 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 flex-1 items-start gap-2">
        <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warning" />
        <div className="min-w-0 flex-1">
          <p className="font-bold text-foreground break-keep">{guidance.title}</p>
          {guidance.subtitle ? <p className="mt-0.5 text-muted-foreground break-keep">{guidance.subtitle}</p> : null}
          {guidance.hint ? <p className="mt-0.5 text-[11px] text-muted-foreground break-keep">{guidance.hint}</p> : null}
        </div>
      </div>

      {guidance.kind === 'select-category' && guidance.canQuickPick ? (
        <div className="w-full shrink-0 sm:w-32">
          <Select value="" onValueChange={(category) => onQuickCategory(row, category)}>
            <SelectTrigger aria-label={`${row.draft?.merchant ?? row.merchant} 분류 빠른 선택`} className="h-8 min-h-8 w-full cursor-pointer border-warning/60 bg-card text-xs font-semibold">
              <SelectValue placeholder="분류 선택" />
            </SelectTrigger>
            <SelectContent>
              {CATEGORIES.map((category) => (
                <SelectItem key={category} value={category}>
                  {category}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      ) : null}
    </div>
  );
};

const RowAccountingMeta = ({ draft }: { draft: ImportReviewRow['draft'] }) => {
  if (!draft) return null;
  const metrics = computeExpensePreview(draft);
  const categories = [...new Set(draft.splits.map((split) => split.category).filter(Boolean))];
  const hasMissingCategory = draft.splits.some((split) => !split.category);
  const performance = metrics.cardPerformanceAmount;
  const performanceLabel = performance === null ? '실적 조건 확인' : performance > 0 ? `실적 ${formatWon(performance)}` : draft.includeInCardPerformance ? '실적 미반영' : '실적 제외';

  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs">
      {categories.map((category) => (
        <Badge key={category} variant="neutral">
          {category}
        </Badge>
      ))}
      {hasMissingCategory ? <Badge variant="warning">분류 미지정</Badge> : null}
      {draft.paymentPlan === 'installment' ? (
        <Badge variant="neutral" className="tabular-nums">
          할부 {metrics.round}/{metrics.months}회차
        </Badge>
      ) : null}
      {draft.mode === 'edit' && draft.paymentStatus === '지불 대기' ? <Badge variant="positive">지불 대기</Badge> : null}
      <span className={cn('tabular-nums break-keep', performance === null ? 'font-medium text-warning' : performance > 0 ? 'text-positive' : 'text-muted-foreground')}>{performanceLabel}</span>
    </div>
  );
};

const RowInlineNotes = ({ row, hasGuidance }: { row: ImportReviewRow; hasGuidance: boolean }) => {
  const showIssue = !hasGuidance && row.diffItems.length === 0 && Boolean(row.issue);
  const showSourceNote = Boolean(row.sourceNote);
  if (!showIssue && !showSourceNote) return null;

  return (
    <div className="space-y-0.5 text-[11px] text-muted-foreground break-keep">
      {showIssue ? <p>{row.issue}</p> : null}
      {showSourceNote ? <p>{row.sourceNote}</p> : null}
    </div>
  );
};

const RowAction = ({ row, sample, onChange }: { row: ImportReviewRow; sample: CardImportSample; onChange: (value: ImportAction) => void }) =>
  row.sourceExcluded ? (
    <Badge variant="neutral">카드 내역 제외</Badge>
  ) : (
    <Select
      value={row.action === 'review' ? '' : row.action}
      onValueChange={(value) => {
        if (value === 'create' || value === 'link' || value === 'skip') onChange(value);
      }}
    >
      <SelectTrigger
        aria-label={`${row.draft?.merchant ?? row.merchant} 반영 방법`}
        className={cn('h-9 min-h-9 w-full cursor-pointer text-xs', row.action === 'review' && 'border-warning bg-warning-tint/40 font-semibold text-warning')}
      >
        <SelectValue placeholder="반영 방법 선택" />
      </SelectTrigger>
      <SelectContent>
        {canCreateImportRow(sample, row) ? <SelectItem value="create">신규 등록</SelectItem> : null}
        {row.existing ? <SelectItem value="link">기존 기록 사용</SelectItem> : null}
        <SelectItem value="skip">이번에 제외</SelectItem>
      </SelectContent>
    </Select>
  );

const ReviewRowsList = ({ rows, sample, cardLabels, onAction, onQuickCategory, onDiffDecision, onEdit }: ReviewRowsProps) => (
  <ul className="divide-y divide-border">
    {rows.map((row) => {
      const guidance = getRowGuidance(row);
      const isExcluded = row.action === 'skip' || Boolean(row.sourceExcluded);
      const isNeedsReview = Boolean(guidance);
      const hasEditButton = Boolean(row.draft && !isExcluded);
      const cardLabel = cardLabels[row.sourceCardId];
      const displayDate = formatShortDate(row.draft?.transactionDate, row.date);
      const displayMerchant = row.draft?.merchant ?? row.merchant;
      const actualUser = row.draft?.actualUser;
      const amountDiff = row.draft?.mode === 'edit' ? row.amount - row.previewAmount : 0;

      return (
        <li key={row.id} className={cn('space-y-2 p-3.5 transition-colors md:p-4', isNeedsReview && 'border-l-[3px] border-l-warning bg-warning-tint/15', isExcluded && 'bg-muted/25 opacity-70')}>
          {/* 1행: 날짜 · 가맹점 · 상태 + 금액 */}
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-medium text-muted-foreground tabular-nums">{displayDate}</span>
                <strong className={cn('text-sm font-bold text-foreground break-keep', isExcluded && 'text-muted-foreground line-through')}>{displayMerchant}</strong>
                {isNeedsReview ? <Badge variant="warning">확인 필요</Badge> : !isExcluded ? <Badge variant="positive">준비 완료</Badge> : <Badge variant="neutral">제외됨</Badge>}
              </div>

              {/* 2행: 실사용자(프로필) · 결제 카드 */}
              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-muted-foreground">
                {actualUser ? (
                  <span className="inline-flex items-center gap-1 font-medium text-foreground">
                    <MemberAvatar name={actualUser} size="xs" mode="icon-hover" className="shrink-0" />
                    <span>{actualUser.replace(/\s*\(나\)$/, '')}</span>
                  </span>
                ) : null}
                {actualUser && cardLabel ? <span aria-hidden="true">·</span> : null}
                {cardLabel ? <span className="break-keep tabular-nums">{cardLabel}</span> : null}
              </div>
            </div>

            <div className="shrink-0 text-right tabular-nums">
              <strong className={cn('text-sm font-bold text-foreground md:text-base', isExcluded && 'text-muted-foreground line-through')}>{formatWon(row.previewAmount)}</strong>
              {amountDiff !== 0 ? <p className="mt-0.5 text-[11px] font-semibold text-destructive md:text-xs">차액 {formatSignedWon(amountDiff)}</p> : null}
            </div>
          </div>

          {/* 3행: 분류 · 할부 · 지불 상태 · 카드 실적 */}
          {!isExcluded ? <RowAccountingMeta draft={row.draft} /> : null}
          <RowInlineNotes row={row} hasGuidance={Boolean(guidance)} />

          {!isExcluded ? <RowDiffPanel row={row} guidance={guidance} onDiffDecision={onDiffDecision} /> : null}
          {guidance ? <RowActionCallout row={row} guidance={guidance} onQuickCategory={onQuickCategory} /> : null}

          {/* 하단 액션 바: 모바일 50:50 · 태블릿 이상 우측 정렬 동일 비율 */}
          <div className={cn('grid items-center gap-2 pt-0.5 sm:ml-auto', hasEditButton ? 'grid-cols-2 sm:w-76' : 'grid-cols-1 sm:w-[148px]')}>
            <div className="min-w-0">
              <RowAction row={row} sample={sample} onChange={(value) => onAction(row, value)} />
            </div>
            {hasEditButton ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className={cn(
                  'h-9 min-h-9 w-full text-xs',
                  guidance?.highlightEditButton && 'border-warning bg-warning-tint/40 font-semibold text-warning hover:bg-warning-tint/60 hover:text-warning'
                )}
                onClick={(event) => onEdit(row, event.currentTarget)}
              >
                <Pencil aria-hidden="true" className="size-3" />
                상세 수정
              </Button>
            ) : null}
          </div>
        </li>
      );
    })}
  </ul>
);

export const CardImportReview = ({ id, rows, ...props }: ReviewRowsProps & { id: string }) => {
  const [filter, setFilter] = useState<ReviewFilter>('all');

  const visibleRows = rows.filter((row) => row.action !== 'matched');
  const unresolvedRows = visibleRows.filter(needsImportReview);
  const readyCount = visibleRows.filter((row) => !needsImportReview(row) && row.action !== 'skip' && !row.sourceExcluded).length;
  const skippedCount = visibleRows.filter((row) => row.action === 'skip' || Boolean(row.sourceExcluded)).length;
  const activeFilter: ReviewFilter = filter === 'review' && unresolvedRows.length === 0 ? 'all' : filter;
  const displayedRows = activeFilter === 'review' ? unresolvedRows : visibleRows;

  const rowProps: ReviewRowsProps = {
    ...props,
    rows: displayedRows
  };

  return (
    <section id={id} tabIndex={-1} className="overflow-hidden rounded-xl border border-border bg-card" aria-label="거래 검토">
      {/* 검토 요약 + 필터 바 */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/30 px-3.5 py-3 md:px-4">
        <div className="flex flex-wrap items-center gap-1.5">
          <h2 className="text-sm font-bold text-foreground">거래 검토</h2>
          {unresolvedRows.length > 0 ? (
            <Badge variant="warning" className="tabular-nums">
              확인 필요 {unresolvedRows.length}건
            </Badge>
          ) : (
            <Badge variant="positive" className="inline-flex items-center gap-1 tabular-nums">
              <CheckCircle2 aria-hidden="true" className="size-3" />
              모두 확인됨
            </Badge>
          )}
          <Badge variant="neutral" className="tabular-nums">
            반영 예정 {readyCount}건
          </Badge>
          {skippedCount > 0 ? (
            <Badge variant="neutral" className="tabular-nums">
              제외 {skippedCount}건
            </Badge>
          ) : null}
        </div>

        {unresolvedRows.length > 0 ? (
          <div role="group" aria-label="거래 필터" className="inline-flex rounded-lg border border-border bg-card p-0.5 text-xs">
            <button
              type="button"
              aria-pressed={activeFilter === 'all'}
              onClick={() => setFilter('all')}
              className={cn(
                'cursor-pointer rounded-md px-2.5 py-1 font-semibold transition-colors tabular-nums',
                activeFilter === 'all' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
              )}
            >
              전체 {visibleRows.length}
            </button>
            <button
              type="button"
              aria-pressed={activeFilter === 'review'}
              onClick={() => setFilter('review')}
              className={cn(
                'cursor-pointer rounded-md px-2.5 py-1 font-semibold transition-colors tabular-nums',
                activeFilter === 'review' ? 'bg-warning text-white' : 'text-muted-foreground hover:text-foreground'
              )}
            >
              확인 필요만 {unresolvedRows.length}
            </button>
          </div>
        ) : null}
      </div>

      {displayedRows.length ? <ReviewRowsList {...rowProps} /> : <p className="p-6 text-center text-sm text-muted-foreground">검토할 거래가 없어요.</p>}
    </section>
  );
};
