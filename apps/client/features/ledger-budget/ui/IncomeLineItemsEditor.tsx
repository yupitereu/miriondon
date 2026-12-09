'use client';

import { Button, Input, NumberInput, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, cn } from '@repo/ui-core';
import { ChevronDown, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';

import { sumIncomeLines, type IncomeLineDraft, type IncomeTaxClass } from '../model/income-templates';

import { formatWon } from '@/shared/lib';

type SectionKey = 'payments' | 'deductions';

type IncomeLineItemsEditorProps = {
  payments: IncomeLineDraft[];
  deductions: IncomeLineDraft[];
  taxEnabled: boolean;
  onChange: (section: SectionKey, rows: IncomeLineDraft[]) => void;
};

export const IncomeLineItemsEditor = ({ payments, deductions, taxEnabled, onChange }: IncomeLineItemsEditorProps) => {
  const [expanded, setExpanded] = useState<Record<SectionKey, boolean>>({ payments: true, deductions: true });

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
              taxClass: isPayment ? 'taxable' : null
            }
          ]);

        const removeRow = (id: string) =>
          onChange(
            key,
            rows.filter((row) => row.id !== id)
          );

        return (
          <section key={key} className="flex min-w-0 flex-col gap-3 rounded-xl border border-border bg-card p-3.5 md:p-4">
            <button
              type="button"
              aria-expanded={isExpanded}
              onClick={() => setExpanded((prev) => ({ ...prev, [key]: !prev[key] }))}
              className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
            >
              <h3 className="text-sm font-bold text-foreground">{label}</h3>
              <span className="flex shrink-0 items-center gap-1.5">
                <span className="text-sm font-bold text-foreground tabular-nums">{formatWon(sectionSum)}</span>
                <ChevronDown aria-hidden="true" className={cn('size-4 shrink-0 text-muted-foreground transition-transform', isExpanded && 'rotate-180')} />
              </span>
            </button>

            {isExpanded ? (
              <div className="grid min-w-0 gap-2">
                {rows.map((row) => {
                  const isCustom = !row.templateCode;
                  const rowGrid = isCustom
                    ? showTaxColumn
                      ? 'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-1.5 min-[480px]:grid-cols-[minmax(0,34%)_minmax(0,1fr)_4.25rem_1.75rem]'
                      : 'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-1.5 min-[480px]:grid-cols-[minmax(0,34%)_minmax(0,1fr)_1.75rem]'
                    : showTaxColumn
                      ? 'grid grid-cols-[minmax(0,1fr)_minmax(6rem,8rem)_2.75rem] items-center gap-1.5 min-[480px]:grid-cols-[minmax(0,34%)_minmax(0,1fr)_2.75rem]'
                      : 'grid grid-cols-[minmax(0,1fr)_minmax(6rem,8rem)] items-center gap-1.5 min-[480px]:grid-cols-[minmax(0,38%)_minmax(0,1fr)]';

                  return (
                    <div key={row.id} className={rowGrid}>
                      <div className={cn('min-w-0', isCustom && 'col-start-1 row-start-1')}>
                        {isCustom ? (
                          <Input aria-label={`${label} 항목명`} placeholder="항목명" className="min-w-0" value={row.label} onChange={(event) => patchRow(row.id, { label: event.target.value })} />
                        ) : (
                          <span className="block text-xs leading-tight font-medium text-foreground break-words">{row.label}</span>
                        )}
                      </div>

                      <div
                        className={cn(
                          'min-w-0',
                          isCustom &&
                            (showTaxColumn
                              ? 'col-start-1 row-start-2 min-[480px]:col-start-2 min-[480px]:row-start-1'
                              : 'col-span-2 row-start-2 min-[480px]:col-span-1 min-[480px]:col-start-2 min-[480px]:row-start-1')
                        )}
                      >
                        <NumberInput
                          aria-label={`${row.label || label} 금액`}
                          placeholder="금액 (원)"
                          className="w-full min-w-0 text-right tabular-nums"
                          allowNegative={false}
                          value={row.amount}
                          onValueChange={(value) => patchRow(row.id, { amount: value })}
                        />
                      </div>

                      {showTaxColumn ? (
                        <div className={cn('flex min-w-0 justify-end', isCustom && 'col-start-2 row-start-2 min-[480px]:col-start-3 min-[480px]:row-start-1')}>
                          {isCustom ? (
                            <Select value={row.taxClass ?? 'taxable'} onValueChange={(value) => patchRow(row.id, { taxClass: value as IncomeTaxClass })}>
                              <SelectTrigger aria-label={`${row.label || '추가 항목'} 과세 구분`} className="w-[4.25rem] gap-0.5 px-1.5 text-xs">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="taxable">과세</SelectItem>
                                <SelectItem value="non_taxable">비과세</SelectItem>
                              </SelectContent>
                            </Select>
                          ) : (
                            <span
                              className={cn(
                                'inline-flex h-6 w-11 items-center justify-center rounded-md px-1.5 text-[10px] font-semibold whitespace-nowrap',
                                row.taxClass === 'non_taxable' ? 'bg-primary-tint text-primary' : 'bg-muted text-muted-foreground'
                              )}
                            >
                              {row.taxClass === 'non_taxable' ? '비과세' : '과세'}
                            </span>
                          )}
                        </div>
                      ) : null}

                      {isCustom ? (
                        <Button
                          type="button"
                          size="icon-xs"
                          variant="ghost"
                          aria-label={`${row.label || '항목'} 삭제`}
                          className="col-start-2 row-start-1 justify-self-end text-muted-foreground hover:text-destructive min-[480px]:col-auto min-[480px]:row-start-1"
                          onClick={() => removeRow(row.id)}
                        >
                          <Trash2 aria-hidden="true" className="size-3.5" />
                        </Button>
                      ) : null}
                    </div>
                  );
                })}

                <Button type="button" size="sm" variant="outline" className="mt-1 w-full justify-center" onClick={addCustomRow}>
                  <Plus aria-hidden="true" className="size-3.5" /> {isPayment ? '지급 항목 추가' : '공제 항목 추가'}
                </Button>
              </div>
            ) : null}
          </section>
        );
      })}
    </>
  );
};
