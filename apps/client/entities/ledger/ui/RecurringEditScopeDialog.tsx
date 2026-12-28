'use client';

import {
  ResponsiveOverlay,
  ResponsiveOverlayContent,
  ResponsiveOverlayDescription,
  ResponsiveOverlayFooter,
  ResponsiveOverlayHeader,
  ResponsiveOverlayTitle
} from '@repo/ui-composition';
import { Button } from '@repo/ui-core';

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
    <ResponsiveOverlay
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !saving) onClose();
      }}
    >
      <ResponsiveOverlayContent size="md" aria-describedby={undefined}>
        <ResponsiveOverlayHeader>
          <ResponsiveOverlayTitle>고정 {kindLabel}에도 반영할까요?</ResponsiveOverlayTitle>
          <ResponsiveOverlayDescription className="break-keep">
            고정 설정에도 반영하면 이 달 내역과 앞으로 새로 만들 달에 적용돼요. 매월 예정일과 이미 생성된 다른 달 내역은 바뀌지 않아요.
          </ResponsiveOverlayDescription>
        </ResponsiveOverlayHeader>
        <ResponsiveOverlayFooter className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="ghost" size="md" disabled={saving} onClick={onClose}>
            취소
          </Button>
          <Button type="button" variant="outline" size="md" disabled={saving} onClick={() => onSelect('include_recurring')}>
            고정 설정에도 반영
          </Button>
          <Button type="button" variant="primary" size="md" disabled={saving} onClick={() => onSelect('this_month')}>
            이 달만 저장
          </Button>
        </ResponsiveOverlayFooter>
      </ResponsiveOverlayContent>
    </ResponsiveOverlay>
  );
};
