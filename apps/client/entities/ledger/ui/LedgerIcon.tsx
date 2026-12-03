import { BookOpen } from 'lucide-react';

import { LEDGER_ICON_OPTIONS, type LedgerIconKey } from '../model/types';

export const LedgerIcon = ({ iconKey, className }: { iconKey?: LedgerIconKey; className?: string }) => {
  const Icon = LEDGER_ICON_OPTIONS.find((item) => item.key === iconKey)?.icon ?? BookOpen;
  return <Icon aria-hidden="true" className={className} />;
};
