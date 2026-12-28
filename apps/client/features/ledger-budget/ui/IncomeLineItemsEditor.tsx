'use client';

import { INCOME_TYPE_LABELS, type IncomeKind } from '@repo/domain';
import { Button, Input, NumberInput, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, cn } from '@repo/ui-core';
import { ChevronDown, Plus, X } from 'lucide-react';
import { useState } from 'react';

import { sumIncomeLines, type IncomeLineDraft, type IncomeTaxClass } from '../model/income-templates';

import { formatWon } from '@/shared/lib';

type SectionKey = 'payments' | 'deductions';

type IncomeLineErrors = {
  name?: ReadonlySet<string>;
  amount?: ReadonlySet<string>;
  taxStatus?: ReadonlySet<string>;
};

type IncomeLineItemsEditorProps = {
  kind: IncomeKind;
  manualEntry: boolean;
  payments: IncomeLineDraft[];
  deductions: IncomeLineDraft[];
  taxEnabled: boolean;
  onChange: (section: SectionKey, rows: IncomeLineDraft[]) => void;
  expandedSections?: Partial<Record<SectionKey, boolean>>;
  onExpandedChange?: (section: SectionKey, expanded: boolean) => void;
  errors?: Partial<Record<SectionKey, IncomeLineErrors>>;
};

