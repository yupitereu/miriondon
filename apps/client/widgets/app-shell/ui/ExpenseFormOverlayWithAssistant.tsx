'use client';

import { useOpenAssistant } from './AppShell';

import { ExpenseFormOverlay, type ExpenseFormOverlayProps } from '@/features/ledger-expense';

/** AppShell의 AI 비서 열기 컨텍스트를 연결한 공통 지출 폼 오버레이. */
export const ExpenseFormOverlayWithAssistant = (props: ExpenseFormOverlayProps) => {
  const openAssistant = useOpenAssistant();
  return <ExpenseFormOverlay {...props} onOpenAssistant={openAssistant ?? undefined} />;
};
