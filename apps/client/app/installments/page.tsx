import { createRouteMetadata } from '../route-metadata';

import type { InstallmentTabKey } from '@/features/ledger-installments';
import { InstallmentsScreen } from '@/views/installments';

export const metadata = createRouteMetadata({ title: '할부 관리', description: '진행 중이거나 완료된 카드 할부 내역을 확인하세요.', path: '/installments', noIndex: true });

type SearchParams = Promise<{ tab?: string | string[] }>;

export default async function InstallmentsPage({ searchParams }: { searchParams: SearchParams }) {
  const { tab } = await searchParams;
  const initialTab: InstallmentTabKey | undefined = tab === 'completed' ? 'completed' : undefined;

  return <InstallmentsScreen initialTab={initialTab} />;
}
