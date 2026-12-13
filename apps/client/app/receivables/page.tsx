import type { ReceivableTabKey } from '@/features/ledger-receivables';
import { ReceivablesScreen } from '@/views/receivables';

type SearchParams = Promise<{ tab?: string | string[] }>;

export default async function ReceivablesPage({ searchParams }: { searchParams: SearchParams }) {
  const { tab } = await searchParams;
  const initialTab: ReceivableTabKey | undefined = tab === 'completed' ? 'completed' : undefined;

  return <ReceivablesScreen initialTab={initialTab} />;
}
