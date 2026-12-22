import type { ReactNode } from 'react';

import { MonthlyCarryoverProvider } from '@/views/settlement';

export default function MonthlySettlementLayout({ children }: { children: ReactNode }) {
  return <MonthlyCarryoverProvider>{children}</MonthlyCarryoverProvider>;
}
