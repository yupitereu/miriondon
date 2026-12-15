'use client';

import { getKstDateParts } from '@repo/domain';
import { ResponsiveOverlay, ResponsiveOverlayBody, ResponsiveOverlayContent, ResponsiveOverlayFooter, ResponsiveOverlayHeader, ResponsiveOverlayTitle } from '@repo/ui-composition';
import { Badge, Button, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, cn } from '@repo/ui-core';

import { formatDateDots, type LedgerPlanDto } from '../model/types';

export const EventCreditsDialog = ({ open, onOpenChange, credits }: { open: boolean; onOpenChange: (open: boolean) => void; credits: LedgerPlanDto['credits'] }) => (
  <ResponsiveOverlay open={open} onOpenChange={onOpenChange}>
    <ResponsiveOverlayContent aria-describedby={undefined}>
      <ResponsiveOverlayHeader>
        <ResponsiveOverlayTitle>무료 크레딧 상세</ResponsiveOverlayTitle>
      </ResponsiveOverlayHeader>
      <ResponsiveOverlayBody sheetClassName="gap-3" dialogClassName="flex max-h-[calc(100dvh-11rem)] flex-col gap-3">
        <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-muted/35 px-3 py-2.5 text-xs">
          <span className="text-muted-foreground">사용 가능한 무료 크레딧</span>
          <strong className="text-sm font-bold text-primary tabular-nums">{credits.eventRemaining.toLocaleString()}C</strong>
        </div>
        <p className="text-xs text-muted-foreground">만료일이 빠른 크레딧부터 먼저 사용해요.</p>
        {credits.eventGrants.length ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>지급 항목</TableHead>
                <TableHead className="text-right">잔여 / 지급</TableHead>
                <TableHead className="text-right">만료일</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {credits.eventGrants.map((credit) => (
                <TableRow key={credit.id} className={cn(!credit.active && 'text-muted-foreground')}>
                  <TableCell className="font-medium">{credit.title}</TableCell>
                  <TableCell className="text-right whitespace-nowrap tabular-nums">
                    {(credit.active ? credit.remaining : 0).toLocaleString()} / {credit.issued.toLocaleString()}C
                  </TableCell>
                  <TableCell className="text-right whitespace-nowrap tabular-nums">
                    <span className="inline-flex items-center justify-end gap-1.5">
                      <span>{credit.expiresAt ? formatDateDots(getKstDateParts(new Date(credit.expiresAt)).iso) : '없음'}</span>
                      {!credit.active ? (
                        <Badge variant="neutral" size="sm">
                          만료
                        </Badge>
                      ) : null}
                    </span>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <p className="rounded-lg border border-dashed border-border bg-muted/20 px-4 py-6 text-center text-xs text-muted-foreground">받은 무료 크레딧이 없어요.</p>
        )}
      </ResponsiveOverlayBody>
      <ResponsiveOverlayFooter>
        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
          닫기
        </Button>
      </ResponsiveOverlayFooter>
    </ResponsiveOverlayContent>
  </ResponsiveOverlay>
);
