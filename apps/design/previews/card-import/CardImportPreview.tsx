'use client';

import { dialog } from '@repo/ui-composition';
import { Badge, Button, Card, Checkbox, NoticeBox, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, cn } from '@repo/ui-core';
import { AlertCircle, Check, ChevronDown, CircleCheck, CreditCard, FileSpreadsheet, Sparkles, Upload, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useId, useRef, useState } from 'react';

import { CardImportReview } from '@/previews/card-import/CardImportReview';
import {
  IMPORT_ACTUAL_USERS,
  applyDiffDecisionToDraft,
  getImportPreviewAmount,
  getReviewedFeeOnlyAdjustment,
  makeImportReviewRow,
  needsImportReview,
  type ImportDiffDecision,
  type ImportDiffDecisionMap,
  type ImportDiffFieldKey,
  type ImportReviewRow
} from '@/previews/card-import/card-import-draft';
import {
  CARD_IMPORT_SAMPLES,
  findImportSample,
  getImportCardCandidates,
  getImportCards,
  getSourceCard,
  makeImportRows,
  reconcileImportCard,
  suggestImportCardLinks,
  type CardImportSample,
  type ImportAction,
  type ImportRow,
  type SourceCardId
} from '@/previews/card-import/card-import-model';
import { DesignAppShell } from '@/shared/DesignAppShell';
import { formatSignedWon, formatWon } from '@/shared/design-format';
import { ExpenseFormOverlay, type ExpenseDraft } from '@/shared/expense-form/ExpenseFormView';

const STEPS = ['파일 선택', '거래 검토', '반영 확인'] as const;
const SOURCE_CARD_IDS = ['first', 'second'] as const;

