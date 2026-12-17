'use client';

import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { clearChatFiles } from '@/shared/lib';

type LedgerSelection = {
  selectedLedgerId: string | null;
  selectLedger: (id: string | null) => void;
};

export const useLedgerSelection = create<LedgerSelection>()(
  persist(
    (set, get) => ({
      selectedLedgerId: null,
      selectLedger: (selectedLedgerId) => {
        const previous = get().selectedLedgerId;
        if (previous && previous !== selectedLedgerId) {
          clearChatFiles(previous);
          window.sessionStorage.removeItem('miriondon-ai-chat:' + previous);
        }
        set({ selectedLedgerId });
      }
    }),
    {
      name: 'miriondon-ledger-selection',
      storage: createJSONStorage(() => sessionStorage)
    }
  )
);
