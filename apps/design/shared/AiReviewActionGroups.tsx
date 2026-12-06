import { Badge, Button, Card, CardHeader, Dialog, DialogBody, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger, cn } from '@repo/ui-core';
import type { ReactNode } from 'react';

export type AiReviewAction = 'add' | 'edit' | 'delete' | 'deactivate' | 'reactivate';

export const AiReviewChanges = ({ changes }: { changes: { key?: string; label: string; before: string; after: string }[] }) => {
  const changed = changes.filter(({ before, after }) => before !== after);
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          변경 내용 보기
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>변경 내용</DialogTitle>
          <DialogDescription>수정 전과 저장할 내용을 비교해 주세요.</DialogDescription>
        </DialogHeader>
        <DialogBody>
          {changed.length ? (
            <dl className="divide-y divide-border">
              {changed.map(({ key, label, before, after }) => (
                <div key={key ?? label} className="space-y-2 py-3 first:pt-0 last:pb-0">
                  <dt className="text-sm font-semibold">{label}</dt>
                  <dd className="grid grid-cols-2 gap-3 text-sm">
                    <div>
                      <span className="block text-xs text-muted-foreground">변경 전</span>
                      <span className="break-words">{before || '없음'}</span>
                    </div>
                    <div>
                      <span className="block text-xs text-muted-foreground">변경 후</span>
                      <span className="break-words font-semibold">{after || '없음'}</span>
                    </div>
                  </dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="text-sm text-muted-foreground">변경된 항목이 없어요.</p>
          )}
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
};

export const reviewRowClassName = (action: AiReviewAction | undefined, excluded: boolean | undefined, needsReview: boolean) =>
  cn(
    'border-l-[3px]',
    excluded
      ? 'border-l-border-strong bg-muted/35'
      : needsReview
        ? 'border-l-warning bg-warning-tint/15'
        : action === 'delete' || action === 'deactivate'
          ? 'border-l-destructive bg-destructive-tint/15'
          : action === 'edit'
            ? 'border-l-primary bg-primary-tint/15'
            : 'border-l-positive bg-positive-tint/15'
  );

const ACTIONS: readonly { value: AiReviewAction; label: string }[] = [
  { value: 'add', label: '신규 내역 추가' },
  { value: 'edit', label: '기존 내역 수정' },
  { value: 'delete', label: '기존 내역 삭제' },
  { value: 'deactivate', label: '자산 사용 중지' },
  { value: 'reactivate', label: '자산 다시 사용' }
];

export const AiReviewActionGroups = <T extends { action?: AiReviewAction }>({
  items,
  renderRows,
  labels
}: {
  items: T[];
  renderRows: (rows: T[]) => ReactNode;
  labels?: Partial<Record<AiReviewAction, string>>;
}) => (
  <div className="space-y-3">
    {ACTIONS.map(({ value, label }) => {
      const matching = items.filter((item) => (item.action ?? 'add') === value);
      return matching.length ? (
        <section key={value}>
          <Card padding="none" className="gap-0 overflow-hidden">
            <CardHeader className="flex-row items-center gap-2 border-b border-border px-3.5 py-3">
              <h4 className="text-sm font-bold text-foreground">{labels?.[value] ?? label}</h4>
              <Badge variant="count">{matching.length}건</Badge>
            </CardHeader>
            {renderRows(matching)}
          </Card>
        </section>
      ) : null;
    })}
  </div>
);
