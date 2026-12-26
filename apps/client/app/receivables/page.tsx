import { createRouteMetadata } from '../route-metadata';

import type { ReceivableTabKey } from '@/features/ledger-receivables';
import { ReceivablesScreen } from '@/views/receivables';

export const metadata = createRouteMetadata({ title: '받을 돈', description: '받을 금액과 회수 상태를 확인하고 관리하세요.', path: '/receivables', noIndex: true });

type SearchParams = Promise<{ tab?: string | string[] }>;

export default async function ReceivablesPage({ searchParams }: { searchParams: SearchParams }) {
  const { tab } = await searchParams;
  const initialTab: ReceivableTabKey | undefined = tab === 'completed' ? 'completed' : undefined;

  return <ReceivablesScreen initialTab={initialTab} />;
}
