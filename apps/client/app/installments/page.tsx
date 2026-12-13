import type { InstallmentTabKey } from '@/features/ledger-installments';
import { InstallmentsScreen } from '@/views/installments';

type SearchParams = Promise<{ tab?: string | string[] }>;

export default async function InstallmentsPage({ searchParams }: { searchParams: SearchParams }) {
  const { tab } = await searchParams;
  const initialTab: InstallmentTabKey | undefined = tab === 'completed' ? 'completed' : undefined;

  return <InstallmentsScreen initialTab={initialTab} />;
}