export const CardImportPreview = ({ expensesHref }: { expensesHref: string }) => {
  const router = useRouter();
  const fileInput = useRef<HTMLInputElement>(null);
  const editTrigger = useRef<HTMLButtonElement>(null);
  const editId = useId();
  const [step, setStep] = useState(0);
  const [filename, setFilename] = useState('');
  const [sample, setSample] = useState<CardImportSample>();
  const [error, setError] = useState('');
  const [cardLinks, setCardLinks] = useState<Partial<Record<SourceCardId, string>>>({});
  const [autoLinked, setAutoLinked] = useState<Partial<Record<SourceCardId, string>>>({});
  const [rows, setRows] = useState<ImportRow[]>([]);
  const [editedDrafts, setEditedDrafts] = useState<Record<string, ExpenseDraft>>({});
  const [diffDecisions, setDiffDecisions] = useState<Record<string, ImportDiffDecisionMap>>({});
  const [excludedAdjustmentIds, setExcludedAdjustmentIds] = useState<Set<string>>(() => new Set());
  const [editing, setEditing] = useState<{ key: string; rowId: string; fileAmount: number; draft: ExpenseDraft } | null>(null);
  const [cardLinksExpanded, setCardLinksExpanded] = useState(false);

  const cards = sample ? getImportCards(sample) : [];
  const matchedSample = filename ? findImportSample(filename) : undefined;
  const sourceCards = sample
    ? SOURCE_CARD_IDS.map((id) => ({
        id,
        ...getSourceCard(sample, id),
        candidates: getImportCardCandidates(sample, id),
        count: rows.filter((row) => row.sourceCardId === id).length,
        target: cards.find((item) => item.id === cardLinks[id])
      })).filter((item) => item.count > 0)
    : [];
  const unlinkedCount = sourceCards.filter((source) => !cardLinks[source.id]).length;
  const cardLabels = Object.fromEntries(sourceCards.map((source) => [source.id, source.target ? `${source.target.name} · ${source.target.last4}` : source.label]));
  const reviewRows = sample ? rows.map((row) => makeImportReviewRow(sample, row, sourceCards.find((source) => source.id === row.sourceCardId)?.target, editedDrafts, diffDecisions)) : [];
  const unresolved = reviewRows.filter(needsImportReview).length;
  const newRows = reviewRows.filter((row) => row.action === 'create');
  const linkedRows = reviewRows.filter((row) => row.action === 'link');
  const feeAdjustments = linkedRows.flatMap((row) => {
    const fee = getReviewedFeeOnlyAdjustment(row);
    return fee ? [{ id: row.id, merchant: row.merchant, ...fee }] : [];
  });
  const waitingAdjustments = linkedRows.flatMap((row) => {
    if (!row.existing) return [];
    const status = row.draft?.paymentStatus ?? row.draft?.initialPaymentStatus;
    if (status !== '납부 대기') return [];
    const delta = row.previewAmount - row.existing.amount;
    if (delta === 0) return [];
    const card = sourceCards.find((source) => source.id === row.sourceCardId)?.target;
    return [
      {
        id: row.id,
        merchant: row.draft?.merchant ?? row.merchant,
        paymentAccount: card?.paymentAccount ?? '연결 결제 계좌',
        previousAmount: row.existing.amount,
        nextAmount: row.previewAmount,
        delta,
        applyToFundAdjustment: !excludedAdjustmentIds.has(row.id)
      }
    ];
  });
  const appliedFundAdjustmentsByAccount = Array.from(
    waitingAdjustments
      .reduce<Map<string, number>>((map, item) => {
        if (!item.applyToFundAdjustment) return map;
        map.set(item.paymentAccount, (map.get(item.paymentAccount) ?? 0) + item.delta);
        return map;
      }, new Map())
      .entries()
  );
  const matchedCount = rows.filter((row) => row.action === 'matched').length;
  const excludedCount = rows.filter((row) => row.action === 'skip').length;
  const newTotal = newRows.reduce((sum, row) => sum + row.previewAmount, 0);
  const adjustmentTotal = linkedRows.reduce((sum, row) => sum + (row.existing ? row.previewAmount - row.existing.amount : 0), 0);
  const appliedCount = newRows.length + linkedRows.length;
  const reviewStatus = unlinkedCount ? `카드 연결 ${unlinkedCount}개 필요` : unresolved ? `확인 필요 ${unresolved}건` : '';
  const editingAmount = editing && sample ? getImportPreviewAmount(sample.kind, editing.draft) : null;
  const editingDifference = editing && editingAmount !== null ? editing.fileAmount - editingAmount : null;

  const chooseFile = (file: File | undefined) => {
    if (!file) return;
    if (!/\.(xls|xlsx|csv)$/i.test(file.name) || !file.size) {
      setError('내용이 있는 Excel(.xls, .xlsx) 또는 CSV 파일을 선택해 주세요.');
      return;
    }
    setError('');
    setFilename(file.name);
    setSample(findImportSample(file.name));
    setRows([]);
  };

  const selectSample = (id: string) => {
    setError('');
    if (id === sample?.id) return;
    setSample(CARD_IMPORT_SAMPLES.find((item) => item.id === id));
    setRows([]);
  };

  const startReview = () => {
    if (!sample) return;
    const draftRows = makeImportRows(sample);
    const automatic = suggestImportCardLinks(sample, [...new Set(draftRows.map((row) => row.sourceCardId))]);
    const reconciledRows = SOURCE_CARD_IDS.flatMap((sourceId) => {
      const targetId = automatic[sourceId];
      return targetId ? reconcileImportCard(sample, sourceId, targetId) : [];
    });
    setCardLinks(automatic);
    setAutoLinked(automatic);
    setRows(draftRows.map((row) => reconciledRows.find((item) => item.id === row.id) ?? row));
    setEditedDrafts({});
    setDiffDecisions({});
    setExcludedAdjustmentIds(new Set());
    setStep(1);
  };

  const changeRowAction = (row: ImportRow, action: ImportAction) => {
    setRows((previous) => previous.map((item) => (item.id === row.id ? { ...item, action } : item)));
  };

  const quickSelectCategory = (row: ImportReviewRow, category: string) => {
    if (!row.draft || !row.draftKey) return;
    setEditedDrafts((previous) => ({
      ...previous,
      [row.draftKey as string]: {
        ...row.draft!,
        splits: row.draft!.splits.map((split, index) => (index === 0 ? { ...split, category } : split))
      }
    }));
  };

  const handleDiffDecision = (row: ImportReviewRow, fieldKey: ImportDiffFieldKey, decision: ImportDiffDecision) => {
    if (!row.draftKey) return;
    const key = row.draftKey;
    setDiffDecisions((previous) => ({
      ...previous,
      [key]: { ...previous[key], [fieldKey]: decision }
    }));
    setEditedDrafts((previous) => {
      const existingEdited = previous[key];
      if (!existingEdited) return previous;
      return {
        ...previous,
        [key]: applyDiffDecisionToDraft(existingEdited, row, fieldKey, decision)
      };
    });
  };

  const openRowEditor = (row: ImportReviewRow, trigger: HTMLButtonElement) => {
    if (!row.draft || !row.draftKey) return;
    editTrigger.current = trigger;
    setEditing({ key: row.draftKey, rowId: row.id, fileAmount: row.amount, draft: row.draft });
  };

  const closeRowEditor = () => {
    setEditing(null);
    window.requestAnimationFrame(() => {
      if (editTrigger.current?.isConnected) {
        editTrigger.current.focus();
      } else {
        document.getElementById(editId)?.focus();
      }
    });
  };

  const linkCard = (sourceId: SourceCardId, targetId: string) => {
    if (!sample || cardLinks[sourceId] === targetId) return;
    if (sourceCards.some((source) => source.id !== sourceId && source.target?.id === targetId)) return;

    setCardLinks((previous) => ({ ...previous, [sourceId]: targetId }));
    setAutoLinked((previous) => ({ ...previous, [sourceId]: undefined }));
    const reconciledRows = reconcileImportCard(sample, sourceId, targetId);
    setRows((previous) =>
      previous.map((row) => {
        const reconciled = reconciledRows.find((item) => item.id === row.id);
        return reconciled ? { ...reconciled, category: row.category } : row;
      })
    );
  };

  const openStep = (next: number) => {
    setStep(next);
    window.scrollTo({ top: 0 });
  };

  const handleBack = () => {
    if (step === 0) {
      router.push(expensesHref);
      return;
    }

    openStep(step - 1);
  };

  const handleApply = async () => {
    const summaryParts = [newRows.length > 0 ? `신규 등록 ${newRows.length}건` : null, linkedRows.length > 0 ? `기존 거래 반영 ${linkedRows.length}건` : null].filter(Boolean);
    const adjustmentSummary =
      appliedFundAdjustmentsByAccount.length > 0
        ? `결제 계좌 조정 금액(${appliedFundAdjustmentsByAccount.map(([account, total]) => `${account} ${formatSignedWon(total)}`).join(', ')})도 함께 반영되었어요.`
        : null;
    await dialog.alert({
      title: `거래 ${appliedCount}건을 반영했어요`,
      description: [summaryParts.join(' · '), adjustmentSummary].filter(Boolean).join('\n')
    });
    router.push(expensesHref);
  };

  return (
    <DesignAppShell activeNav="expenses" title="카드 내역 등록" back={{ label: '뒤로가기', ariaLabel: '뒤로가기', onClick: handleBack }}>
      <div className="mx-auto w-full max-w-5xl space-y-4">
        <p className="text-xs text-muted-foreground break-keep">디자인 시안 · 합성 예시로 분석과 등록 흐름을 체험할 수 있어요.</p>
        <ol aria-label="등록 단계" className="grid grid-cols-3 gap-2">
          {STEPS.map((title, index) => {
            const isCurrent = index === step;
            const canReturn = index < step;
            const itemClassName = 'flex min-h-11 w-full flex-col items-start justify-center gap-1.5 py-1 text-left text-xs font-bold sm:flex-row sm:items-center sm:justify-start';
            const item = (
              <>
                <span className={cn('grid size-5 shrink-0 place-items-center rounded-full text-[11px] tabular-nums', isCurrent ? 'bg-primary text-primary-foreground' : 'bg-muted')}>
                  {index < step ? <Check aria-hidden="true" className="size-3" /> : index + 1}
                </span>
                <span>{title}</span>
              </>
            );

            return (
              <li
                key={title}
                aria-current={isCurrent ? 'step' : undefined}
                className={cn('min-w-0 border-t-2 pt-1', index <= step ? 'border-primary text-primary' : 'border-border text-muted-foreground')}
              >
                {canReturn ? (
                  <button
                    type="button"
                    aria-label={`${title} 단계로 돌아가기`}
                    className={cn(itemClassName, 'cursor-pointer rounded-sm underline underline-offset-2 hover:bg-primary-tint focus-visible:outline-2 focus-visible:outline-ring')}
                    onClick={() => openStep(index)}
                  >
                    {item}
                  </button>
                ) : (
                  <div className={itemClassName}>{item}</div>
                )}
              </li>
            );
          })}
        </ol>

        {step === 0 ? (
          <Card className="gap-4 p-4 md:p-6">
            <div className="space-y-1">
              <h2 className="text-lg font-bold">카드사 파일을 올려 주세요</h2>
              <p className="text-sm text-muted-foreground break-keep">카드 이용내역, 결제예정내역, 명세서 중 하나를 올려 거래를 등록하거나 기존 기록을 대조해요.</p>
            </div>
            <div
              className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-border-strong bg-muted/35 p-5 text-center"
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault();
                if (event.dataTransfer.files.length > 1) {
                  setError('한 번에 파일 한 개를 올려 주세요.');
                  return;
                }
                chooseFile(event.dataTransfer.files[0]);
              }}
            >
              <FileSpreadsheet aria-hidden="true" className="size-7 text-primary" />
              <div>
                <p className="text-sm font-semibold">Excel 또는 CSV</p>
                <p className="mt-1 text-xs text-muted-foreground">.xls, .xlsx, .csv · 한 번에 파일 한 개</p>
              </div>
              <input
                ref={fileInput}
                type="file"
                accept=".xls,.xlsx,.csv"
                aria-label="카드사 파일"
                className="hidden"
                onChange={(event) => {
                  chooseFile(event.currentTarget.files?.[0]);
                  event.currentTarget.value = '';
                }}
              />
              <Button variant="outline" size="lg" onClick={() => fileInput.current?.click()}>
                <Upload aria-hidden="true" /> 파일 선택
              </Button>
            </div>
            {error ? <NoticeBox variant="error">{error}</NoticeBox> : null}
            {filename ? (
              <div className="flex min-w-0 items-center justify-between gap-2 rounded-md bg-muted px-3">
                <span className="truncate text-sm font-semibold" title={filename}>
                  {filename}
                </span>
                <Button
                  variant="ghost"
                  size="lg"
                  className="px-2"
                  aria-label="선택한 파일 제거"
                  onClick={() => {
                    setFilename('');
                    setSample(undefined);
                    setError('');
                    setRows([]);
                  }}
                >
                  <X aria-hidden="true" />
                </Button>
              </div>
            ) : null}
            {matchedSample ? (
              <p className="text-sm font-semibold">
                {matchedSample.issuer} · {matchedSample.label}
              </p>
            ) : (
              <div className="max-w-md space-y-1.5">
                <label htmlFor="card-import-sample" className="text-sm font-semibold">
                  {filename ? '재현할 예시 형식' : '예시 파일로 시작'}
                </label>
                <Select value={sample?.id ?? ''} onValueChange={selectSample}>
                  <SelectTrigger id="card-import-sample" className="cursor-pointer">
                    <SelectValue placeholder="카드사와 내역 종류 선택" />
                  </SelectTrigger>
                  <SelectContent>
                    {CARD_IMPORT_SAMPLES.map((item) => (
                      <SelectItem key={item.id} value={item.id}>
                        {item.issuer} · {item.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="flex justify-end border-t border-border pt-3">
              <Button
                size="lg"
                disabled={!sample || Boolean(error)}
                onClick={() => {
                  if (rows.length) {
                    openStep(1);
                    return;
                  }
                  startReview();
                  window.scrollTo({ top: 0 });
                }}
              >
                {rows.length ? (
                  '검토 계속'
                ) : (
                  <>
                    <Sparkles aria-hidden="true" /> AI 분석 미리보기
                  </>
                )}
              </Button>
            </div>
          </Card>
        ) : null}

        {step === 1 && sample ? (
          <>
            <Card className={cn('gap-3 p-3.5 md:p-4', unlinkedCount > 0 && 'border-warning/60')}>
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                    <CreditCard aria-hidden="true" className={cn('size-4 shrink-0', unlinkedCount > 0 ? 'text-warning' : 'text-primary')} />
                    <h2 className="text-sm font-bold text-foreground">카드 연결</h2>
                    {unlinkedCount > 0 ? (
                      <Badge variant="warning" className="tabular-nums">
                        선택 필요 {unlinkedCount}개
                      </Badge>
                    ) : (
                      <Badge variant="positive" className="tabular-nums">
                        {sourceCards.length}개 연결됨
                      </Badge>
                    )}
                  </div>
                  {unlinkedCount === 0 ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-7 shrink-0 px-2 text-xs text-muted-foreground"
                      aria-expanded={cardLinksExpanded}
                      onClick={() => setCardLinksExpanded((prev) => !prev)}
                    >
                      <span>{cardLinksExpanded ? '접기' : '연결 변경'}</span>
                      <ChevronDown aria-hidden="true" className={cn('size-3.5 transition-transform', cardLinksExpanded && 'rotate-180')} />
                    </Button>
                  ) : null}
                </div>
                <p className="text-xs text-muted-foreground break-keep">
                  {sample.issuer} · {sample.label} ({filename || sample.filename})
                </p>
              </div>

              {unlinkedCount === 0 && !cardLinksExpanded ? (
                <div className="flex flex-wrap gap-1.5 text-xs">
                  {sourceCards.map((source) => (
                    <span key={source.id} className="inline-flex items-center gap-1.5 rounded-md border border-border bg-muted/35 px-2.5 py-1 text-foreground">
                      <span className="font-medium break-keep">{source.target ? source.target.label : `${source.label} (제외)`}</span>
                      <span className="text-muted-foreground tabular-nums">{source.count}건</span>
                    </span>
                  ))}
                </div>
              ) : (
                <ul className="divide-y divide-border rounded-lg border border-border">
                  {sourceCards.map((source) => (
                    <li key={source.id} className="grid gap-2 p-3 md:grid-cols-2 md:items-center md:gap-4">
                      <div className="min-w-0">
                        <p className="text-xs text-muted-foreground">파일의 카드</p>
                        <label htmlFor={`card-import-target-${source.id}`} className="flex flex-wrap items-center gap-2 text-sm font-bold break-keep">
                          {source.label}
                          <Badge variant="neutral" className="tabular-nums">
                            {source.count}건
                          </Badge>
                        </label>
                        {autoLinked[source.id] ? (
                          <p className="mt-1 text-xs text-positive">자동 선택 · {source.name && source.last4 ? '상품명과 끝 4자리 일치' : source.last4 ? '끝 4자리 일치' : '상품명 일치'}</p>
                        ) : !cardLinks[source.id] ? (
                          <p className="mt-1 text-xs font-medium text-warning break-keep">
                            {source.candidates.length > 1 ? `일치하는 카드 ${source.candidates.length}장` : source.candidates.length === 0 ? '일치하는 등록 카드 없음' : '연결할 카드 확인 필요'}
                          </p>
                        ) : null}
                      </div>
                      <Select value={cardLinks[source.id] ?? ''} onValueChange={(value) => linkCard(source.id, value === 'unassigned' ? '' : value)}>
                        <SelectTrigger
                          id={`card-import-target-${source.id}`}
                          aria-label={`${source.label}에 연결할 카드`}
                          className={cn('cursor-pointer', !cardLinks[source.id] && 'border-warning bg-warning-tint/35')}
                        >
                          <SelectValue placeholder="연결할 카드 선택">{source.target?.label}</SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          {cardLinks[source.id] ? <SelectItem value="unassigned">다시 선택</SelectItem> : null}
                          {cards.map((item) => (
                            <SelectItem key={item.id} value={item.id} disabled={sourceCards.some((other) => other.id !== source.id && other.target?.id === item.id)}>
                              {item.label}
                              {source.candidates.some((candidate) => candidate.id === item.id) ? ' · 일치 후보' : ''}
                            </SelectItem>
                          ))}
                          <SelectItem value="excluded">이 카드 내역 제외</SelectItem>
                        </SelectContent>
                      </Select>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            {unlinkedCount ? (
              <NoticeBox variant="warning">위에서 파일의 카드를 연결하거나 제외하면 거래 검토 목록이 열려요.</NoticeBox>
            ) : (
              <CardImportReview
                sample={sample}
                rows={reviewRows}
                cardLabels={cardLabels}
                onAction={changeRowAction}
                onQuickCategory={quickSelectCategory}
                onDiffDecision={handleDiffDecision}
                onEdit={openRowEditor}
                id={editId}
              />
            )}

            <div className="sticky bottom-bottom-nav z-20 flex items-center justify-between gap-3 rounded-xl border border-border-strong bg-card px-3.5 py-2.5 shadow-sm md:bottom-2 md:px-4">
              <div className="flex min-w-0 items-center gap-2 text-xs tabular-nums" aria-live="polite">
                {unlinkedCount > 0 || unresolved > 0 ? (
                  <>
                    <AlertCircle aria-hidden="true" className="size-4 shrink-0 text-warning" />
                    <span className="font-semibold text-warning break-keep">{reviewStatus}</span>
                  </>
                ) : appliedCount > 0 ? (
                  <>
                    <CircleCheck aria-hidden="true" className="size-4 shrink-0 text-positive" />
                    <span className="font-semibold text-foreground break-keep">모두 확인됨 · 반영 대상 {appliedCount}건</span>
                  </>
                ) : (
                  <span className="text-muted-foreground">반영할 거래 없음</span>
                )}
              </div>
              <Button size="md" className="shrink-0" disabled={unlinkedCount > 0 || unresolved > 0 || !appliedCount} onClick={() => openStep(2)}>
                반영 확인
              </Button>
            </div>
          </>
        ) : null}

        {step === 2 ? (
          <Card className="gap-4 p-4 md:p-6">
            <div className="space-y-1">
              <h2 className="text-lg font-bold">반영할 내역을 확인해 주세요</h2>
            </div>
            <ul aria-label="카드별 반영 내역" className="divide-y divide-border rounded-lg border border-border px-3">
              {sourceCards
                .filter((source) => source.target)
                .map((source) => {
                  const count = [...newRows, ...linkedRows].filter((row) => row.sourceCardId === source.id).length;
                  return (
                    <li key={source.id} className="flex items-center justify-between gap-2 py-3 text-sm">
                      <span className="min-w-0 break-keep">{source.target?.label}</span>
                      <strong className="shrink-0 tabular-nums">{count}건</strong>
                    </li>
                  );
                })}
            </ul>
            <dl className="divide-y divide-border rounded-lg border border-border px-3 tabular-nums">
              <div className="flex items-center justify-between gap-3 py-3">
                <dt className="text-sm font-semibold">
                  신규 등록 <Badge variant="neutral">{newRows.length}건</Badge>
                </dt>
                <dd className="text-sm font-bold">{formatWon(newTotal)}</dd>
              </div>
              <div className="flex items-center justify-between gap-3 py-3">
                <dt className="text-sm font-semibold">
                  기존 거래 반영 <Badge variant="neutral">{linkedRows.length}건</Badge>
                </dt>
                <dd className="text-right text-sm font-bold">장부 증감 {formatSignedWon(adjustmentTotal)}</dd>
              </div>
              {feeAdjustments.map((fee) => (
                <div key={fee.id} className="flex items-center justify-between gap-2 py-3 text-xs">
                  <dt className="min-w-0 break-keep">
                    <span className="block font-semibold">{fee.merchant}</span>
                    <span className="text-muted-foreground">
                      {fee.round}/{fee.months}회차 이자·수수료
                    </span>
                  </dt>
                  <dd className="shrink-0 text-right font-bold">
                    {formatWon(fee.previousFee)} → {formatWon(fee.nextFee)}
                  </dd>
                </div>
              ))}
              {matchedCount ? (
                <div className="flex items-center justify-between gap-3 py-3">
                  <dt className="text-sm font-semibold">대조 일치</dt>
                  <dd className="text-sm">{matchedCount}건</dd>
                </div>
              ) : null}
              <div className="flex items-center justify-between gap-3 py-3">
                <dt className="text-sm font-semibold">이번에 제외</dt>
                <dd className="text-sm">{excludedCount}건</dd>
              </div>
            </dl>
            {waitingAdjustments.length > 0 ? (
              <section aria-label="납부 대기 거래 조정 금액 반영" className="space-y-2.5 rounded-lg border border-warning/45 bg-warning-tint/35 p-3.5">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h3 className="text-sm font-bold text-foreground">결제 계좌 조정 금액 반영</h3>
                    <Badge variant="warning" className="tabular-nums">
                      납부 대기 {waitingAdjustments.length}건
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground break-keep">이미 납부 대기 중인 거래의 금액이 바뀌었어요. 차액을 결제 계좌 조정 금액에 반영할지 선택해 주세요.</p>
                </div>

                <ul className="divide-y divide-border rounded-lg border border-border bg-card">
                  {waitingAdjustments.map((item) => (
                    <li key={item.id} className="flex items-start justify-between gap-3 px-3 py-2.5 text-xs">
                      <div className="flex min-w-0 flex-1 items-start gap-2.5">
                        <Checkbox
                          aria-label={`${item.merchant} 조정 금액 반영`}
                          checked={item.applyToFundAdjustment}
                          onCheckedChange={(checked) => {
                            setExcludedAdjustmentIds((prev) => {
                              const next = new Set(prev);
                              if (checked === true) next.delete(item.id);
                              else next.add(item.id);
                              return next;
                            });
                          }}
                          className="mt-0.5"
                        />
                        <div className="min-w-0">
                          <p className="font-semibold text-foreground break-keep">{item.merchant}</p>
                          <p className="mt-0.5 text-[11px] text-muted-foreground tabular-nums break-keep">
                            {item.paymentAccount} · {formatWon(item.previousAmount)} → {formatWon(item.nextAmount)}
                          </p>
                        </div>
                      </div>
                      <span
                        className={cn('shrink-0 font-bold tabular-nums', !item.applyToFundAdjustment ? 'text-muted-foreground line-through' : item.delta > 0 ? 'text-destructive' : 'text-positive')}
                      >
                        {formatSignedWon(item.delta)}
                      </span>
                    </li>
                  ))}
                </ul>

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border/80 bg-card/85 px-3 py-2 text-xs tabular-nums">
                  <span className="font-medium text-muted-foreground">계좌별 조정 금액 합계</span>
                  {appliedFundAdjustmentsByAccount.length > 0 ? (
                    <div className="flex flex-wrap justify-end gap-x-3 gap-y-1">
                      {appliedFundAdjustmentsByAccount.map(([account, total]) => (
                        <span key={account} className="font-semibold text-foreground">
                          {account} <strong className={cn(total > 0 ? 'text-destructive' : total < 0 ? 'text-positive' : 'text-foreground')}>{formatSignedWon(total)}</strong>
                        </span>
                      ))}
                    </div>
                  ) : (
                    <span className="font-medium text-muted-foreground">조정 금액 반영 안 함</span>
                  )}
                </div>
              </section>
            ) : null}
            {sample?.kind === 'usage' && newRows.some((row) => row.draft?.paymentPlan === 'installment') ? (
              <p className="text-xs text-muted-foreground break-keep">신규 등록 합계는 할부 전체 승인 금액을 포함해요.</p>
            ) : null}
            {linkedRows.length ? <p className="text-xs text-muted-foreground break-keep">금액 보정과 상세 수정 사항은 연결한 거래에 반영해요.</p> : null}
            <p className="text-xs text-muted-foreground">등록 후 원본 파일은 보관하지 않아요.</p>
            <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-3">
              <Button size="lg" className="tabular-nums" onClick={() => void handleApply()}>
                {appliedCount}건 반영
              </Button>
            </div>
          </Card>
        ) : null}
      </div>
      {editing ? (
        <ExpenseFormOverlay
          key={editing.key}
          open
          draft={editing.draft}
          onOpenChange={(open) => {
            if (!open) closeRowEditor();
          }}
          onDraftChange={(draft) => setEditing((previous) => (previous ? { ...previous, draft } : previous))}
          onSave={(draft) => {
            setEditedDrafts((previous) => ({ ...previous, [editing.key]: draft }));
            const targetRow = reviewRows.find((item) => item.id === editing.rowId);
            if (targetRow && targetRow.diffItems.length > 0 && sample) {
              const savedAmount = getImportPreviewAmount(sample.kind, draft);
              setDiffDecisions((previous) => {
                const nextMap: ImportDiffDecisionMap = { ...previous[editing.key] };
                for (const diff of targetRow.diffItems) {
                  if (diff.key === 'amount') {
                    nextMap.amount = savedAmount === targetRow.amount ? 'apply' : 'ignore';
                  } else if (diff.key === 'fee' && targetRow.installmentCharge) {
                    nextMap.fee = (draft.installmentFee ?? 0) === targetRow.installmentCharge.fee ? 'apply' : 'ignore';
                  } else if (diff.key === 'principal' && targetRow.installmentCharge) {
                    nextMap.principal = (draft.installmentPrincipal ?? 0) === targetRow.installmentCharge.principal ? 'apply' : 'ignore';
                  } else if (diff.key === 'merchant') {
                    nextMap.merchant = draft.merchant === targetRow.merchant ? 'apply' : 'ignore';
                  }
                }
                return { ...previous, [editing.key]: nextMap };
              });
            }
            closeRowEditor();
          }}
          actualUsers={IMPORT_ACTUAL_USERS}
          saveLabel="초안 저장"
          beforeFooter={
            editing.draft.mode === 'edit' && editingAmount !== null && editingDifference !== null ? (
              <dl aria-label="파일 금액 대조" className="grid shrink-0 grid-cols-3 gap-2 rounded-lg border border-border bg-muted/35 p-2.5 text-xs tabular-nums md:p-3">
                <div>
                  <dt className="text-muted-foreground">파일 금액</dt>
                  <dd className="mt-0.5 font-semibold">{formatWon(editing.fileAmount)}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">수정 후 금액</dt>
                  <dd className="mt-0.5 font-semibold">{formatWon(editingAmount)}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">파일 차액</dt>
                  <dd aria-live="polite" className={cn('mt-0.5 font-bold', editingDifference === 0 ? 'text-positive' : 'text-destructive')}>
                    {formatSignedWon(editingDifference)}
                  </dd>
                </div>
              </dl>
            ) : undefined
          }
        />
      ) : null}
    </DesignAppShell>
  );
};
