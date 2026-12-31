'use client';

import { Button, Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@repo/ui-core';

export type RecurringEditScope = 'this_month' | 'include_recurring';

export type RecurringEditScopeDialogProps = {
  open: boolean;
  kind: 'expense' | 'income';
  saving?: boolean;
  onSelect: (scope: RecurringEditScope) => void;
  onClose: () => void;
};

/** 고정 거래와 연결된 월 내역을 수정할 때 반영 범위를 선택하는 다이얼로그. */
export const RecurringEditScopeDialog = ({ open, kind, saving = false, onSelect, onClose }: RecurringEditScopeDialogProps) => {
  const kindLabel = kind === 'expense' ? '지출' : '수입';

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !saving) onClose();
      }}
    >
      <DialogContent data-dialog="" showCloseButton aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle className="break-keep">고정 {kindLabel}에도 반영할까요?</DialogTitle>
        </DialogHeader>
        <DialogBody>
          <DialogDescription asChild className="text-[15px] leading-relaxed font-semibold md:text-[15px]">
            <p className="whitespace-pre-wrap break-keep">
              고정 설정에도 반영하면 이 달 내역과 앞으로 새로 만들 달에 적용돼요. 매월 예정일과 이미 생성된 다른 달 내역은 바뀌지 않아요.
            </p>
          </DialogDescription>
        </DialogBody>
        <DialogFooter className="w-full">
          <Button type="button" variant="outline" size="lg" className="flex-1 whitespace-nowrap px-3 text-sm sm:text-base" disabled={saving} onClick={() => onSelect('include_recurring')}>
            고정 설정에도 반영
          </Button>
          <Button type="button" variant="primary" size="lg" className="flex-1 whitespace-nowrap px-3 text-sm sm:text-base" disabled={saving} onClick={() => onSelect('this_month')}>
            이 달만 저장
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
