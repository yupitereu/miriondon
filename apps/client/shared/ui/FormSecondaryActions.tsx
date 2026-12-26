import { Button } from '@repo/ui-core';
import type { ReactNode } from 'react';

type ActionProps = { onClose: () => void; saving: boolean };
export type RenderSecondaryActions = (actions: ActionProps) => ReactNode;

/** 보조 버튼을 교체해도 폼별 닫기 처리와 저장 중 비활성화 기준을 그대로 사용하도록 전달한다. */
export const FormSecondaryActions = ({ render, ...actions }: ActionProps & { render?: RenderSecondaryActions }) =>
  render?.(actions) ?? (
    <Button type="button" variant="outline" disabled={actions.saving} onClick={actions.onClose}>
      취소
    </Button>
  );
