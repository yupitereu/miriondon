import { cookies } from 'next/headers';

import { createRouteMetadata } from '../route-metadata';

import { readSessionHint } from '@/shared/lib';
import { AuthView } from '@/views/auth';

export const metadata = createRouteMetadata({
  title: '로그인',
  description: '미리온돈에 로그인해 가계부와 예산을 관리하세요.',
  path: '/auth',
  noIndex: true
});

export default async function AuthPage() {
  const cookieStore = await cookies();
  const shouldCheckSession = readSessionHint(cookieStore);

  return <AuthView shouldCheckSession={shouldCheckSession} />;
}
