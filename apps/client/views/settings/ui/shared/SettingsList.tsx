import { Badge, Button, Card, CardContent, CardHeader, CardTitle } from '@repo/ui-core';
import { ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';

export const SettingsListCard = ({ title, count, action, children }: { title: string; count: number; action?: ReactNode; children: ReactNode }) => (
  <Card>
    <CardHeader className="flex-row items-center justify-between gap-3">
      <CardTitle>{title}</CardTitle>
      <div className="flex items-center gap-2">
        <Badge variant="count">{count}</Badge>
        {action}
      </div>
    </CardHeader>
    <CardContent>
      {count ? (
        <div className="divide-y divide-border overflow-hidden rounded-lg border border-border">{children}</div>
      ) : (
        <p className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-xs text-muted-foreground">등록된 항목이 없어요.</p>
      )}
    </CardContent>
  </Card>
);

export const SettingsRow = ({ title, detail, value, onEdit }: { title: string; detail: string; value: string; onEdit?: () => void }) => {
  const content = (
    <>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold">{title}</span>
        <span className="mt-0.5 block truncate text-xs text-muted-foreground">{detail}</span>
      </span>
      <span className="flex shrink-0 items-center gap-2 text-right text-xs font-medium text-foreground tabular-nums">
        {value}
        {onEdit ? <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground md:hidden" /> : null}
      </span>
    </>
  );
  return (
    <div className="flex min-w-0 items-center justify-between gap-3 px-list-x py-3">
      {onEdit ? (
        <button
          type="button"
          onClick={onEdit}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/30 md:cursor-default"
        >
          {content}
        </button>
      ) : (
        <div className="flex min-w-0 flex-1 items-center gap-3">{content}</div>
      )}
      {onEdit ? (
        <Button type="button" variant="outline" size="sm" className="hidden md:inline-flex" onClick={onEdit}>
          관리
        </Button>
      ) : null}
    </div>
  );
};
