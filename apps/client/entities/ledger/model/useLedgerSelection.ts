'use client';

import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

type LedgerSelection = {
  selectedLedgerId: string | null;
  selectLedger: (id: string | null) => void;
};

export const useLedgerSelection = create<LedgerSelection>()(
  persist((set) => ({ selectedLedgerId: null, selectLedger: (selectedLedgerId) => set({ selectedLedgerId }) }), {
    name: 'miriondon-ledger-selection',
    storage: createJSONStorage(() => sessionStorage)
  })
);