export const IncomeLineItemsEditor = ({ kind, manualEntry: _manualEntry, payments, deductions, taxEnabled, onChange, expandedSections, onExpandedChange, errors }: IncomeLineItemsEditorProps) => {
  const [internalExpanded, setInternalExpanded] = useState<Record<SectionKey, boolean>>(() => ({
    payments: true,
    deductions: deductions.some((row) => row.amount !== null && row.amount > 0)
  }));
  const [detailExpanded, setDetailExpanded] = useState(false);
  const hasComplexLines =
    (payments[0]?.amount ?? 0) < 0 ||
    payments.some((row, index) => index > 0 && (row.amount ?? 0) !== 0) ||
    payments.some((row) => !row.templateCode && (row.amount ?? 0) !== 0) ||
    deductions.some((row) => (row.amount ?? 0) > 0);
  const hasLineErrors = Boolean(
    errors?.payments?.name?.size || errors?.payments?.amount?.size || errors?.payments?.taxStatus?.size || errors?.deductions?.name?.size || errors?.deductions?.amount?.size
  );
  const primaryPayment = payments[0];
  const showSimpleAmount = !taxEnabled && !detailExpanded && !hasComplexLines && !hasLineErrors && Boolean(primaryPayment);

  if (showSimpleAmount && primaryPayment) {
    return (
      <section className="flex min-w-0 flex-col gap-3 border-t border-border pt-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            <label htmlFor={`income-simple-amount-${kind}`} className="text-sm font-bold text-foreground">
              수입 금액
            </label>
            <button
              type="button"
              onClick={() => setDetailExpanded(true)}
              className="inline-flex cursor-pointer items-center gap-0.5 rounded-md border border-border-strong bg-card px-2 py-0.5 text-[11px] font-semibold text-foreground transition-colors hover:bg-accent active:scale-[0.97]"
            >
              <Plus aria-hidden="true" className="size-3" />
              <span>세부 항목</span>
            </button>
          </div>
        </div>
        <NumberInput
          id={`income-simple-amount-${kind}`}
          aria-label="수입 금액"
          placeholder="0"
          suffix="원"
          allowNegative={false}
          value={primaryPayment.amount}
          onValueChange={(value) =>
            onChange(
              'payments',
              payments.map((row, idx) => (idx === 0 ? { ...row, amount: value } : row))
            )
          }
        />
      </section>
    );
  }
  const expanded = {
    payments: expandedSections?.payments ?? internalExpanded.payments,
    deductions: expandedSections?.deductions ?? internalExpanded.deductions
  };
  const toggleSection = (key: SectionKey) => {
    const next = !expanded[key];
    if (onExpandedChange) onExpandedChange(key, next);
    else setInternalExpanded((prev) => ({ ...prev, [key]: next }));
  };

  const sections: ReadonlyArray<{ key: SectionKey; label: string; rows: IncomeLineDraft[] }> = [
    { key: 'payments', label: '지급 항목', rows: payments },
    { key: 'deductions', label: '공제 항목', rows: deductions }
  ];

  return (
    <>
      {sections.map(({ key, label, rows }) => {
        const isExpanded = expanded[key];
        const isPayment = key === 'payments';
        const sectionSum = sumIncomeLines(rows);
        const showTaxColumn = isPayment && taxEnabled && rows.some((row) => !row.templateCode || Boolean(row.taxClass));

        const patchRow = (id: string, patch: Partial<IncomeLineDraft>) =>
          onChange(
            key,
            rows.map((row) => (row.id === id ? { ...row, ...patch } : row))
          );

        const addCustomRow = () =>
          onChange(key, [
            ...rows,
            {
              id: `custom-${key}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              itemType: isPayment ? 'payment' : 'deduction',
              templateCode: null,
              label: '',
              amount: null,
              taxClass: isPayment ? (kind === INCOME_TYPE_LABELS.other_receipt ? 'non_taxable' : 'taxable') : null
            }
          ]);

        const removeRow = (id: string) =>
          onChange(
            key,
            rows.filter((row) => row.id !== id)
          );

        return (
          <section key={key} className="flex min-w-0 flex-col gap-3 border-t border-border pt-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-1.5">
                <button
                  type="button"
                  aria-expanded={isExpanded}
                  onClick={() => toggleSection(key)}
                  className="flex cursor-pointer items-center gap-1 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                >
                  <h3 className="text-sm font-bold text-foreground">{label}</h3>
                </button>
                <button
                  type="button"
                  aria-label={isPayment ? '지급 항목 추가' : '공제 항목 추가'}
                  onClick={() => {
                    addCustomRow();
                    if (!isExpanded) toggleSection(key);
                  }}
                  className="inline-flex cursor-pointer items-center gap-0.5 rounded-md border border-border-strong bg-card px-2 py-0.5 text-[11px] font-semibold text-foreground transition-colors hover:bg-accent active:scale-[0.97]"
                >
                  <Plus aria-hidden="true" className="size-3" />
                  <span>항목 추가</span>
                </button>
              </div>
              <button
                type="button"
                aria-expanded={isExpanded}
                aria-label={`${label} ${isExpanded ? '접기' : '펼치기'}`}
                onClick={() => toggleSection(key)}
                className="flex shrink-0 cursor-pointer items-center gap-1.5 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
              >
                <span className="text-sm font-bold text-foreground tabular-nums">{formatWon(sectionSum)}</span>
                <ChevronDown aria-hidden="true" className={cn('size-4 shrink-0 text-muted-foreground transition-transform', isExpanded && 'rotate-180')} />
              </button>
            </div>

            {isExpanded ? (
              <div className="grid min-w-0 gap-2">
                {rows.map((row) => {
                  const isCustom = !row.templateCode;
                  const rowGrid = 'grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-3';

                  return (
                    <div key={row.id} className={cn('grid min-w-0 items-center', rowGrid)}>
                      <div className={cn('min-w-0', isCustom && 'flex items-center gap-1.5')}>
                        {isCustom ? (
                          <Input
                            aria-label={`${label} 항목명`}
                            placeholder="항목명"
                            maxLength={30}
                            invalid={Boolean(errors?.[key]?.name?.has(row.id))}
                            className="min-w-0"
                            wrapperClassName="min-w-0 flex-1"
                            value={row.label}
                            onChange={(event) => patchRow(row.id, { label: event.target.value })}
                          />
                        ) : (
                          <span className="flex min-w-0 items-center gap-1.5 text-xs leading-tight font-medium text-foreground">
                            <span className="min-w-0 break-words">{row.label}</span>
                            {showTaxColumn && row.taxClass ? (
                              <span
                                className={cn(
                                  'inline-flex h-6 w-11 shrink-0 items-center justify-center rounded-md px-1.5 text-[10px] font-semibold whitespace-nowrap',
                                  row.taxClass === 'non_taxable' ? 'bg-primary-tint text-primary' : 'bg-muted text-muted-foreground'
                                )}
                              >
                                {row.taxClass === 'non_taxable' ? '비과세' : '과세'}
                              </span>
                            ) : null}
                          </span>
                        )}
                        {showTaxColumn && isCustom ? (
                          <Select value={row.taxClass ?? 'taxable'} onValueChange={(value) => patchRow(row.id, { taxClass: value as IncomeTaxClass })}>
                            <SelectTrigger
                              size="compact"
                              aria-label={`${row.label || '추가 항목'} 과세 구분`}
                              invalid={Boolean(errors?.[key]?.taxStatus?.has(row.id))}
                              wrapperClassName="w-13.5 shrink-0"
                              className="w-13.5"
                            >
                              <span className="min-w-0 flex-1 text-center">
                                <SelectValue />
                              </span>
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="taxable">과세</SelectItem>
                              <SelectItem value="non_taxable">비과세</SelectItem>
                            </SelectContent>
                          </Select>
                        ) : null}
                      </div>

                      <div className={cn('min-w-0', isCustom && 'flex items-center gap-1.5')}>
                        <NumberInput
                          aria-label={`${row.label || label} 금액`}
                          placeholder="0"
                          suffix="원"
                          invalid={Boolean(errors?.[key]?.amount?.has(row.id))}
                          className="w-full min-w-0 text-right tabular-nums"
                          wrapperClassName={isCustom ? 'min-w-0 flex-1' : undefined}
                          allowNegative={isPayment}
                          value={row.amount}
                          onValueChange={(value) => patchRow(row.id, { amount: value })}
                        />
                        {isCustom ? (
                          <Button
                            type="button"
                            size="icon-xxs"
                            variant="ghost"
                            aria-label={`${row.label || '항목'} 삭제`}
                            className="shrink-0 text-muted-foreground hover:text-destructive"
                            onClick={() => removeRow(row.id)}
                          >
                            <X aria-hidden="true" className="size-3" />
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : null}
          </section>
        );
      })}
    </>
  );
};
