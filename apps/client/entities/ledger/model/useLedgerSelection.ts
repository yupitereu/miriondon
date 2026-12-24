'use client';

import type { PeriodMonthValue } from '@repo/ui-composition';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { clearChatFiles } from '@/shared/lib';

type LedgerSelection = {
  selectedLedgerId: string | null;
  selectedPeriod: PeriodMonthValue | null;
  selectLedger: (id: string | null) => void;
  selectPeriod: (period: PeriodMonthValue | null) => void;
};

export const useLedgerSelection = create<LedgerSelection>()(
  persist(
    (set, get) => ({
      selectedLedgerId: null,
      selectedPeriod: null,
      selectLedger: (selectedLedgerId) => {
        const previous = get().selectedLedgerId;
        if (previous && previous !== selectedLedgerId) {
          clearChatFiles(previous);
          window.sessionStorage.removeItem('miriondon-ai-chat:' + previous);
          set({ selectedLedgerId, selectedPeriod: null });
          return;
        }
        set({ selectedLedgerId });
      },
      selectPeriod: (selectedPeriod) => {
        const current = get().selectedPeriod;
        if (current?.year === selectedPeriod?.year && current?.month === selectedPeriod?.month) return;
        set({ selectedPeriod });
      }
    }),
    {
      name: 'miriondon-ledger-selection',
      storage: createJSONStorage(() => sessionStorage)
    }
  )
);
